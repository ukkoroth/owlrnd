import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import { expectedScore, type ExpectedScore, type GivenAnswer } from "@/domain/expectedScore";
import { canHaveLessons } from "@/domain/learnFirst";
import { planComesFirst, quickMinutesLeft, type PartScore, type TrackType } from "@/domain/trackType";
import { todayIn } from "@/domain/tracks";
import type { Actor } from "@/domain/permissions";
import { db } from "./db";
import { examQuestions, exams, marks, questions, students, topicResults, topics } from "./db/schema";
import { learnInfoFor, type LearnInfo } from "./learnFirst";
import { authorizeTrack, type Track } from "./learners";
import { dueRecallFor } from "./learnRecall";
import { topicStrengths, type TopicWithStrength } from "./progress";

/** What every track card shows about the track's type (owner, 2027-01-02; rules §4a, §9h). */
export type TrackExtras = {
  type: TrackType;
  /** The dropdown is offered: a running track with something to open, never while that is being prepared. */
  switchable: boolean;
  /** "Your plan" opens before the first exam or lesson. */
  planFirst: boolean;
  expected: ExpectedScore | null;
  /** The chapter's parts on a track with lessons, each with its exam's result once marked. */
  parts: PartScore[];
  /** Estimated minutes left on a Fast + Learner Track. */
  minutesLeft: number;
  /** The test is today and the track isn't finished. */
  examToday: boolean;
  /** Missed in its lessons' answers from memory and coming back today. */
  recallDue: number;
  /** Learner Track, today's good exam done: the next one is for tomorrow. */
  doneToday: boolean;
};

/** Per track, its expected score; tracks without a marked exam are left out. */
export async function expectedScores(studentId: string, trackIds: string[]): Promise<Map<string, ExpectedScore>> {
  const out = new Map<string, ExpectedScore>();
  if (!trackIds.length || !rules.expectedScore.enabled) return out;
  const tps = await db.select({ id: topics.id, trackId: topics.trackId }).from(topics).where(and(inArray(topics.trackId, trackIds), eq(topics.revisionOnly, false)));
  if (!tps.length) return out;
  const rows = await db
    .select({ topicId: topicResults.topicId, examId: topicResults.examId, correct: topicResults.correct, type: questions.type })
    .from(topicResults)
    .innerJoin(questions, eq(questions.id, topicResults.questionId))
    .leftJoin(examQuestions, and(eq(examQuestions.examId, topicResults.examId), eq(examQuestions.questionId, topicResults.questionId)))
    .where(and(eq(topicResults.studentId, studentId), isNotNull(topicResults.examId), inArray(topicResults.topicId, tps.map((t) => t.id))))
    .orderBy(asc(topicResults.answeredAt), asc(topicResults.examId), asc(examQuestions.position), asc(topicResults.id));
  for (const trackId of trackIds) {
    const mine = tps.filter((t) => t.trackId === trackId);
    const ids = new Set(mine.map((t) => t.id));
    const given = rows.filter((r) => ids.has(r.topicId));
    const byTopic = new Map<string, (GivenAnswer & { examId: string })[]>(mine.map((t) => [t.id, []]));
    for (const r of given) byTopic.get(r.topicId)!.push({ correct: r.correct, multipleChoice: r.type === "multiple_choice", examId: r.examId! });
    const score = expectedScore([...byTopic.values()], given.at(-1)?.examId ?? null);
    if (score) out.set(trackId, score);
  }
  return out;
}

