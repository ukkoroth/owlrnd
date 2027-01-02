import "server-only";
import { rules } from "@/config/rules";
import { learnGoalStatus } from "@/domain/learnFirst";
import { learnInfoFor } from "./learnFirst";
import { expectedScores } from "./trackExtras";
import { languageOf } from "@/domain/subjectStyle";
import type { Scene } from "@/domain/visualScene";
import { coverageMet, coverageOf, inEndGame } from "@/domain/goals";
import { ANGLE_NAMES, missingAngles } from "@/domain/angles";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, sum } from "drizzle-orm";
import { nextExamFocus, nextExamPlan } from "@/domain/examMix";
import { endGamePlan } from "@/domain/endGame";
import { examTopicSummary } from "@/domain/topicStrength";
import type { ExamSpan, ScoredExam } from "@/domain/activity";
import type { RecheckView } from "@/domain/recheck";
import { db } from "./db";
import { answerFiles, answers, examQuestions, exams, markRechecks, marks, pointsEvents, questions, students, topics, tracks } from "./db/schema";
import { topicStrengths } from "./progress";

/** Total points (rules §8: the sum of points events; never decreases). */
export async function pointsTotal(studentId: string): Promise<number> {
  const [row] = await db.select({ total: sum(pointsEvents.points) }).from(pointsEvents).where(eq(pointsEvents.studentId, studentId));
  return Number(row?.total ?? 0);
}

/** Per-topic right/total for marked exams, in track order, keyed by exam id (one query for any number of exams). */
async function examTalliesOf(examIds: string[]) {
  const out = new Map<string, ReturnType<typeof examTopicSummary>>();
  if (!examIds.length) return out;
  const rows = await db
    .select({ examId: marks.examId, topicId: topics.id, name: topics.name, position: topics.position, verdict: marks.verdict })
    .from(marks)
    .innerJoin(questions, eq(questions.id, marks.questionId))
    .innerJoin(topics, eq(topics.id, questions.topicId))
    .where(inArray(marks.examId, examIds))
    .orderBy(asc(topics.position));
  const byExam = new Map<string, typeof rows>();
  for (const r of rows) byExam.set(r.examId, [...(byExam.get(r.examId) ?? []), r]);
  for (const id of examIds) out.set(id, examTopicSummary((byExam.get(id) ?? []).map((r) => ({ topicId: r.topicId, name: r.name, correct: r.verdict === "correct" }))));
  return out;
}

async function examTallies(examId: string) {
  return (await examTalliesOf([examId])).get(examId)!;
}

