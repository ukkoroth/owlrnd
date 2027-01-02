import "server-only";
import { record, writingFailed } from "./activity";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import type { Cover } from "@/domain/trackCover";
import { holderRef } from "@/domain/accounts";
import { formatClass } from "@/domain/identity";
import {
  answerLesson,
  assignParts,
  basicsDone,
  canHaveLessons,
  canLearnFirst,
  learnChoice,
  checkView,
  goodDays,
  initialLessonState,
  learningNow,
  lessonOver,
  type LearnChoice,
  type LearnGoal,
  type LearnState,
  type LessonCheckView,
  type TaughtTopic,
  type TopicLesson,
} from "@/domain/learnFirst";
import type { Actor } from "@/domain/permissions";
import { languageOf, subjectStyleOf } from "@/domain/subjectStyle";
import type { Scene } from "@/domain/visualScene";
import { ai, type PractisedTopic } from "./ai";
import { examWriteBlocked, withAiContext } from "./ai/usage";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { answers, exams, jobs, marks, questions, students, topicLessons, topicResults, topics, tracks } from "./db/schema";
import { trackMaterial } from "./examWriter";
import { enqueue } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { authorizeTrack, loadLearner, type Track } from "./learners";
import { askForRecall, dueViewOf, recallBeingWritten, recallFor, recallLeft, roundView, statesOf, type RecallView } from "./learnRecall";
import { topicStrengths } from "./progress";
import { quickMinutesLeft, type TrackType } from "@/domain/trackType";
import { todayIn } from "@/domain/tracks";

/**
 * Learn first (owner, 2026-12-30; rules in domain/learnFirst.ts, docs/plan-learn-first.md). While a track is "learning",
 * write_exam (examWriter.ts) writes the part's lessons first (the write_lessons job here), then the part's easier exam,
 * which waits until the lessons are done. The next part opens when that exam is marked.
 *
 * A round on weak topics (owner, 2026-12-31) works the same way with one part, `tracks.learnFocus`: its lessons and exams
 * carry the round's number (`learnRound`; the chapter's own are 0), so each run counts only its own. When its goal is
 * met, normal exams return by themselves.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

/** The lessons and exams the track is on: 0 the chapter's, else a round on weak topics. */
const roundOf = (t: Pick<Track, "learnFocus" | "learnRound">) => (t.learnFocus ? t.learnRound : 0);
/** The topics being taught, with their part: the chapter's, or the round's (all in one part). */
function runTopics<T extends { id: string; learnPart: number | null }>(t: Pick<Track, "learnFocus">, tps: T[]): (T & { part: number })[] {
  if (t.learnFocus) return tps.filter((x) => t.learnFocus!.topicIds.includes(x.id)).map((x) => ({ ...x, part: 1 }));
  return tps.filter((x) => x.learnPart !== null).map((x) => ({ ...x, part: x.learnPart! }));
}
const partOf = (t: Pick<Track, "learnFocus" | "learnPart">) => (t.learnFocus ? 1 : t.learnPart);

// ── Starting and ending ────────────────────────────────────────────────────

/** Gives a part to every topic to be learned that has none yet, after the parts there are. Returns the first new part, or null. */
export async function assignLearnParts(trackId: string, tx: Executor): Promise<number | null> {
  const tps = await tx.select().from(topics).where(and(eq(topics.trackId, trackId), eq(topics.revisionOnly, false))).orderBy(asc(topics.position));
  const waiting = tps.filter((t) => t.learnPart === null);
  if (!waiting.length) return null;
  const firstPart = Math.max(0, ...tps.map((t) => t.learnPart ?? 0)) + 1;
  const parts = assignParts(waiting.length, firstPart);
  for (const [i, t] of waiting.entries()) await tx.update(topics).set({ learnPart: parts[i]! }).where(eq(topics.id, t.id));
  return firstPart;
}

/** Exams of the track that are ready but not started. Test prep papers are left alone. */
const waitingExam = (trackId: string) => and(eq(exams.trackId, trackId), eq(exams.status, "ready"), isNull(exams.testPrepId));

/** The two track types with lessons (owner, 2027-01-02): a little each day, or in one sitting. */
type LessonType = Exclude<TrackType, "fast">;

/** Starts a track's lessons. A waiting exam not started yet is dropped (its questions stay for later). */
export async function beginLearning(trackId: string, tx: Tx, type: LessonType = "learner") {
  await assignLearnParts(trackId, tx);
  await tx.delete(exams).where(waitingExam(trackId));
  await tx.update(tracks).set({ trackType: type, learnState: "learning", learnPart: 1, learnUnlockedPart: 0, learnFocus: null, learnStoppedAt: null, nextExam: "writing", nextExamHold: null }).where(eq(tracks.id, trackId));
  await enqueue("write_exam", { trackId }, { tx });
}

/** Starts a round on weak topics (owner, 2026-12-31). A waiting exam not started yet is dropped. */
async function beginWeakRound(track: Track, topicIds: string[], tx: Tx, type: LessonType) {
  await tx.delete(exams).where(waitingExam(track.id));
  await tx
    .update(tracks)
    .set({ trackType: type, learnState: "learning", learnFocus: { topicIds }, learnRound: track.learnRound + 1, learnStoppedAt: null, nextExam: "writing", nextExamHold: null })
    .where(eq(tracks.id, track.id));
  await enqueue("write_exam", { trackId: track.id }, { tx });
}

/**
 * The lessons are over and Fast Track exams go on by themselves, towards the track's goal: after the last part of a Fast +
 * Learner Track (owner, 2027-01-02), and after a round on weak topics.
 */
async function onToExams(track: Pick<Track, "id" | "status">, type: TrackType, tx: Tx) {
  const active = track.status === "active";
  await tx.update(tracks).set({ trackType: type, learnState: "taught", learnFocus: null, learnStoppedAt: null, nextExam: active ? "writing" : "none", nextExamHold: null }).where(eq(tracks.id, track.id));
  if (active) await enqueue("write_exam", { trackId: track.id }, { tx });
}