export async function trackExtras(studentId: string, rows: Track[], learning: Map<string, LearnInfo>, strengths: Map<string, TopicWithStrength[]>): Promise<Map<string, TrackExtras>> {
  const out = new Map<string, TrackExtras>();
  if (!rows.length) return out;
  const ids = rows.map((r) => r.id);
  const [student] = await db.select({ timeZone: students.timeZone }).from(students).where(eq(students.id, studentId));
  const today = todayIn(student!.timeZone);
  const [expected, due] = [await expectedScores(studentId, ids), await dueRecallFor(ids)];
  const taught = rows.filter((t) => t.trackType !== "fast").map((t) => t.id);
  const tps = taught.length ? await db.select({ trackId: topics.trackId, part: topics.learnPart }).from(topics).where(and(inArray(topics.trackId, taught), isNotNull(topics.learnPart))) : [];
  const exs = await db
    .select({ id: exams.id, trackId: exams.trackId, status: exams.status, number: exams.number, part: exams.learnPart, round: exams.learnRound, startedAt: exams.startedAt })
    .from(exams)
    .where(and(inArray(exams.trackId, ids), isNull(exams.testPrepId)))
    .orderBy(asc(exams.number));
  const partExams = exs.filter((e) => taught.includes(e.trackId) && e.status === "marked" && e.part !== null && !e.round);
  const results = partExams.length
    ? await db
        .select({ examId: marks.examId, of: sql<number>`count(*)::int`, right: sql<number>`(count(*) filter (where ${marks.verdict} = 'correct'))::int` })
        .from(marks)
        .where(inArray(marks.examId, partExams.map((e) => e.id)))
        .groupBy(marks.examId)
    : [];
  for (const t of rows) {
    const learn = learning.get(t.id) ?? null;
    const mine = exs.filter((e) => e.trackId === t.id);
    const numbers = [...new Set(tps.filter((x) => x.trackId === t.id).map((x) => x.part!))].sort((a, b) => a - b);
    const parts = numbers.map((n): PartScore => {
      // A part's own exam is the first one after its lessons.
      const exam = partExams.find((e) => e.trackId === t.id && e.part === n);
      const r = exam && results.find((x) => x.examId === exam.id);
      return { part: n, lessons: tps.filter((x) => x.trackId === t.id && x.part === n).length, score: r ? { right: r.right, of: r.of } : null };
    });
    const active = (strengths.get(t.id) ?? []).filter((x) => !x.revisionOnly);
    const openable = learn?.step === "lessons" || learn?.step === "basics_done" || t.nextExam === "failed" || (learn?.step !== "writing" && mine.some((e) => e.status === "ready" || e.status === "in_progress"));
    const onlyWeak = !!learn?.weak;
    out.set(t.id, {
      type: t.trackType,
      switchable: canHaveLessons(t) && openable,
      planFirst: t.status === "active" && planComesFirst(t, mine.some((e) => e.startedAt) || !!learn?.started || !!learn?.topics.some((x) => x.done)),
      expected: expected.get(t.id) ?? null,
      parts: onlyWeak ? [] : parts,
      minutesLeft: quickMinutesLeft({
        partsLeft: learn ? learn.parts - learn.part + 1 : 0,
        topicsLeft: active.filter((x) => !x.mastered).length,
        goodExamsLeft: Math.max(0, (t.goalRunLength ?? rules.goal.defaultRunLength) - t.goalProgress),
      }),
      examToday: t.trackType === "fast_learner" && t.status === "active" && t.testDate === today,
      recallDue: due.get(t.id) ?? 0,
      doneToday: t.trackType === "learner" && t.status === "active" && !!learn?.goodToday && learn.step === "exam" && !mine.some((e) => e.status === "in_progress"),
    });
  }
  return out;
}

/** What "Your plan" draws and where its Start goes; null while there is nothing to start. */
export async function getPlanTrack(actor: Actor, trackId: string) {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own || own.track.status !== "active") return null;
  const { track } = own;
  const learning = await learnInfoFor([trackId]);
  const learn = learning.get(trackId);
  const extras = (await trackExtras(track.studentId, [track], learning, await topicStrengths(track.studentId, [trackId]))).get(trackId)!;
  const lessons = learn?.step === "lessons";
  const [open] = await db.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress"]))).orderBy(asc(exams.number)).limit(1);
  if (!lessons && (!open || learn?.step === "writing" || learn?.step === "basics_done")) return null;
  const tps = await db.select({ name: topics.name, part: topics.learnPart }).from(topics).where(and(eq(topics.trackId, trackId), eq(topics.revisionOnly, false))).orderBy(asc(topics.position));
  const numbers = [...new Set(tps.map((t) => t.part).filter((p) => p !== null))].sort((a, b) => a - b);
  return {
    track,
    topics: tps.map((t) => t.name),
    parts: numbers.map((n) => tps.filter((t) => t.part === n).map((t) => t.name)),
    lessons,
    exam: open?.id ?? null,
    // A round on weak topics isn't a track's start.
    planFirst: extras.planFirst && !learn?.weak,
  };
}