/** Everything 4.1e shows. Null unless the exam is the student's own and marked. */
export async function getResult(studentId: string, examId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(examId)) return null;
  const [row] = await db
    .select({ exam: exams, track: tracks })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!row || row.exam.status !== "marked") return null;
  const { exam, track } = row;

  const kindOrder = ["finish", "correct", "improvement", "topic_strong", "perfect", "streak"];
  const points = (await db.select().from(pointsEvents).where(eq(pointsEvents.examId, examId))).sort((a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind));
  const [{ n: questionCount } = { n: 0 }] = await db.select({ n: count() }).from(examQuestions).where(eq(examQuestions.examId, examId));
  const [{ n: right } = { n: 0 }] = await db.select({ n: count() }).from(marks).where(and(eq(marks.examId, examId), eq(marks.verdict, "correct")));
  const summary = await examTallies(examId);

  // What the next exam will focus on, from the same rules the exam writer uses (rules §4).
  const strengths = (await topicStrengths(studentId, [track.id])).get(track.id) ?? [];
  const goalReachedNow = track.status === "goal_reached";
  let nextFocus: string | null = null;
  // A test prep paper (owner, 2026-12-10) has no next exam: its page offers the next round.
  if (!goalReachedNow && !exam.testPrepId) {
    const mastery = coverageOf(track) === "all_mastered";
    // As the exam writer plans it: on a mastery track a strong topic not yet mastered is still to do.
    const mix = strengths.map((t, i) => ({ key: `T${i + 1}`, name: t.name, strength: mastery && t.strength === "strong" && !t.mastered ? ("not_tested" as const) : t.strength, answered: t.answered }));
    // The same choice the exam writer makes: an end-game paper on the active topics, else the usual mix.
    const endGame = endGamePlan(mix.filter((_, i) => !strengths[i]!.revisionOnly), exam.number + 1);
    nextFocus = endGame ? nextExamFocus(exam.number + 1, endGame, mix, true) : nextExamFocus(exam.number + 1, nextExamPlan(mix), mix);
    // The end-game (owner, 2027-01-02): every topic covered, and the run has begun.
    const runLength = track.goalRunLength ?? 3;
    if (inEndGame({ progress: track.goalProgress, runLength, covered: coverageMet(strengths, coverageOf(track)) })) {
      const more = runLength - track.goalProgress;
      nextFocus = `You're in the end-game: every topic is ${mastery ? "mastered" : "strong"}, and you have ${track.goalProgress} of ${runLength} good exams in a row. ${more === 1 ? "One more" : `${more} more`} at ${track.goalThreshold ?? 8} or more and you reach the goal. ${nextFocus}`;
    }
    // 0.2 (rules §3): the score run is done but some topics aren't strong yet, so the track keeps going for them.
    const toStrengthen = strengths.filter((t) => !t.revisionOnly && t.strength !== "strong").map((t) => t.name);
    if (track.goalProgress >= (track.goalRunLength ?? 3) && toStrengthen.length && !coverageMet(strengths, coverageOf(track))) {
      nextFocus = `You've met the score part of the goal. The track finishes once ${toStrengthen.length === 1 ? "this topic is" : "these topics are"} strong too: ${toStrengthen.join(", ")}. ${nextFocus}`;
    } else if (mastery && track.goalProgress >= (track.goalRunLength ?? 3) && !coverageMet(strengths, "all_mastered")) {
      // Topic mastery (owner, 2026-12-11): strong topics that still lack an angle, and which.
      const left = strengths.filter((t) => !t.revisionOnly && !t.mastered).map((t) => `${t.name} (${missingAngles(t.done).map((a) => ANGLE_NAMES[a].toLowerCase()).join(", ")})`);
      nextFocus = `You've met the score part of the goal. The track finishes once every topic is mastered: answered right when asked to recall, apply and explain it. Still to do: ${left.join("; ")}. ${nextFocus}`;
    }
  }
  // Learn first (owner, 2026-12-30): what comes next is a part of lessons, more practice, or class.
  const learn = track.learnState && exam.learnPart !== null ? ((await learnInfoFor([track.id])).get(track.id) ?? null) : null;
  if (learn) {
    const { threshold, exams: need } = rules.learnFirst.goal;
    nextFocus =
      learn.weak
        ? learn.practising
          ? `${learn.goodToday ? "Today's good exam is done. Take the next one tomorrow, to see what has stayed. " : "One more exam on these topics comes next, mostly typed answers. "}Fast Track exams come back after ${threshold} / 10 or more on ${need} different days, with half the typed answers right, and every topic right once (${learnGoalStatus(learn)}).`
          : `Short lessons come next, on ${learn.topics.map((t) => t.name).join(", ")}, then an exam on them.`
        : learn.step === "basics_done"
        ? "You've got the basics of this chapter. Fast Track exams come next: switch now, or wait until class has covered it. The button is on Today too."
        : learn.practising
          ? `You've been through every part. ${learn.goodToday ? "Today's good exam is done. Take the next one tomorrow, to see what has stayed. " : "An exam on the whole chapter comes next, mostly typed answers. "}Basics are done with ${threshold} / 10 or more on ${need} different days, with half the typed answers right, and every topic right once (${learnGoalStatus(learn)}).`
          : `Part ${learn.part} of ${learn.parts} comes next: ${learn.topics.map((t) => t.name).join(", ")}. Short lessons first, then ${learn.quick ? "a short" : "an easier"} exam.`;
  }
  // The exam that ended a round on weak topics (owner, 2026-12-31): normal exams return, or the next topics can be taught.
  const roundDone = !learn && exam.learnRound > 0 && exam.learnRound === track.learnRound && !track.learnFocus && track.status === "active" && !(await db.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.status, "marked"), gt(exams.number, exam.number))).limit(1)).length;
  const nextWeak = roundDone && strengths.some((t) => !t.revisionOnly && t.strength === "needs_work");
  if (roundDone) nextFocus = `${track.trackType === "fast_learner" ? "You've had lessons on these topics." : "You've got these topics right."} Fast Track exams go on by themselves.${nextWeak ? " For lessons on your next weakest topics, pick Learner Track on Tracks." : ""}`;
  // The last part of a Fast + Learner Track: its exams go on as Fast Track's (owner, 2027-01-02).
  const allTaught = track.trackType === "fast_learner" && !learn && !roundDone && exam.learnPart !== null && !exam.learnRound && track.status === "active";
  if (allTaught) nextFocus = "You've been through every part. Only exams from here, mostly on your weak topics.";
  const expected = exam.testPrepId ? null : ((await expectedScores(studentId, [track.id])).get(track.id) ?? null);
  const latest = !(await db.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.status, "marked"), gt(exams.number, exam.number))).limit(1)).length;
  const strongCount = strengths.filter((t) => t.strength === "strong").length;

  return {
    exam: { id: exam.id, number: exam.number, overallNumber: exam.overallNumber, score: exam.score ?? 0, submittedAt: exam.submittedAt!, testPrepRound: exam.testPrepRound, testPrepKind: exam.testPrepKind },
    testPrep: exam.testPrepId ? { id: exam.testPrepId, round: exam.testPrepRound ?? 1, kind: exam.testPrepKind ?? "practice" } : null,
    track: { id: track.id, name: track.name ?? "", colorIndex: track.colorIndex, status: track.status, goalThreshold: track.goalThreshold ?? 8, goalRunLength: track.goalRunLength ?? 3, goalProgress: track.goalProgress },
    questionCount,
    right,
    points: points.map((p) => ({ label: p.label, points: p.points })),
    pointsEarned: points.reduce((s, p) => s + p.points, 0),
    strengths: summary.strengths,
    needsWork: summary.needsWork,
    nextFocus,
    learn,
    roundDone,
    /** How the track stands after this exam; only on the latest one, since it is today's estimate. */
    expected: latest ? expected : null,
    goalReached: goalReachedNow,
    strongCount,
    topicCount: strengths.length,
    /** Topics strong for the track (rules §4), to mark them among this exam's bars. */
    strongIds: strengths.filter((t) => t.strength === "strong").map((t) => t.id),
  };
}