/**
 * Back to the lessons after they were stopped (owner, 2026-12-31: that may have been a slip or a try-out). It goes on
 * where it stopped: the part, the lessons done and the exams so far all count. Topics added meanwhile become further parts.
 */
async function resumeLearning(track: Track, tx: Tx, type: LessonType) {
  if (!track.learnFocus) await assignLearnParts(track.id, tx);
  await tx.delete(exams).where(waitingExam(track.id));
  await tx.update(tracks).set({ trackType: type, learnState: "learning", learnFocus: track.learnFocus, learnStoppedAt: null }).where(eq(tracks.id, track.id));
  const info = (await learnInfoFor([track.id], tx)).get(track.id)!;
  // In one sitting there is nothing left to learn once every part has had its exam.
  if (type === "fast_learner" && info.practising) return onToExams(track, type, tx);
  // The basics were done already: it waits for class again, with no new exam.
  if (basicsDone(info)) {
    await tx.update(tracks).set({ learnState: "basics_done", nextExam: "none", nextExamHold: null }).where(eq(tracks.id, track.id));
    return;
  }
  if (track.learnFocus) {
    await tx.update(tracks).set({ nextExam: "writing", nextExamHold: null }).where(eq(tracks.id, track.id));
    await enqueue("write_exam", { trackId: track.id }, { tx });
    return;
  }
  // The current part has had its exam (it was the last one, or was marked meanwhile): the next part, when there is one.
  const [had] = await tx.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.learnPart, track.learnPart), eq(exams.learnRound, 0), eq(exams.status, "marked"))).limit(1);
  await tx.update(tracks).set({ ...(had && track.learnPart < info.parts ? { learnPart: track.learnPart + 1 } : {}), nextExam: "writing", nextExamHold: null }).where(eq(tracks.id, track.id));
  await enqueue("write_exam", { trackId: track.id }, { tx });
}

/** What the lessons would be on now (domain/learnFirst.ts learnChoice). */
async function chooseLearning(track: Track, tx: Pick<typeof db, "select">): Promise<{ choice: LearnChoice; names: Map<string, string> }> {
  const marked = await tx
    .select({ number: exams.number, learnPart: exams.learnPart, learnRound: exams.learnRound })
    .from(exams)
    .where(and(eq(exams.trackId, track.id), eq(exams.status, "marked"), isNull(exams.testPrepId)));
  const normal = marked.filter((e) => e.learnPart === null);
  const strengths = (await topicStrengths(track.studentId, [track.id], tx)).get(track.id) ?? [];
  // The latest round's topics, until a normal exam has shown how they stand.
  const lastRound = track.learnRound ? Math.max(0, ...marked.filter((e) => e.learnRound === track.learnRound).map((e) => e.number)) : 0;
  const fresh = lastRound > 0 && !normal.some((e) => e.number > lastRound);
  const taught = fresh ? new Set((await tx.select({ id: topicLessons.topicId }).from(topicLessons).where(and(eq(topicLessons.trackId, track.id), eq(topicLessons.round, track.learnRound)))).map((r) => r.id)) : new Set<string>();
  const tps = await tx.select({ part: topics.learnPart, revisionOnly: topics.revisionOnly }).from(topics).where(eq(topics.trackId, track.id));
  // The chapter's own lessons, whatever is on now.
  const chapter = track.learnPart > 0 && tps.every((t) => t.revisionOnly || t.part !== null) ? (await infoOf([{ ...track, learnState: "learning", learnFocus: null }], tx)).get(track.id)! : null;
  const choice = learnChoice({
    stopped: track.learnState === "taught" && track.learnStoppedAt !== null && !normal.some((e) => e.number > track.learnStoppedAt!),
    // Basics done, or every part taught and normal exams taken since (tracks from before the goal asked for bridge exams).
    chapterDone: !!chapter && (basicsDone(chapter) || (chapter.practising && normal.some((e) => e.number > Math.max(0, ...marked.filter((x) => x.learnPart !== null && !x.learnRound).map((x) => x.number))))),
    normalExams: normal.length,
    topics: strengths.map((t) => ({ ...t, justTaught: taught.has(t.id) })),
  });
  return { choice, names: new Map(strengths.map((t) => [t.id, t.name])) };
}

/** The choice in words, for the message before a switch. */
type LearnChoiceView = { kind: LearnChoice["kind"]; topics: string[]; more: number; whole: boolean; noneWeak: boolean; /** The chapter's lessons were begun before. */ begun: boolean };

export async function getLearnChoice(actor: Actor, trackId: string): Promise<LearnChoiceView | null> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own || !canLearnFirst(own.track)) return null;
  return choiceView(own.track);
}
async function choiceView(track: Track): Promise<LearnChoiceView> {
  const { choice, names } = await chooseLearning(track, db);
  const ids = choice.kind === "weak" ? choice.topicIds : choice.kind === "resume" ? (track.learnFocus?.topicIds ?? []) : [];
  return {
    kind: choice.kind,
    topics: ids.flatMap((id) => names.get(id) ?? []),
    more: choice.kind === "weak" ? choice.more : 0,
    whole: choice.kind === "weak" && choice.whole,
    noneWeak: choice.kind === "whole" && choice.noneWeak,
    begun: track.learnPart > 0,
  };
}

/**
 * Starts the lessons of a running track that isn't learning now, as often as wanted. The learner may ask too. It
 * picks by progress (learnChoice); `whole` asks for the whole chapter where weak topics were picked.
 */
export async function startLearnFirst(actor: Actor, trackId: string, whole = false, type: LessonType = "learner"): Promise<boolean> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own) return false;
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(tracks).where(eq(tracks.id, trackId)).for("update");
    if (!t || !canLearnFirst(t) || !(await startLessons(t, tx, whole, type))) return false;
    await recordType(own.student, t, type, actor.kind, tx);
    return true;
  });
}
async function startLessons(t: Track, tx: Tx, whole: boolean, type: LessonType): Promise<boolean> {
  const { choice } = await chooseLearning(t, tx);
  if (choice.kind === "none") return false;
  if (choice.kind === "resume") await resumeLearning(t, tx, type);
  else if (choice.kind === "weak" && !(whole && choice.whole)) await beginWeakRound(t, choice.topicIds, tx, type);
  else if (t.learnPart > 0) await resumeLearning({ ...t, learnFocus: null }, tx, type);
  else await beginLearning(t.id, tx, type);
  return true;
}

