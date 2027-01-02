import "server-only";
import { record } from "./activity";
import { goalLine } from "./marking";
import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { topicCredit } from "@/domain/checkpoint";
import { coverageMet, coverageOf, goalProgress, goalReached, runScores } from "@/domain/goals";
import { formatClass } from "@/domain/identity";
import { learningNow } from "@/domain/learnFirst";
import type { Actor } from "@/domain/permissions";
import { recheckPoints } from "@/domain/points";
import { recheckedScore, recheckOutcome, type RecheckVerdict } from "@/domain/recheck";
import { subjectStyleOf } from "@/domain/subjectStyle";
import { todayIn } from "@/domain/tracks";
import { ai, type LongAnswerToMark } from "./ai";
import { examWriteBlocked, withAiContext } from "./ai/usage";
import { db } from "./db";
import { answerFiles, answers, examQuestions, exams, flashcards, markRechecks, marks, pointsEvents, questions, students, topicResults, tracks } from "./db/schema";
import { trackMaterial } from "./examWriter";
import { fileStore } from "./files";
import { enqueue } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { authorizeTrack, loadLearner } from "./learners";
import { topicStrengths } from "./progress";

/**
 * "Check this mark again" (owner, 2026-12-31; rules §6a, domain/recheck.ts). Asked for on the marked paper, one question
 * at a time; the AI looks at it in the background, and a raised mark carries through to the score, the points, topic
 * strength and the goal.
 */

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
export type AskRecheckResult = { ok: true } | { ok: false; message: string };
const NOT_POSSIBLE = "This mark can't be checked again.";

export async function askRecheck(actor: Actor, examId: string, questionId: string, note: string): Promise<AskRecheckResult> {
  if (!rules.recheck.enabled || !isUuid(examId) || !isUuid(questionId)) return { ok: false, message: NOT_POSSIBLE };
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
  const own = exam ? await authorizeTrack(actor, "recheckMark", exam.trackId) : null;
  if (!exam || !own || exam.status !== "marked") return { ok: false, message: NOT_POSSIBLE };
  const [row] = await db
    .select({ m: marks, q: questions, a: answers })
    .from(marks)
    .innerJoin(questions, eq(questions.id, marks.questionId))
    .leftJoin(answers, and(eq(answers.examId, marks.examId), eq(answers.questionId, marks.questionId)))
    .where(and(eq(marks.examId, examId), eq(marks.questionId, questionId)));
  if (!row || row.m.marksAwarded >= row.q.marks) return { ok: false, message: NOT_POSSIBLE };
  const [photo] = await db.select({ id: answerFiles.id }).from(answerFiles).where(and(eq(answerFiles.examId, examId), eq(answerFiles.questionId, questionId))).limit(1);
  const answered = row.q.type === "multiple_choice" ? row.a?.chosenOption !== null && row.a?.chosenOption !== undefined : !!row.a?.text?.trim() || !!photo;
  if (!answered) return { ok: false, message: "This question was left blank, so there is nothing to check." };

  const learner = await loadLearner(exam.studentId);
  if (!learner) return { ok: false, message: NOT_POSSIBLE };
  // Unlike marking itself, a second check is optional, so it keeps to the allowance and the monthly budget.
  const blocked = await examWriteBlocked(learner.holder);
  if (blocked) return { ok: false, message: blocked.reason === "allowance" ? "Your demo AI allowance is used up, so marks can't be checked again for now." : "Checking marks is paused for a little while. Please try again later." };

  return db.transaction(async (tx) => {
    // One request at a time per exam, so two taps can't both ask.
    await tx.select({ id: students.id }).from(students).where(eq(students.id, exam.studentId)).for("update");
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(markRechecks)
      .innerJoin(exams, eq(exams.id, markRechecks.examId))
      .where(and(eq(exams.studentId, exam.studentId), ne(markRechecks.status, "failed"), gte(markRechecks.createdAt, new Date(Date.now() - 24 * 60 * 60_000))));
    if (n >= rules.recheck.perDay) return { ok: false as const, message: `Up to ${rules.recheck.perDay} marks can be checked in a day. Please ask again tomorrow.` };
    const values = {
      examId,
      questionId,
      status: "checking" as const,
      askedBy: actor.kind,
      note: note.trim().slice(0, rules.recheck.maxNote) || null,
      awardedBefore: row.m.marksAwarded,
      marksBefore: row.q.marks,
      scoreBefore: exam.score ?? 0,
      createdAt: new Date(),
    };
    // Once per question; one that failed may be asked again.
    const [asked] = await tx
      .insert(markRechecks)
      .values(values)
      .onConflictDoUpdate({ target: [markRechecks.examId, markRechecks.questionId], set: values, setWhere: eq(markRechecks.status, "failed") })
      .returning();
    if (!asked) return { ok: false as const, message: "This mark has already been checked again." };
    await enqueue("recheck_mark", { examId, questionId }, { tx });
    return { ok: true as const };
  });
}