/** A written answer's photo ids by question, oldest first. */
export async function photosOf(examId: string): Promise<Map<string, string[]>> {
  const rows = await db.select({ id: answerFiles.id, questionId: answerFiles.questionId }).from(answerFiles).where(eq(answerFiles.examId, examId)).orderBy(asc(answerFiles.createdAt));
  const out = new Map<string, string[]>();
  for (const r of rows) out.set(r.questionId, [...(out.get(r.questionId) ?? []), r.id]);
  return out;
}

export type MarkedQuestion = {
  id: string;
  type: "multiple_choice" | "short" | "long";
  prompt: string;
  options: string[];
  correctOption: number | null;
  expectedAnswer: string | null;
  explanation: string;
  chosenOption: number | null;
  text: string | null;
  correct: boolean;
  reason: string | null;
  /** A picture shown under a wrong answer (docs/plan-wrong-answer-visuals.md), if one helps. */
  visual: Scene | null;
  /** A picture question's figure (owner, 2026-12-11), shown with the question. */
  figure: Scene | null;
  marks: number;
  awarded: number;
  /** A written answer (checkpoints, owner 2026-12-12): its marking points, each met or not, with its topic. */
  points: { text: string; topic: string; met: boolean }[] | null;
  /** What the AI read from the photos of working, or null. */
  readFromPhoto: string | null;
  /** The written answer's photo ids, oldest first. */
  photos: string[];
  /** Humanities (owner, 2026-12-15): marks given for the idea, with how the textbook puts it. */
  textbookNote: string | null;
  /** "Check this mark again" (owner, 2026-12-31), once asked for. */
  recheck: RecheckView | null;
};