/** The lessons stop: Fast Track exams and the track's goal from here. They can be gone on with later. */
export async function taughtInClass(actor: Actor, trackId: string): Promise<boolean> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own) return false;
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(tracks).where(eq(tracks.id, trackId)).for("update");
    if (!t || !learningNow(t.learnState) || (t.status !== "active" && t.status !== "paused")) return false;
    await stopLessons(t, tx);
    await recordType(own.student, t, "fast", actor.kind, tx);
    return true;
  });
}
/** A line on the Activity page when the track's type is another one now. `by` null: it changed by itself. */
async function recordType(student: { id: string; parentId: string | null }, before: Track, to: TrackType, by: Actor["kind"] | null, tx: Tx) {
  if (before.trackType !== to) await record({ kind: "type_changed", student, by, track: before, data: { from: before.trackType, to } }, tx);
}
async function stopLessons(t: Track, tx: Tx) {
  await tx.delete(exams).where(waitingExam(t.id));
  const active = t.status === "active";
  const [{ last } = { last: 0 }] = await tx.select({ last: sql<number>`coalesce(max(${exams.number}), 0)::int` }).from(exams).where(eq(exams.trackId, t.id));
  // A paused track gets its exam when it is resumed.
  await tx.update(tracks).set({ trackType: "fast", learnState: "taught", learnStoppedAt: last, nextExam: active ? "writing" : "none", nextExamHold: null }).where(eq(tracks.id, t.id));
  if (active) await enqueue("write_exam", { trackId: t.id }, { tx });
}

// ── Switching the track type (owner, 2027-01-02; rules §9h) ─────────────────

/** What the dropdown says before a switch: the words are put together in domain/trackSwitch.ts. */
export type SwitchView = {
  to: TrackType;
  /** An exam is started: it is finished first. */
  finishFirst: number | null;
  /** The lessons are on now. */
  learning: boolean;
  /** Every part has been taught, so switching between types with lessons only changes the exams. */
  allTaught: boolean;
  /** What the lessons would be on; null when switching to Fast Track or while they are on. */
  choice: LearnChoiceView | null;
  minutesLeft: number;
};

/** The started exam's number, or "preparing" while nothing can be opened yet: no switching then. */
async function switchBlock(t: Track, tx: Pick<typeof db, "select">): Promise<number | "preparing" | null> {
  const open = await tx.select({ number: exams.number, status: exams.status }).from(exams).where(and(eq(exams.trackId, t.id), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress", "submitted", "marking"])));
  const started = open.find((e) => e.status === "in_progress");
  if (started) return started.number;
  if (open.some((e) => e.status !== "ready")) return "preparing"; // being marked: what comes next isn't known yet
  const step = (await learnInfoFor([t.id], tx)).get(t.id)?.step;
  if (step === "lessons" || step === "basics_done" || t.nextExam === "failed") return null;
  return step !== "writing" && open.length ? null : "preparing";
}

export async function getSwitchView(actor: Actor, trackId: string, to: TrackType): Promise<SwitchView | null> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own || !canHaveLessons(own.track) || own.track.trackType === to) return null;
  const t = own.track;
  const block = await switchBlock(t, db);
  if (block === "preparing") return null;
  const info = (await learnInfoFor([t.id])).get(t.id) ?? null;
  const strengths = ((await topicStrengths(t.studentId, [t.id])).get(t.id) ?? []).filter((x) => !x.revisionOnly);
  const choice = to !== "fast" && !info ? await choiceView(t) : null;
  const parts = new Set((await db.select({ part: topics.learnPart }).from(topics).where(and(eq(topics.trackId, t.id), eq(topics.revisionOnly, false)))).map((x) => x.part));
  parts.delete(null);
  const allTaught = info ? info.state === "basics_done" || info.practising : t.trackType === "fast_learner" && t.learnPart > 0;
  return {
    to,
    finishFirst: block,
    learning: !!info,
    allTaught,
    choice,
    minutesLeft: quickMinutesLeft({
      partsLeft: allTaught ? 0 : info ? info.parts - info.part + 1 : choice?.kind === "weak" ? 1 : parts.size ? Math.max(0, parts.size - t.learnPart + 1) : Math.ceil(strengths.length / rules.learnFirst.topicsPerPart),
      topicsLeft: strengths.filter((x) => !x.mastered).length,
      goodExamsLeft: Math.max(0, (t.goalRunLength ?? rules.goal.defaultRunLength) - t.goalProgress),
    }),
  };
}

/** Switches to another track type. Lessons, scores and points stay; a waiting exam that no longer fits is replaced. */
export async function switchTrackType(actor: Actor, trackId: string, to: TrackType, whole = false): Promise<boolean> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own) return false;
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(tracks).where(eq(tracks.id, trackId)).for("update");
    if (!t || !canHaveLessons(t) || t.trackType === to || (await switchBlock(t, tx)) !== null || !(await switchTo(t, to, whole, tx))) return false;
    await recordType(own.student, t, to, actor.kind, tx);
    return true;
  });
}
async function switchTo(t: Track, to: TrackType, whole: boolean, tx: Tx): Promise<boolean> {
    const trackId = t.id;
    const rename = () => tx.update(tracks).set({ trackType: to }).where(eq(tracks.id, trackId));
    if (to === "fast") {
      if (learningNow(t.learnState)) await stopLessons(t, tx);
      else await rename(); // a Fast + Learner Track past its lessons: its exams are Fast Track's already
      return true;
    }
    if (!learningNow(t.learnState)) {
      if (await startLessons(t, tx, whole, to)) return true;
      // Nothing is left to teach: Fast + Learner Track's exams are the same ones, Learner Track has nothing to offer.
      if (to === "fast_learner") await rename();
      return to === "fast_learner";
    }
    // Lessons are on: the same ones at the other pace, with the exam that waits behind them written again.
    await tx.delete(exams).where(waitingExam(trackId));
    const info = (await learnInfoFor([trackId], tx)).get(trackId)!;
    if (to === "fast_learner" && (info.state === "basics_done" || info.practising)) await onToExams(t, to, tx);
    else {
      await tx.update(tracks).set({ trackType: to, nextExam: "writing", nextExamHold: null }).where(eq(tracks.id, trackId));
      await enqueue("write_exam", { trackId }, { tx });
    }
    return true;
}