/** Job "recheck_mark": payload { examId, questionId }. */
export async function recheckMarkJob(payload: unknown, ctx: JobContext) {
  const { examId, questionId } = payload as { examId: string; questionId: string };
  const which = and(eq(markRechecks.examId, examId), eq(markRechecks.questionId, questionId));
  const [asked] = await db.select().from(markRechecks).where(which);
  if (!asked || asked.status !== "checking") return;
  try {
    const [row] = await db
      .select({ exam: exams, track: tracks, q: questions, m: marks, a: answers })
      .from(marks)
      .innerJoin(exams, eq(exams.id, marks.examId))
      .innerJoin(tracks, eq(tracks.id, exams.trackId))
      .innerJoin(questions, eq(questions.id, marks.questionId))
      .leftJoin(answers, and(eq(answers.examId, marks.examId), eq(answers.questionId, marks.questionId)))
      .where(and(eq(marks.examId, examId), eq(marks.questionId, questionId)));
    const learner = row ? await loadLearner(row.exam.studentId) : null;
    if (!row || !learner) return;
    const { exam, track, q, m, a } = row;
    const photos = await db.select().from(answerFiles).where(and(eq(answerFiles.examId, examId), eq(answerFiles.questionId, questionId))).orderBy(asc(answerFiles.createdAt));
    const stored = q.markingPoints ?? [];
    const verdict = await withAiContext({ purpose: "recheck_mark", holder: holderRef(learner.holder), studentId: exam.studentId }, async () =>
      ai().recheckMark({
        trackName: track.name ?? "",
        level: learner.student.type === "self_managed" ? "a learner preparing on their own" : formatClass(learner.student.className),
        style: subjectStyleOf(track),
        type: q.type,
        question: q.prompt,
        figure: q.figure ?? null,
        options: q.options,
        key: q.type === "multiple_choice" ? (q.options[q.correctOption ?? -1] ?? "") : (q.expectedAnswer ?? ""),
        explanation: q.explanation,
        given: q.type === "multiple_choice" ? (q.options[a?.chosenOption ?? -1] ?? "") : (a?.text ?? "").trim(),
        photos: await Promise.all(photos.map(async (p) => ({ data: await fileStore().get(p.fileKey), mediaType: p.mediaType as LongAnswerToMark["photos"][number]["mediaType"] }))),
        points: stored.length && m.points?.length === stored.length ? stored.map((p, i) => ({ text: p.text, met: !!m.points![i] })) : null,
        marks: q.marks,
        awarded: m.marksAwarded,
        reason: m.reason,
        note: asked.note,
        material: await trackMaterial(track.id),
      }),
    );
    await applyRecheck(examId, questionId, verdict);
  } catch (err) {
    if (ctx.isLastAttempt) await db.update(markRechecks).set({ status: "failed", doneAt: new Date() }).where(and(which, eq(markRechecks.status, "checking")));
    throw err;
  }
}