/** 4.1f. Answers are shown only once the exam is marked (AI §6). */
export async function getMarkedPaper(studentId: string, examId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(examId)) return null;
  const [row] = await db
    .select({ exam: exams, trackName: tracks.name, colorIndex: tracks.colorIndex, cover: tracks.cover })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!row || row.exam.status !== "marked") return null;
  const qs = await db
    .select({ q: questions, m: marks, a: answers, r: markRechecks })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .innerJoin(marks, and(eq(marks.examId, examQuestions.examId), eq(marks.questionId, examQuestions.questionId)))
    .leftJoin(answers, and(eq(answers.examId, examQuestions.examId), eq(answers.questionId, examQuestions.questionId)))
    .leftJoin(markRechecks, and(eq(markRechecks.examId, examQuestions.examId), eq(markRechecks.questionId, examQuestions.questionId)))
    .where(eq(examQuestions.examId, examId))
    .orderBy(asc(examQuestions.position));
  const photos = await photosOf(examId);
  const topicIds = [...new Set(qs.flatMap(({ q }) => (q.markingPoints ?? []).map((p) => p.topicId)))];
  const names = new Map(topicIds.length ? (await db.select({ id: topics.id, name: topics.name }).from(topics).where(inArray(topics.id, topicIds))).map((t) => [t.id, t.name]) : []);
  return {
    id: row.exam.id,
    number: row.exam.number,
    testPrepRound: row.exam.testPrepRound,
    testPrepKind: row.exam.testPrepKind,
    score: row.exam.score ?? 0,
    trackName: row.trackName ?? "",
    colorIndex: row.colorIndex,
    cover: row.cover,
    language: languageOf(row.trackName),
    questions: qs.map(
      ({ q, m, a, r }): MarkedQuestion => ({
        id: q.id,
        type: q.type,
        prompt: q.prompt,
        options: q.options,
        correctOption: q.correctOption,
        expectedAnswer: q.expectedAnswer,
        explanation: q.explanation,
        chosenOption: a?.chosenOption ?? null,
        text: a?.text ?? null,
        correct: m.verdict === "correct",
        reason: m.reason,
        visual: q.visual ?? null,
        figure: q.figure ?? null,
        marks: q.marks,
        awarded: m.marksAwarded,
        // Written answers, and humanities short answers marked part by part (owner, 2026-12-15).
        points:
          q.type === "long" || (q.type === "short" && m.points?.length)
            ? (q.markingPoints ?? []).map((p, i) => ({ text: p.text, topic: q.type === "long" ? names.get(p.topicId) ?? "" : "", met: !!m.points?.[i] }))
            : null,
        readFromPhoto: m.readFromPhoto,
        photos: photos.get(q.id) ?? [],
        textbookNote: m.textbookNote,
        recheck: r && {
          status: r.status,
          message: r.message,
          before: { awarded: r.awardedBefore, marks: r.marksBefore },
          after: r.awardedAfter !== null && r.marksAfter !== null ? { awarded: r.awardedAfter, marks: r.marksAfter } : null,
          by: r.askedBy,
        },
      }),
    ),
  };
}

/** Per marked exam (3d), keyed by exam id: topics right in that exam (≥ 80%) and topics missed. Not track strength. */
export async function examTopicLines(examIds: string[]) {
  const out = new Map<string, { strong: string[]; needsWork: string[] }>();
  for (const [id, s] of await examTalliesOf(examIds)) out.set(id, { strong: s.strengths.map((t) => t.name), needsWork: s.needsWork.map((t) => t.name) });
  return out;
}