/** Start was pressed on "Your plan": it isn't shown again. */
export async function planSeen(actor: Actor, trackId: string): Promise<boolean> {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own) return false;
  await db.update(tracks).set({ planSeenAt: new Date() }).where(and(eq(tracks.id, trackId), isNull(tracks.planSeenAt)));
  return true;
}

/** A parent opens the part's exam without its lessons. */
export async function unlockLearnExam(actor: Actor, trackId: string): Promise<boolean> {
  const own = await authorizeTrack(actor, "unlockMissingPiece", trackId);
  if (!own || own.track.learnState !== "learning") return false;
  const focus = own.track.learnFocus;
  await db.update(tracks).set(focus ? { learnFocus: { ...focus, unlocked: true } } : { learnUnlockedPart: own.track.learnPart }).where(and(eq(tracks.id, trackId), eq(tracks.learnState, "learning")));
  return true;
}

// ── Where a track stands ───────────────────────────────────────────────────

export type LearnInfo = LearnGoal & {
  state: "learning" | "basics_done";
  /** A round on the weakest topics, not the whole chapter. */
  weak: boolean;
  /** In one sitting: a Fast + Learner Track (owner, 2027-01-02). */
  quick: boolean;
  part: number;
  parts: number;
  /** The part's topics, each learned or not. */
  topics: { name: string; done: boolean }[];
  /**
   * "writing": the lessons are being written. "lessons": there to read; the exam waits. "exam": the exam can be taken (or is
   * being written). "basics_done": waits for the chapter to be taught in class.
   */
  step: "writing" | "lessons" | "exam" | "basics_done";
  /** The learner has begun this part's lessons. */
  started: boolean;
  /** Every part has been taught and had its exam: these are bridge exams until the goal. */
  practising: boolean;
  /** Recall questions still to get right once the part's lessons are read (owner, 2027-01-02). */
  recallLeft: number;
  /** Today already has its good exam: the next one counts from tomorrow. */
  goodToday: boolean;
};

/** Per track with Learn first on: where it stands. Tracks without it (or already taught in class) are left out. */
export async function learnInfoFor(trackIds: string[], tx: Pick<typeof db, "select"> = db): Promise<Map<string, LearnInfo>> {
  if (!trackIds.length) return new Map();
  return infoOf(await tx.select().from(tracks).where(and(inArray(tracks.id, trackIds), inArray(tracks.learnState, ["learning", "basics_done"]))), tx);
}

async function infoOf(rows: Track[], tx: Pick<typeof db, "select">): Promise<Map<string, LearnInfo>> {
  const out = new Map<string, LearnInfo>();
  if (!rows.length) return out;
  const ids = rows.map((r) => r.id);
  const tps = await tx.select().from(topics).where(inArray(topics.trackId, ids)).orderBy(asc(topics.position));
  const lessons = await tx.select({ topicId: topicLessons.topicId, round: topicLessons.round, state: topicLessons.state, doneAt: topicLessons.doneAt, id: topicLessons.id, recall: topicLessons.recall, recallState: topicLessons.recallState }).from(topicLessons).where(inArray(topicLessons.trackId, ids));
  const lessonOf = new Map(lessons.map((l) => [`${l.topicId}:${l.round}`, l]));
  const exs = await tx.select({ id: exams.id, trackId: exams.trackId, status: exams.status, score: exams.score, submittedAt: exams.submittedAt, learnPart: exams.learnPart, learnRound: exams.learnRound, bridge: exams.learnBridge }).from(exams).where(and(inArray(exams.trackId, ids), isNull(exams.testPrepId)));
  const right = await rightTopics(ids, tx);
  const zones = new Map((await tx.select({ id: students.id, timeZone: students.timeZone }).from(students).where(inArray(students.id, rows.map((r) => r.studentId)))).map((s) => [s.id, s.timeZone]));
  const bridges = exs.filter((e) => e.bridge && e.status === "marked");
  const shorts = bridges.length
    ? await tx.select({ examId: marks.examId, verdict: marks.verdict }).from(marks).innerJoin(questions, eq(questions.id, marks.questionId)).where(and(inArray(marks.examId, bridges.map((e) => e.id)), eq(questions.type, "short")))
    : [];
  for (const t of rows) {
    const zone = zones.get(t.studentId)!;
    const round = roundOf(t);
    const part = partOf(t);
    const mine = runTopics(t, tps.filter((x) => x.trackId === t.id));
    const now = mine.filter((x) => x.part === part);
    const lesson = (id: string) => lessonOf.get(`${id}:${round}`);
    const unlocked = t.learnFocus ? !!t.learnFocus.unlocked : t.learnUnlockedPart >= t.learnPart;
    const learnExams = exs.filter((e) => e.trackId === t.id && e.learnPart !== null && e.learnRound === round);
    const open = exs.some((e) => e.trackId === t.id && e.status === "in_progress");
    const written = now.every((x) => lesson(x.id));
    const read = now.every((x) => lesson(x.id)?.doneAt);
    const toRecall = read ? recallLeft(now.map((x) => lesson(x.id)!)) : 0;
    const learned = read && !toRecall;
    const good = goodDays(
      bridges
        .filter((e) => e.trackId === t.id && e.learnRound === round)
        .map((e) => {
          const typed = shorts.filter((s) => s.examId === e.id);
          return { day: todayIn(zone, e.submittedAt ?? new Date()), score: e.score ?? 0, shorts: typed.length, shortsRight: typed.filter((s) => s.verdict === "correct").length };
        }),
    );
    out.set(t.id, {
      state: t.learnState as "learning" | "basics_done",
      weak: !!t.learnFocus,
      quick: t.trackType === "fast_learner",
      part,
      parts: Math.max(part, ...mine.map((x) => x.part)),
      topics: now.map((x) => ({ name: x.name, done: !!lesson(x.id)?.doneAt })),
      step: t.learnState === "basics_done" ? "basics_done" : open || learned || (written && unlocked) ? "exam" : written ? "lessons" : "writing",
      started: now.some((x) => lesson(x.id)?.state.answers.some((a) => a.length > 0) || statesOf(lesson(x.id) ?? { recall: null, recallState: null }).some((s) => s.sort)),
      practising: mine.every((x) => x.part <= part) && learnExams.some((e) => e.status === "marked" && e.learnPart === part),
      recallLeft: toRecall,
      goodToday: good.includes(todayIn(zone)),
      goodExams: good.length,
      topicsRight: mine.filter((x) => right.has(`${x.id}:${round}`)).length,
      topicsTotal: mine.length,
    });
  }
  return out;
}