/** Saves a check's result: the mark, and everything worked out from it. */
async function applyRecheck(examId: string, questionId: string, verdict: RecheckVerdict) {
  await db.transaction(async (tx) => {
    const [at] = await tx.select({ trackId: exams.trackId }).from(exams).where(eq(exams.id, examId));
    if (!at) return;
    // The track first, as marking and the exam writer do: they work out the goal and the next exam from the same scores.
    const [track] = await tx.select().from(tracks).where(eq(tracks.id, at.trackId)).for("update");
    const [exam] = await tx.select().from(exams).where(eq(exams.id, examId)).for("update");
    const which = and(eq(markRechecks.examId, examId), eq(markRechecks.questionId, questionId));
    const [asked] = await tx.select().from(markRechecks).where(which).for("update");
    if (!track || !exam || asked?.status !== "checking") return;

    const [student] = await tx.select({ id: students.id, parentId: students.parentId, timeZone: students.timeZone }).from(students).where(eq(students.id, exam.studentId));
    const [place] = await tx.select({ n: examQuestions.position }).from(examQuestions).where(and(eq(examQuestions.examId, examId), eq(examQuestions.questionId, questionId)));
    const log = (raised: boolean, score: number) =>
      record({ kind: "mark_checked", student: student!, by: asked.askedBy, track, examId, data: { exam: exam.number, round: exam.testPrepRound, prepKind: exam.testPrepKind, question: place?.n, raised, before: exam.score ?? 0, score } }, tx);
    const paper = await tx.select({ m: marks, q: questions }).from(marks).innerJoin(questions, eq(questions.id, marks.questionId)).where(eq(marks.examId, examId));
    const { m, q } = paper.find((r) => r.q.id === questionId)!;
    const [{ n: papers } = { n: 0 }] = await tx.select({ n: count() }).from(examQuestions).where(eq(examQuestions.questionId, questionId));
    const out = recheckOutcome({ type: q.type, marks: q.marks, awarded: m.marksAwarded, points: m.points?.length ? m.points : null, canSplit: papers === 1 }, verdict);
    const before = exam.score ?? 0;
    const done = { situation: verdict.situation, message: verdict.message.trim() || null, doneAt: new Date(), awardedAfter: out.awarded, marksAfter: out.marks };
    if (!out.raised) {
      await tx.update(markRechecks).set({ ...done, status: "kept", scoreAfter: before }).where(which);
      await log(false, before);
      return;
    }

    const correct = out.awarded >= out.marks;
    // The old reason said what was wrong; the check's own message takes its place.
    await tx.update(marks).set({ marksAwarded: out.awarded, verdict: correct ? "correct" : "missed", points: out.points, reason: null }).where(and(eq(marks.examId, examId), eq(marks.questionId, questionId)));
    if (out.newParts) await tx.update(questions).set({ marks: out.marks, markingPoints: out.newParts.map((text) => ({ text, topicId: q.topicId })) }).where(eq(questions.id, questionId));
    // A card made from a question that was at fault would teach the fault.
    if (verdict.situation === "faulty_question") await tx.delete(flashcards).where(eq(flashcards.sourceQuestionId, questionId));

    const strengthsBefore = (await topicStrengths(exam.studentId, [track.id], tx)).get(track.id) ?? [];
    const results = q.type === "long" ? topicCredit(q.markingPoints ?? [], out.points ?? []) : [{ topicId: q.topicId, correct }];
    for (const r of results.filter((r) => r.correct))
      await tx.update(topicResults).set({ correct: true }).where(and(eq(topicResults.examId, examId), eq(topicResults.questionId, questionId), eq(topicResults.topicId, r.topicId)));
    const strengths = (await topicStrengths(exam.studentId, [track.id], tx)).get(track.id) ?? [];

    const score = recheckedScore(
      before,
      paper.reduce((s, r) => s + (r.q.id === questionId ? out.awarded : r.m.marksAwarded), 0),
      paper.reduce((s, r) => s + (r.q.id === questionId ? out.marks : r.q.marks), 0),
    );
    await tx.update(exams).set({ score }).where(eq(exams.id, examId));
    await tx.update(markRechecks).set({ ...done, status: "raised", scoreAfter: score }).where(which);
    await log(true, score);

    // Points (rules §8): only what the raised mark adds.
    const tz = student!.timeZone;
    const submittedAt = exam.submittedAt ?? new Date();
    const day = todayIn(tz, submittedAt);
    const earlier = await tx.select({ at: exams.submittedAt }).from(exams).where(and(eq(exams.studentId, exam.studentId), isNotNull(exams.submittedAt), lt(exams.submittedAt, submittedAt), ne(exams.id, examId)));
    const [prev] =
      exam.testPrepId || exam.checkpoint
        ? []
        : await tx
            .select({ id: exams.id })
            .from(exams)
            .where(and(eq(exams.trackId, track.id), eq(exams.status, "marked"), isNull(exams.testPrepId), eq(exams.checkpoint, false), lt(exams.number, exam.number)))
            .orderBy(desc(exams.number))
            .limit(1);
    const previousCorrect = prev ? (await tx.select({ n: count() }).from(marks).where(and(eq(marks.examId, prev.id), eq(marks.verdict, "correct"))))[0]!.n : null;
    const lines = recheckPoints({
      nowCorrect: correct,
      correctBefore: paper.filter((r) => r.m.verdict === "correct").length,
      previousCorrect,
      topicsNowStrong: strengths.filter((t) => t.strength === "strong" && strengthsBefore.find((b) => b.id === t.id)?.strength === "needs_work").map((t) => t.name),
      nowPerfect: score === 10 && before < 10,
      full: earlier.filter((o) => todayIn(tz, o.at!) === day).length < rules.points.fullPointsExamsPerDay,
    });
    if (lines.length) await tx.insert(pointsEvents).values(lines.map((l) => ({ studentId: exam.studentId, examId, kind: l.kind, points: l.points, label: l.label })));

    // The goal (rules §3), as marking works it out. Learn first keeps its own goal, worked out at its next exam.
    if (learningNow(track.learnState) || (track.status !== "active" && track.status !== "paused")) return;
    const counting = await tx
      .select({ score: exams.score, endGame: exams.endGame })
      .from(exams)
      .where(and(eq(exams.trackId, track.id), eq(exams.status, "marked"), isNull(exams.testPrepId), eq(exams.checkpoint, false), isNull(exams.learnPart), gt(exams.number, track.goalSinceExam)))
      .orderBy(asc(exams.number));
    const scores = runScores(counting, track.goalThreshold ?? 8);
    const progress = goalProgress(scores.map((s) => s.score ?? 0), track.goalThreshold ?? 8);
    const met = goalReached(progress, track.goalRunLength ?? 3, coverageMet(strengths, coverageOf(track)));
    // An exam being taken, marked or written now settles it itself when it is marked.
    const busy = track.nextExam === "writing" || (await tx.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), isNull(exams.testPrepId), inArray(exams.status, ["in_progress", "submitted", "marking"]))).limit(1)).length > 0;
    const reached = met && track.status === "active" && !busy;
    if (reached) await tx.delete(exams).where(and(eq(exams.trackId, track.id), eq(exams.status, "ready"), isNull(exams.testPrepId)));
    await tx
      .update(tracks)
      .set({ goalProgress: progress, ...(reached ? { status: "goal_reached" as const, goalReachedAt: new Date(), nextExam: "none" as const, nextExamHold: null } : {}) })
      .where(eq(tracks.id, track.id));
    if (reached) await record(goalLine(student!, track, exam, scores), tx);
  });
}