/** Latest marked scores of a track, oldest first (score bars on track cards). */
export async function recentScores(trackIds: string[], perTrack = 5) {
  const out = new Map<string, number[]>(trackIds.map((id) => [id, []]));
  if (!trackIds.length) return out;
  const rows = await db
    .select({ trackId: exams.trackId, score: exams.score })
    .from(exams)
    .where(and(inArray(exams.trackId, trackIds), eq(exams.status, "marked"), isNull(exams.testPrepId)))
    .orderBy(desc(exams.number));
  for (const r of rows) {
    const list = out.get(r.trackId)!;
    if (list.length < perTrack) list.unshift(r.score ?? 0);
  }
  return out;
}

/** 2k: "Physics, 8 / 10 on 14 Nov" and the student's needs-work topics across tracks. */
export async function lastExamSummary(studentId: string) {
  const [last] = await db
    .select({ trackName: tracks.name, score: exams.score, markedAt: exams.markedAt, submittedAt: exams.submittedAt, tz: students.timeZone })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .innerJoin(students, eq(students.id, exams.studentId))
    .where(and(eq(exams.studentId, studentId), eq(exams.status, "marked")))
    .orderBy(desc(exams.submittedAt))
    .limit(1);
  if (!last) return null;
  const subject = (last.trackName ?? "").split(":")[0]!.trim();
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: last.tz }).format(last.submittedAt!);
  const trackIds = (await db.select({ id: tracks.id }).from(tracks).where(and(eq(tracks.studentId, studentId), inArray(tracks.status, ["active", "paused"])))).map((t) => t.id);
  const strengths = await topicStrengths(studentId, trackIds);
  const weak = [...strengths.values()].flat().filter((t) => t.strength === "needs_work").map((t) => t.name);
  return { line: `${subject}, ${last.score} / 10 on ${day}`, needsWork: weak.slice(0, 3).join(", ") };
}

/** Submitted-exam times for the activity charts (rules §9). */
export async function practiceTimes(studentId: string): Promise<Date[]> {
  const rows = await db.select({ at: exams.submittedAt }).from(exams).where(and(eq(exams.studentId, studentId), isNotNull(exams.submittedAt)));
  return rows.map((r) => r.at!);
}

/**
 * Start, submit and answer-save times of the learner's submitted exams, for the time spent writing exams each day.
 * Pass examIds to fetch just those exams.
 */
export async function examSpans(studentId: string, examIds?: string[]): Promise<ExamSpan[]> {
  if (examIds && !examIds.length) return [];
  const rows = await db
    .select({ id: exams.id, startedAt: exams.startedAt, submittedAt: exams.submittedAt })
    .from(exams)
    .where(and(eq(exams.studentId, studentId), isNotNull(exams.submittedAt), examIds ? inArray(exams.id, examIds) : undefined));
  const ids = rows.map((r) => r.id);
  const saves = ids.length ? await db.select({ examId: answers.examId, at: answers.savedAt }).from(answers).where(inArray(answers.examId, ids)) : [];
  const byExam = new Map<string, Date[]>();
  for (const a of saves) byExam.set(a.examId, [...(byExam.get(a.examId) ?? []), a.at]);
  return rows.map((r) => ({ id: r.id, startedAt: r.startedAt, submittedAt: r.submittedAt!, answeredAt: byExam.get(r.id) ?? [] }));
}

/** 3d overall chart: the learner's latest marked exams across all tracks, oldest first. */
export async function examScores(studentId: string, limit = 50): Promise<ScoredExam[]> {
  const rows = await db
    .select({ id: exams.id, trackId: tracks.id, trackName: tracks.name, colorIndex: tracks.colorIndex, overallNumber: exams.overallNumber, score: exams.score, submittedAt: exams.submittedAt })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.studentId, studentId), eq(exams.status, "marked"), isNotNull(exams.score), isNotNull(exams.submittedAt)))
    .orderBy(desc(exams.submittedAt))
    .limit(limit);
  return rows.reverse().map((r) => ({ ...r, trackName: r.trackName ?? "Track", score: r.score!, submittedAt: r.submittedAt! }));
}

/** 4.3a: the student's points events. */
export async function pointsEventsOf(studentId: string) {
  return db.select().from(pointsEvents).where(eq(pointsEvents.studentId, studentId));
}