/** Topics answered right at least once in a Learn first exam, as "topicId:round". */
async function rightTopics(trackIds: string[], tx: Pick<typeof db, "select">): Promise<Set<string>> {
  const rows = await tx
    .select({ id: topicResults.topicId, round: exams.learnRound })
    .from(topicResults)
    .innerJoin(exams, eq(exams.id, topicResults.examId))
    .where(and(inArray(exams.trackId, trackIds), isNotNull(exams.learnPart), eq(topicResults.correct, true)))
    .groupBy(topicResults.topicId, exams.learnRound);
  return new Set(rows.map((r) => `${r.id}:${r.round}`));
}

/** The track whose lessons a ready exam waits for, or null. An exam already started is never held. */
export async function learnGate(studentId: string, examId: string): Promise<string | null> {
  const [e] = await db.select({ trackId: exams.trackId, status: exams.status, learnPart: exams.learnPart }).from(exams).where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!e || e.status !== "ready" || e.learnPart === null) return null;
  return (await learnInfoFor([e.trackId])).get(e.trackId)?.step === "lessons" ? e.trackId : null;
}

// ── Exams of a track that is learning ──────────────────────────────────────

/** What the exam writer needs for the part's exam: null while its lessons aren't written yet. */
export async function learnExamContext(track: Track): Promise<{ topicIds: string[]; fresh: string[]; earlier: Omit<TaughtTopic, "key">[]; earlierIds: string[]; taught: string; /** An exam between the easier ones and normal ones (owner, 2027-01-02). */ bridge: boolean; /** Questions on the paper. */ total: number } | null> {
  const round = roundOf(track);
  const part = partOf(track);
  const tps = runTopics(track, await db.select().from(topics).where(eq(topics.trackId, track.id)).orderBy(asc(topics.position)));
  const lessons = new Map((await db.select().from(topicLessons).where(and(eq(topicLessons.trackId, track.id), eq(topicLessons.round, round)))).map((l) => [l.topicId, l.lesson]));
  const taught = tps.filter((t) => t.part <= part);
  if (!taught.length || taught.some((t) => t.part === part && !lessons.has(t.id))) return null;
  // The part has had its exam already (the last part): extra practice over everything taught.
  const [had] = await db.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.learnPart, part), eq(exams.learnRound, round), eq(exams.status, "marked"))).limit(1);
  const fresh = had ? [] : taught.filter((t) => t.part === part);
  const earlier = taught.filter((t) => !fresh.includes(t));
  const right = await rightTopics([track.id], db);
  const answered = new Map(
    (
      await db
        .select({ id: topicResults.topicId, n: sql<number>`count(*)::int` })
        .from(topicResults)
        .innerJoin(exams, eq(exams.id, topicResults.examId))
        .where(and(eq(exams.trackId, track.id), isNotNull(exams.learnPart), eq(exams.learnRound, round)))
        .groupBy(topicResults.topicId)
    ).map((r) => [r.id, r.n]),
  );
  return {
    // A learner in a round on weak topics has met the chapter before, so it has no easier exam first.
    bridge: !!had || round > 0,
    total: track.trackType === "fast_learner" ? rules.learnFirst.quick.questions : rules.learnFirst.questions,
    topicIds: taught.map((t) => t.id),
    fresh: fresh.map((t) => t.id),
    earlierIds: earlier.map((t) => t.id),
    earlier: earlier.map((t) => ({ right: right.has(`${t.id}:${round}`), answered: answered.get(t.id) ?? 0 })),
    taught: taught
      .filter((t) => lessons.has(t.id))
      .map((t) => {
        const l = lessons.get(t.id)!;
        return `${t.name}: ${l.idea}\n${l.explain.join("\n")}\nRemember: ${l.remember.join("; ")}`;
      })
      .join("\n\n"),
  };
}

/**
 * The first normal exams after the lessons stay at the bridge level (owner, 2027-01-02): `gentleExams.chapter` after the
 * chapter's, and `weakRound` after a round on weak topics, mostly on those. Null for an ordinary exam. Counted from the
 * last Learn first exam; lessons that never led to one change nothing. A Fast + Learner Track has none (rules §9h): its
 * test is today or tomorrow.
 */
export async function gentleExamContext(track: Track): Promise<{ fresh: string[] } | null> {
  if (track.learnState !== "taught" || track.trackType === "fast_learner") return null;
  const done = await db.select({ part: exams.learnPart, round: exams.learnRound }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.status, "marked"), isNull(exams.testPrepId))).orderBy(desc(exams.number)).limit(rules.learnFirst.gentleExams.chapter + 1);
  const since = done.findIndex((e) => e.part !== null);
  if (since < 0) return null;
  const { round } = done[since]!;
  if (since >= (round ? rules.learnFirst.gentleExams.weakRound : rules.learnFirst.gentleExams.chapter)) return null;
  return { fresh: round ? (await db.select({ id: topicLessons.topicId }).from(topicLessons).where(and(eq(topicLessons.trackId, track.id), eq(topicLessons.round, round)))).map((r) => r.id) : [] };
}

