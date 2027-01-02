import "server-only";
import { record } from "./activity";
import { holderRef } from "@/domain/accounts";
import { loadLearner } from "./learners";
import { and, asc, desc, eq, gt, isNotNull, isNull, lt, ne, sql } from "drizzle-orm";
import { coverageMet, coverageOf, goalProgress, goalReached, runScores } from "@/domain/goals";
import { addDays, examPoints, streakDays } from "@/domain/points";
import { exactLanguageMatch, exactMatch, scoreOutOf10 } from "@/domain/scoring";
import { todayIn } from "@/domain/tracks";
import { ai, type AnswerToMark } from "./ai";
import { withAiContext } from "./ai/usage";
import { db } from "./db";
import { answerFiles, answers, examQuestions, exams, marks, pointsEvents, questions, students, topicResults, tracks } from "./db/schema";
import { advanceLearning } from "./learnFirst";
import { longResult, topicCredit } from "@/domain/checkpoint";
import { fileStore } from "./files";
import type { LongAnswerToMark } from "./ai";
import { enqueue } from "./jobs/queue";
import { queueFacts } from "./facts";
import { subjectStyleOf } from "@/domain/subjectStyle";
import { topicStrengths } from "./progress";

type QuestionMark = {
  questionId: string;
  topicId: string;
  awarded: number;
  correct: boolean;
  reason: string | null;
  by: "rule" | "ai";
  /** A written answer (checkpoints, owner 2026-12-12): points met, what was read from its photos, and a result per topic. */
  points?: boolean[];
  readFromPhoto?: string | null;
  topics?: { topicId: string; correct: boolean }[];
  /** Humanities: "As per the textbook: …" when marks were given for other words. Languages: "Correct form: …". */
  textbookNote?: string | null;
  /** Humanities: parts the marker found in an older question written without them, stored on the question. */
  partsFound?: string[];
};

type PhotoType = LongAnswerToMark["photos"][number]["mediaType"];

/**
 * Job "mark_exam" (rules §6). Multiple choice and exact or blank short answers are marked by rule; the remaining
 * short answers go to the AI in one call. Then, in one transaction: marks, score, topic results, goal progress and
 * points (rules §3, §4, §8). Finally the next exam is requested if the track is still active. Idempotent.
 */