/**
 * After an exam on a learning track is marked (inside the marking transaction, its results saved): the goal, or the next
 * part, or another exam. Returns whether to write the next one.
 */
export async function advanceLearning(tx: Tx, track: Track, exam: { learnPart: number | null }): Promise<void> {
  const info = (await learnInfoFor([track.id], tx)).get(track.id);
  if (!info || info.state !== "learning") return;
  const active = track.status === "active";
  // In one sitting: once the last part has had its exam, Fast Track exams start by themselves (owner, 2027-01-02).
  if (info.quick && info.practising) return onToExams(track, "fast_learner", tx);
  if (!info.quick && basicsDone(info)) {
    // A round on weak topics ends by itself: Fast Track exams again. Nothing was stopped by hand, so there is nothing to go on with.
    if (info.weak) {
      const [student] = await tx.select({ id: students.id, parentId: students.parentId }).from(students).where(eq(students.id, track.studentId));
      await recordType(student!, track, "fast", null, tx);
      return onToExams(track, "fast", tx);
    }
    await tx.update(tracks).set({ learnState: "basics_done", nextExam: "none", nextExamHold: null }).where(eq(tracks.id, track.id));
    return;
  }
  const next = !info.weak && exam.learnPart === track.learnPart && track.learnPart < info.parts;
  await tx
    .update(tracks)
    .set({ ...(next ? { learnPart: track.learnPart + 1 } : {}), nextExam: active ? "writing" : "none", nextExamHold: null })
    .where(eq(tracks.id, track.id));
  if (active) await enqueue("write_exam", { trackId: track.id }, { tx });
}

// ── Writing the lessons ────────────────────────────────────────────────────

/** Asks for the part's lessons, once: a job already writing them asks for the exam itself, or is waited for. */
export async function askForLessons(track: Track) {
  const [trackId, part, round] = [track.id, partOf(track), roundOf(track)];
  const pending = await db
    .select({ payload: jobs.payload })
    .from(jobs)
    .where(and(eq(jobs.type, "write_lessons"), inArray(jobs.status, ["queued", "running"]), sql`${jobs.payload}->>'trackId' = ${trackId}`, sql`${jobs.payload}->>'part' = ${String(part)}`, sql`coalesce(${jobs.payload}->>'round', '0') = ${String(round)}`));
  if (!pending.length) await enqueue("write_lessons", { trackId, part, ...(round ? { round } : {}) });
  // Being written ahead: nothing would ask for the exam afterwards, so look again shortly.
  else if (pending.every((p) => (p.payload as { ahead?: boolean }).ahead)) await enqueue("write_exam", { trackId }, { runAt: new Date(Date.now() + 10_000) });
}

/**
 * Job "write_lessons": payload { trackId, part, round?, ahead? }. Writes the part's missing lessons in one call, asks for its exam,
 * then draws the pictures. `ahead`: the next part, written while the learner takes this part's exam; nothing waits on it,
 * so it is dropped when the AI can't be used now or fails.
 */
export async function writeLessonsJob(payload: unknown, ctx: JobContext) {
  const { trackId, part, ahead, round = 0 } = payload as { trackId: string; part: number; ahead?: boolean; round?: number };
  try {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!track || track.learnState !== "learning" || track.status === "archived" || track.status === "draft") return;
    // For lessons no longer wanted (stopped, or another round since): the run that is on asks for its own.
    if (round !== roundOf(track)) return;
    const learner = await loadLearner(track.studentId);
    if (!learner) return;
    const { student, holder } = learner;
    const tps = runTopics(track, await db.select().from(topics).where(eq(topics.trackId, trackId)).orderBy(asc(topics.position)));
    const have = new Set((await db.select({ id: topicLessons.topicId }).from(topicLessons).where(and(eq(topicLessons.trackId, trackId), eq(topicLessons.round, round)))).map((r) => r.id));
    const todo = tps.filter((t) => t.part === part && !have.has(t.id));
    if (todo.length) {
      const consent = (await learnerConsent(student)).practiseAllowed;
      const blocked = consent ? await examWriteBlocked(holder) : { reason: "consent" as const, retryAt: new Date(Date.now() + 6 * 60 * 60_000) };
      if (blocked) {
        if (ahead) return;
        await db.update(tracks).set({ nextExamHold: blocked.reason }).where(eq(tracks.id, trackId));
        await enqueue("write_lessons", payload, { runAt: blocked.retryAt });
        console.info(`[owlrnd learn] lessons for track ${trackId} postponed (${blocked.reason}) until ${blocked.retryAt.toISOString()}`);
        return;
      }
      const level = student.type === "self_managed" ? `a learner preparing on their own for the exam in "${track.name ?? ""}"` : formatClass(student.className);
      const audience = student.type === "self_managed" ? ("learner" as const) : ("parent" as const);
      const keyed = todo.map((t, i) => ({ key: `L${i + 1}`, id: t.id, name: t.name, description: t.description }));
      const style = subjectStyleOf(track);
      const material = await trackMaterial(trackId);
      const practised = round ? await practisedTopics(track, keyed) : undefined;
      const written = await withAiContext({ purpose: "write_lessons", holder: holderRef(holder), studentId: student.id }, () =>
        ai().writeLessons({
          audience,
          trackName: track.name ?? "",
          level,
          topics: keyed.map(({ key, name, description }) => ({ key, name, description })),
          earlier: practised ? practised.strong : tps.filter((t) => t.part < part).map((t) => t.name),
          later: tps.filter((t) => t.part > part).map((t) => t.name),
          practised: practised?.topics,
          material,
          subjectStyle: style,
        }),
      );
      const recall = await recallFor(track, level, holder, written.map((w) => ({ key: w.topicKey, topic: keyed.find((k) => k.key === w.topicKey)!.name, lesson: w.lesson })));
      await db
        .insert(topicLessons)
        .values(
          written.map((w) => ({
            trackId,
            topicId: keyed.find((k) => k.key === w.topicKey)!.id,
            round,
            lesson: w.lesson,
            state: initialLessonState(w.lesson),
            recall: recall.get(w.topicKey) ?? null,
            pictureDoneAt: w.picture && rules.visuals.enabled ? null : new Date(),
          })),
        )
        .onConflictDoNothing({ target: [topicLessons.topicId, topicLessons.round] });
      if (!ahead) await enqueue("write_exam", { trackId });

      // The pictures: a bonus. The lessons can be read meanwhile, and go on without them if drawing fails.
      const toDraw = rules.visuals.enabled ? written.filter((w) => w.picture) : [];
      if (toDraw.length) {
        const ids = toDraw.map((w) => keyed.find((k) => k.key === w.topicKey)!.id);
        let drawn = new Map<string, Scene | null>();
        try {
          drawn = await withAiContext({ purpose: "draw_visuals", holder: holderRef(holder), studentId: student.id }, () =>
            ai().drawVisuals({
              audience,
              trackName: track.name ?? "",
              level,
              subjectStyle: style,
              items: toDraw.map((w) => ({ key: w.topicKey, kind: "lesson", prompt: `${w.lesson.idea} Picture: ${w.picture}`, options: [], answer: w.lesson.idea, explanation: w.lesson.explain.join(" ") })),
            }),
          );
        } catch (err) {
          console.error(`[owlrnd learn] pictures for track ${trackId} part ${part} not drawn`, err);
        }
        for (const [i, w] of toDraw.entries()) await db.update(topicLessons).set({ scene: drawn.get(w.topicKey) ?? null, pictureDoneAt: new Date() }).where(and(eq(topicLessons.topicId, ids[i]!), eq(topicLessons.round, round)));
      }
      return;
    }
    if (!ahead) await enqueue("write_exam", { trackId });
  } catch (err) {
    if (ahead) {
      console.error(`[owlrnd learn] lessons ahead for track ${trackId} part ${part} not written; they are written when needed`, err);
      return;
    }
    if (ctx.isLastAttempt) await writingFailed(trackId, true);
    throw err;
  }
}

/** What a round's lessons are written from: each topic's recent wrong answers and earlier lesson, and the topics already strong. */
async function practisedTopics(track: Track, keyed: { key: string; id: string }[]): Promise<{ topics: PractisedTopic[]; strong: string[] }> {
  const strong = ((await topicStrengths(track.studentId, [track.id])).get(track.id) ?? []).filter((t) => t.strength === "strong").map((t) => t.name);
  const out: PractisedTopic[] = [];
  for (const k of keyed) {
    const rows = await db
      .select({ q: questions, chosen: answers.chosenOption, text: answers.text })
      .from(marks)
      .innerJoin(exams, eq(exams.id, marks.examId))
      .innerJoin(questions, eq(questions.id, marks.questionId))
      .leftJoin(answers, and(eq(answers.examId, marks.examId), eq(answers.questionId, marks.questionId)))
      .where(and(eq(exams.studentId, track.studentId), eq(questions.trackId, track.id), eq(questions.topicId, k.id), sql`${marks.verdict} <> 'correct'`))
      .orderBy(desc(exams.submittedAt))
      .limit(rules.learnFirst.weak.mistakesPerTopic);
    const [before] = await db.select({ lesson: topicLessons.lesson }).from(topicLessons).where(eq(topicLessons.topicId, k.id)).orderBy(desc(topicLessons.createdAt)).limit(1);
    out.push({
      key: k.key,
      mistakes: rows.map(({ q, chosen, text }) => ({
        question: q.prompt,
        right: (q.type === "multiple_choice" ? q.options[q.correctOption ?? -1] : q.expectedAnswer) ?? "",
        given: (q.type === "multiple_choice" ? q.options[chosen ?? -1] : text?.trim() || (q.type === "long" ? "(on paper, not typed)" : null)) || null,
      })),
      before: before ? { idea: before.lesson.idea, example: before.lesson.example } : null,
    });
  }
  return { topics: out, strong };
}

// ── The learner's side ─────────────────────────────────────────────────────

export type LessonView = {
  id: string;
  topicName: string;
  lesson: Omit<TopicLesson, "checks" | "simpler">;
  /** Shown only after a missed check. */
  simpler: string | null;
  scene: Scene | null;
  /** The picture is still being drawn. */
  drawing: boolean;
  checks: LessonCheckView[];
  done: boolean;
  /** The quick sort before the lesson (owner, 2027-01-02): its question, and how it went; null without one. */
  sort: { question: string; result: "right" | "missed" | null } | null;
};
export type LearnView = {
  trackId: string;
  trackName: string;
  colorIndex: number;
  cover: Cover | null;
  /** A second-language track's language, for the page's `lang`; null otherwise. */
  language: { name: string; code: string } | null;
  part: number;
  parts: number;
  /** A round on weak topics, not a part of the chapter. */
  weak: boolean;
  /** In one sitting: a Fast + Learner Track. */
  quick: boolean;
  /** The lessons being taught now: their exam comes next. */
  live: boolean;
  /** Everything taught so far, to read again: the chapter's parts, then the rounds on weak topics. */
  shelf: { label: string; part: number; round: number; here: boolean }[];
  lessons: LessonView[];
  /** The exam waiting behind the current part's lessons, once written. */
  exam: { id: string; number: number } | null;
  /** It is still being written. */
  examWriting: boolean;
  /** The recall round after the current part's lessons (owner, 2027-01-02); null when there is none. */
  recall: RecallView | null;
  /** Its questions are still being written. */
  recallWriting: boolean;
  /** What was missed on earlier days and comes back today. */
  due: RecallView;
  state: LearnState;
};

/** How long a picture is waited for before the lesson stops saying it is on its way. */
const DRAWING_MS = 5 * 60_000;