export async function markExamJob(payload: unknown) {
  const { examId } = payload as { examId: string };
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
  if (!exam || exam.status !== "marking") return;

  const [styleOf] = await db.select({ name: tracks.name, subjectStyle: tracks.subjectStyle }).from(tracks).where(eq(tracks.id, exam.trackId));
  const style = subjectStyleOf(styleOf ?? { name: null });

  const rows = await db
    .select({ q: questions, a: answers })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .leftJoin(answers, and(eq(answers.examId, examQuestions.examId), eq(answers.questionId, examQuestions.questionId)))
    .where(eq(examQuestions.examId, examId))
    .orderBy(asc(examQuestions.position));

  const result: QuestionMark[] = [];
  const toAi: (AnswerToMark & { questionId: string })[] = [];
  const photoRows = await db.select().from(answerFiles).where(eq(answerFiles.examId, examId)).orderBy(asc(answerFiles.createdAt));
  const longToAi: (LongAnswerToMark & { questionId: string })[] = [];
  for (const { q, a } of rows) {
    const base = { questionId: q.id, topicId: q.topicId };
    if (q.type === "long") {
      const points = q.markingPoints ?? [];
      const text = (a?.text ?? "").trim();
      const photos = photoRows.filter((p) => p.questionId === q.id);
      if (!text && !photos.length) {
        const met = points.map(() => false);
        result.push({ ...base, awarded: 0, correct: false, reason: null, by: "rule", points: met, readFromPhoto: null, topics: topicCredit(points, met) });
      } else {
        longToAi.push({
          questionId: q.id,
          key: `W${longToAi.length + 1}`,
          style,
          question: q.prompt,
          points: points.map((p) => p.text),
          modelAnswer: q.expectedAnswer ?? "",
          text,
          photos: await Promise.all(photos.map(async (p) => ({ data: await fileStore().get(p.fileKey), mediaType: p.mediaType as PhotoType }))),
        });
      }
    } else if (q.type === "multiple_choice") {
      const correct = a?.chosenOption !== null && a?.chosenOption !== undefined && a.chosenOption === q.correctOption;
      result.push({ ...base, awarded: correct ? q.marks : 0, correct, reason: null, by: "rule" });
    } else {
      const given = (a?.text ?? "").trim();
      if (!given) result.push({ ...base, awarded: 0, correct: false, reason: null, by: "rule" }); // blank counts as wrong (§5)
      else if ((style === "language" ? exactLanguageMatch : exactMatch)(q.expectedAnswer ?? "", given)) result.push({ ...base, awarded: q.marks, correct: true, reason: null, by: "rule" });
      else
        toAi.push({
          questionId: q.id,
          key: `A${toAi.length + 1}`,
          question: q.prompt,
          expected: q.expectedAnswer ?? "",
          given,
          style,
          // Humanities and language short answers asking for several things (owner, 2026-12-15): a mark per part.
          parts: style !== "science" ? (q.markingPoints ?? []).map((p) => p.text) : [],
        });
    }
  }
  if (toAi.length) {
    // Never limited by the daily limits or the budget: a submitted exam is always marked.
    const learner = await loadLearner(exam.studentId);
    const marked = await withAiContext({ purpose: "mark_answers", holder: learner ? holderRef(learner.holder) : null, studentId: exam.studentId }, () =>
      ai().markAnswers(toAi.map(({ key, question, expected, given, style, parts }) => ({ key, question, expected, given, style, parts }))),
    );
    for (const m of marked) {
      const src = toAi.find((t) => t.key === m.key)!;
      const q = rows.find((r) => r.q.id === src.questionId)!.q;
      if (m.partsMet?.length) {
        // A mark per part; an older question gets the parts the marker found, and their marks, from now on.
        const { awarded } = longResult(m.partsMet, m.partsMet.length);
        if (m.partsFound?.length) q.marks = m.partsFound.length;
        result.push({ questionId: q.id, topicId: q.topicId, awarded, correct: m.correct, reason: m.correct ? null : m.reason || null, by: "ai", points: m.partsMet, textbookNote: m.textbookNote ?? null, partsFound: m.partsFound ?? undefined });
      } else {
        result.push({ questionId: q.id, topicId: q.topicId, awarded: m.correct ? q.marks : 0, correct: m.correct, reason: m.correct ? null : m.reason || null, by: "ai", textbookNote: m.textbookNote ?? null });
      }
    }
  }

  if (longToAi.length) {
    // Written answers, photos included, in one call; never limited by the daily limits or the budget either.
    const learner = await loadLearner(exam.studentId);
    const marked = await withAiContext({ purpose: "mark_answers", holder: learner ? holderRef(learner.holder) : null, studentId: exam.studentId }, () =>
      ai().markLongAnswers(longToAi.map(({ key, style, question, points, modelAnswer, text, photos }) => ({ key, style, question, points, modelAnswer, text, photos }))),
    );
    for (const m of marked) {
      const src = longToAi.find((t) => t.key === m.key)!;
      const q = rows.find((r) => r.q.id === src.questionId)!.q;
      const { awarded, verdict } = longResult(m.pointsMet, q.marks);
      result.push({
        questionId: q.id,
        topicId: q.topicId,
        awarded,
        correct: verdict === "correct",
        reason: m.feedback || null,
        by: "ai",
        points: m.pointsMet,
        readFromPhoto: m.readFromPhoto,
        topics: topicCredit(q.markingPoints ?? [], m.pointsMet),
      });
    }
  }

  const awarded = result.reduce((s, r) => s + r.awarded, 0);
  const available = rows.reduce((s, r) => s + r.q.marks, 0);
  const score = scoreOutOf10(awarded, available);
  const correctCount = result.filter((r) => r.correct).length;

  let writeNext = false;
  let markedNow = false;
  await db.transaction(async (tx) => {
    // Lock the exam row: only one marking run may finish it.
    const locked = await tx.execute<{ status: string }>(sql`select status from exams where id = ${examId} for update`);
    if (locked.rows[0]?.status !== "marking") return;
    markedNow = true;

    const [student] = await tx.select().from(students).where(eq(students.id, exam.studentId));
    const [track] = await tx.select().from(tracks).where(eq(tracks.id, exam.trackId));
    const before = (await topicStrengths(exam.studentId, [exam.trackId], tx)).get(exam.trackId) ?? [];

    // Parts found in an older humanities question are kept with it, so its marks and parts show on the marked paper.
    for (const r of result.filter((r) => r.partsFound?.length)) {
      await tx
        .update(questions)
        .set({ marks: r.partsFound!.length, markingPoints: r.partsFound!.map((text) => ({ text, topicId: r.topicId })) })
        .where(eq(questions.id, r.questionId));
    }
    await tx.insert(marks).values(
      result.map((r) => ({
        examId,
        questionId: r.questionId,
        marksAwarded: r.awarded,
        verdict: r.correct ? ("correct" as const) : ("missed" as const),
        reason: r.reason,
        markedBy: r.by,
        points: r.points ?? null,
        readFromPhoto: r.readFromPhoto ?? null,
        textbookNote: r.textbookNote ?? null,
      })),
    );
    // A written answer gives a result for each topic it covers: right when all that topic's points were met.
    await tx.insert(topicResults).values(
      result.flatMap((r) =>
        (r.topics ?? [{ topicId: r.topicId, correct: r.correct }]).map((t) => ({ studentId: exam.studentId, topicId: t.topicId, examId, questionId: r.questionId, correct: t.correct, answeredAt: exam.submittedAt ?? new Date() })),
      ),
    );
    const after = (await topicStrengths(exam.studentId, [exam.trackId], tx)).get(exam.trackId) ?? [];
    const nowStrong = after.filter((t) => t.strength === "strong" && before.find((b) => b.id === t.id)?.strength === "needs_work").map((t) => t.name);

    // Points (rules §8): compared with the previous marked exam in this track; streak and daily cap in the student's time zone.
    // A test prep paper (owner, 2026-12-10) is shorter and aimed at misses, so it earns no improvement points; nor does
    // a checkpoint (owner, 2026-12-12: two written answers), and an ordinary exam is compared with the last ordinary one.
    const testPrep = !!exam.testPrepId;
    const [prev] = testPrep || exam.checkpoint
      ? []
      : await tx
          .select({ id: exams.id })
          .from(exams)
          .where(and(eq(exams.trackId, exam.trackId), eq(exams.status, "marked"), isNull(exams.testPrepId), eq(exams.checkpoint, false), lt(exams.number, exam.number)))
          .orderBy(desc(exams.number))
          .limit(1);
    const previousCorrect = prev
      ? (await tx.select({ v: marks.verdict }).from(marks).where(eq(marks.examId, prev.id))).filter((m) => m.v === "correct").length
      : null;
    const submittedAt = exam.submittedAt ?? new Date();
    const tz = student!.timeZone;
    const day = todayIn(tz, submittedAt);
    const others = await tx
      .select({ at: exams.submittedAt })
      .from(exams)
      .where(and(eq(exams.studentId, exam.studentId), isNotNull(exams.submittedAt), ne(exams.id, examId)));
    const otherDays = others.map((o) => ({ day: todayIn(tz, o.at!), at: o.at! }));
    const practiceDays = new Set([day, ...otherDays.map((o) => o.day)]);
    const lines = examPoints({
      correct: correctCount,
      previousCorrect,
      topicsNowStrong: nowStrong,
      perfect: score === 10,
      examsEarlierToday: otherDays.filter((o) => o.day === day && o.at < submittedAt).length,
      practisedYesterday: practiceDays.has(addDays(day, -1)),
      streakDay: streakDays(practiceDays, day),
    });
    if (lines.length) {
      await tx.insert(pointsEvents).values(lines.map((l) => ({ studentId: exam.studentId, examId, kind: l.kind, points: l.points, label: l.label })));
    }

    await tx.update(exams).set({ status: "marked", score, markedAt: new Date() }).where(eq(exams.id, examId));
    await record({ kind: "exam_marked", student: student!, track: track!, examId, data: { exam: exam.number, round: exam.testPrepRound, prepKind: exam.testPrepKind, score } }, tx);
    // Test prep never changes the goal, asks for no next exam and looks for no missing piece (owner, 2026-12-10).
    if (testPrep) return;
    // Learn first (owner, 2026-12-30): its own low goal and its own next step; the normal goal doesn't move.
    if (track!.learnState === "learning") {
      await advanceLearning(tx, track!, exam);
      await enqueue("missing_pieces", { examId }, { tx });
      return;
    }

    // Goal (rules §3): consecutive qualifying scores in this track, newest backwards.
    // Only exams since the goal was last set count (a restarted track starts again at 0). A checkpoint is left out
    // (owner, 2026-12-12): with 6 marks, one missed point would break the run. So are the easier Learn first exams, and a Level up exam below the goal's score (domain/goals.runScores).
    const counting = await tx
      .select({ score: exams.score, endGame: exams.endGame })
      .from(exams)
      .where(and(eq(exams.trackId, exam.trackId), eq(exams.status, "marked"), isNull(exams.testPrepId), eq(exams.checkpoint, false), isNull(exams.learnPart), gt(exams.number, track!.goalSinceExam)))
      .orderBy(asc(exams.number));
    const scores = runScores(counting, track!.goalThreshold ?? 8);
    const progress = goalProgress(scores.map((s) => s.score ?? 0), track!.goalThreshold ?? 8);
    // 0.2: the goal also needs every active topic covered (rules §3); `after` already holds this exam's results.
    const reached = goalReached(progress, track!.goalRunLength ?? 3, coverageMet(after, coverageOf(track!)));
    writeNext = !reached && track!.status === "active";
    await tx
      .update(tracks)
      .set({
        goalProgress: progress,
        ...(reached && track!.status === "active" ? { status: "goal_reached" as const, goalReachedAt: new Date() } : {}),
        nextExam: writeNext ? "writing" : "none",
        nextExamHold: null,
      })
      .where(eq(tracks.id, exam.trackId));
    if (reached && track!.status === "active") await record(goalLine(student!, track!, exam, scores), tx);
    // Queued in the same transaction: a restart right after marking can't leave the track "writing" with no job.
    if (writeNext) await enqueue("write_exam", { trackId: exam.trackId }, { tx });
    // The missing piece (owner, 2026-12-02): look for a repeated mistake, or clear an open one, and email the parent.
    await enqueue("missing_pieces", { examId }, { tx });
  });

  // 0.3: questions missed on topics that need work become flashcards.
  if (markedNow) await enqueue("write_flashcards", { trackId: exam.trackId, reason: "missed", examId });
  // Facts from history (owner, 2026-12-11): written once per track, after its first marked exam.
  if (markedNow) await queueFacts(exam.trackId);
}

/** The Activity page's line for a goal reached, with the run of scores that did it. Shared with a raised mark (recheck.ts). */
export function goalLine(student: { id: string; parentId: string | null }, track: typeof tracks.$inferSelect, exam: { id: string; number: number }, scores: { score: number | null }[]): Parameters<typeof record>[0] {
  const runLength = track.goalRunLength ?? 3;
  return {
    kind: "goal_reached",
    student,
    track,
    examId: exam.id,
    data: { exam: exam.number, goal: { threshold: track.goalThreshold ?? 8, runLength, coverage: coverageOf(track) }, scores: scores.slice(-runLength).map((s) => s.score ?? 0), sample: !!track.sampleKey },
  };
}

/** For 4.1d: is the exam still being marked? */
export async function markingStatus(studentId: string, examId: string) {
  const [row] = await db
    .select({ status: exams.status })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  return row?.status ?? null;
}