function lessonView(row: typeof topicLessons.$inferSelect, topicName: string): LessonView {
  const { checks, simpler, ...lesson } = row.lesson;
  const views = checks.map((c, i) => checkView(c, row.state.answers[i] ?? []));
  return {
    id: row.id,
    topicName,
    lesson,
    simpler: views.some((v) => v.missedFirst) ? simpler : null,
    scene: row.scene,
    drawing: !row.pictureDoneAt && Date.now() - row.createdAt.getTime() < DRAWING_MS,
    checks: views,
    done: !!row.doneAt,
    sort: row.recall?.length ? { question: row.recall[0]!.question, result: statesOf(row)[0]!.sort ?? null } : null,
  };
}

/** A part's lessons, if `actor` may practise on the track and they are written. Later parts stay closed. */
export async function getLearnView(actor: Actor, trackId: string, part?: number, round?: number): Promise<LearnView | null> {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own?.track.learnState || own.track.status === "archived") return null;
  const { track } = own;
  const nowRound = track.learnFocus ? track.learnRound : track.learnPart > 0 ? 0 : track.learnRound;
  const wantedRound = round && round >= 1 && round <= track.learnRound ? round : part && track.learnPart > 0 ? 0 : nowRound;
  const wanted = wantedRound ? 1 : part && part >= 1 && part <= track.learnPart ? part : track.learnPart;
  const all = await db.select().from(topics).where(and(eq(topics.trackId, trackId), isNotNull(topics.learnPart))).orderBy(asc(topics.position));
  const rounds = (await db.selectDistinct({ round: topicLessons.round }).from(topicLessons).where(and(eq(topicLessons.trackId, trackId), gt(topicLessons.round, 0))).orderBy(asc(topicLessons.round))).map((r) => r.round);
  const rows = await db
    .select({ l: topicLessons, name: topics.name })
    .from(topicLessons)
    .innerJoin(topics, eq(topics.id, topicLessons.topicId))
    .where(and(eq(topicLessons.trackId, trackId), eq(topicLessons.round, wantedRound), wantedRound ? undefined : eq(topics.learnPart, wanted)))
    .orderBy(asc(topics.position));
  if (!rows.length) return null;
  const live = track.learnState === "learning" && wantedRound === roundOf(track) && wanted === partOf(track);
  // Lessons from before the recall questions (or whose questions failed) get them when they are opened; not once they
  // have all been read, so an exam already open never closes again.
  if (live && rows.some((r) => !r.l.doneAt)) await askForRecall(trackId, rows.filter((r) => r.l.recall === null).map((r) => r.l.id));
  const [student] = await db.select({ timeZone: students.timeZone }).from(students).where(eq(students.id, track.studentId));
  const [open] = await db
    .select({ id: exams.id, number: exams.number })
    .from(exams)
    .where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress"])))
    .limit(1);
  return {
    trackId,
    trackName: track.name ?? "",
    colorIndex: track.colorIndex,
    cover: track.cover,
    language: languageOf(track.name),
    part: wanted,
    parts: wantedRound ? 1 : Math.max(track.learnPart, ...all.map((t) => t.learnPart!)),
    weak: wantedRound > 0,
    quick: track.trackType === "fast_learner",
    live,
    recall: live ? roundView(rows.map((r) => ({ ...r.l, topicName: r.name }))) : null,
    recallWriting: live && rows.some((r) => r.l.recall === null) && (await recallBeingWritten(trackId)),
    due: await dueViewOf(track, student!.timeZone),
    shelf: [
      ...Array.from({ length: track.learnPart }, (_, i) => ({ label: `Part ${i + 1}`, part: i + 1, round: 0, here: !wantedRound && wanted === i + 1 })),
      ...rounds.map((r, i) => ({ label: `Weak topics ${i + 1}`, part: 1, round: r, here: r === wantedRound })),
    ],
    lessons: rows.map((r) => lessonView(r.l, r.name)),
    exam: track.status === "active" ? (open ?? null) : null,
    examWriting: track.status === "active" && !open && track.nextExam === "writing" && !track.nextExamHold,
    state: track.learnState!,
  };
}

/** Answers a check on the server. When the part's last lesson is done, the next part's lessons are written ahead. */
export async function answerLessonCheck(actor: Actor, lessonId: string, slot: number, choice: number): Promise<LessonView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return null;
  const [found] = await db.select({ trackId: topicLessons.trackId }).from(topicLessons).where(eq(topicLessons.id, lessonId));
  if (!found) return null;
  const own = await authorizeTrack(actor, "practise", found.trackId);
  if (!own) return null;
  return db.transaction(async (tx) => {
    // One answer at a time per track, so two tabs can't both finish the part.
    const [track] = await tx.select().from(tracks).where(eq(tracks.id, found.trackId)).for("update");
    const [row] = await tx.select().from(topicLessons).where(eq(topicLessons.id, lessonId));
    const [topic] = await tx.select().from(topics).where(eq(topics.id, row!.topicId));
    if (!row!.round && (topic!.learnPart ?? 0) > track!.learnPart) return null; // a part not opened yet
    const state = answerLesson(row!.lesson, row!.state, slot, choice);
    if (!state) return lessonView(row!, topic!.name);
    const doneNow = !row!.doneAt && lessonOver(row!.lesson, state);
    const [saved] = await tx
      .update(topicLessons)
      .set({ state, ...(doneNow ? { doneAt: new Date() } : {}) })
      .where(eq(topicLessons.id, lessonId))
      .returning();
    if (doneNow && track!.learnState === "learning" && !track!.learnFocus && !row!.round && topic!.learnPart === track!.learnPart) {
      const info = (await learnInfoFor([track!.id], tx)).get(track!.id)!;
      if (info.topics.every((t) => t.done) && info.part < info.parts) await enqueue("write_lessons", { trackId: track!.id, part: info.part + 1, ahead: true }, { tx, maxAttempts: 1 });
    }
    return lessonView(saved!, topic!.name);
  });
}
