import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { formatClass } from "@/domain/identity";
import type { Actor } from "@/domain/permissions";
import { answerDue, answerInRound, dueNow, factsLeft, newFactState, type DueMode, nextInRound, type FactState, type RecallFact } from "@/domain/recall";
import { exactLanguageMatch, exactMatch } from "@/domain/scoring";
import { subjectStyleOf, type SubjectStyle } from "@/domain/subjectStyle";
import { todayIn } from "@/domain/tracks";
import { ai } from "./ai";
import type { TopicLesson } from "@/domain/learnFirst";
import { examWriteBlocked, withAiContext } from "./ai/usage";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { jobs, students, topicLessons, topics, tracks } from "./db/schema";
import { enqueue } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { authorizeTrack, loadLearner, type Track } from "./learners";

/**
 * Recall in Learn first (owner, 2027-01-02; rules in domain/recall.ts): the questions of each lesson, and the learner's
 * answers to them, before the lessons (the sort), after them (the round) and on later days (what was missed).
 */

type Row = Pick<typeof topicLessons.$inferSelect, "id" | "topicId" | "recall" | "recallState" | "doneAt">;
type Named = Row & { topicName: string };
type Ref = { row: Named; index: number; fact: RecallFact };

/** One state per question, whatever is stored. */
export const statesOf = (r: Pick<Row, "recall" | "recallState">): FactState[] => (r.recall ?? []).map((_, i) => r.recallState?.[i] ?? newFactState());
const refs = (rows: Named[]): Ref[] => rows.flatMap((row) => (row.recall ?? []).map((fact, index) => ({ row, index, fact })));
const flat = (rows: Row[]): FactState[] => rows.flatMap(statesOf);

/** Questions of a part's lessons still to get right; 0 when there are none (not written, or older lessons). */
export const recallLeft = (rows: Row[]): number => factsLeft(flat(rows));

/** A question as the learner sees it: never with its answer. */
export type RecallQuestion = { lessonId: string; index: number; topicName: string; question: string; /** Asked before and missed. */ back: boolean };
export type RecallView = { left: number; total: number; next: RecallQuestion | null };

const ask = (r: Ref, back: boolean): RecallQuestion => ({ lessonId: r.row.id, index: r.index, topicName: r.row.topicName, question: r.fact.question, back });

/** The round after a part's lessons; null when its questions aren't written. */
export function roundView(rows: Named[]): RecallView | null {
  const all = refs(rows);
  if (!all.length) return null;
  const states = flat(rows);
  const i = nextInRound(states);
  return { left: factsLeft(states), total: all.length, next: i === null ? null : ask(all[i]!, states[i]!.misses > 0) };
}

/** What was missed on earlier days and comes back today. */
export function dueView(rows: Named[], today: string, mode: DueMode = {}): RecallView {
  const all = refs(rows);
  const due = dueNow(flat(rows), today, mode);
  return { left: due.length, total: due.length, next: due.length ? ask(all[due[0]!]!, true) : null };
}

const lessonRows = (trackId: string, tx: Pick<typeof db, "select"> = db): Promise<(Named & { round: number; part: number | null })[]> =>
  tx
    .select({ id: topicLessons.id, topicId: topicLessons.topicId, recall: topicLessons.recall, recallState: topicLessons.recallState, doneAt: topicLessons.doneAt, topicName: topics.name, round: topicLessons.round, part: topics.learnPart })
    .from(topicLessons)
    .innerJoin(topics, eq(topics.id, topicLessons.topicId))
    .where(eq(topicLessons.trackId, trackId))
    .orderBy(asc(topicLessons.round), asc(topics.position));

/**
 * What comes back on a track, and how much of it. On a Fast + Learner Track (owner, 2027-01-02) a miss comes back at the
 * start of the next part, so those of the part being taught are left out; on the day of the test, and once the track is
 * finished, everything missed so far is offered.
 */
type DueTrack = Pick<Track, "trackType" | "status" | "testDate" | "learnState" | "learnFocus" | "learnPart" | "learnRound">;
const dueMode = (t: DueTrack, today: string): DueMode => (t.trackType === "fast_learner" ? { quick: true, everything: t.testDate === today || t.status === "goal_reached" } : {});
function comesBack<T extends { round: number; part: number | null }>(t: DueTrack, rows: T[]): T[] {
  if (t.trackType !== "fast_learner" || t.learnState !== "learning") return rows;
  return rows.filter((r) => (t.learnFocus ? r.round !== t.learnRound : r.round > 0 || r.part !== t.learnPart));
}

/** Per track: how many facts come back today. Tracks with none are left out. */
export async function dueRecallFor(trackIds: string[]): Promise<Map<string, number>> {
  if (!trackIds.length) return new Map();
  const rows = await db
    .select({ trackId: topicLessons.trackId, recall: topicLessons.recall, recallState: topicLessons.recallState, timeZone: students.timeZone, round: topicLessons.round, part: topics.learnPart, track: tracks })
    .from(topicLessons)
    .innerJoin(topics, eq(topics.id, topicLessons.topicId))
    .innerJoin(tracks, eq(tracks.id, topicLessons.trackId))
    .innerJoin(students, eq(students.id, tracks.studentId))
    .where(and(inArray(topicLessons.trackId, trackIds), isNotNull(topicLessons.recallState)));
  const out = new Map<string, number>();
  for (const id of new Set(rows.map((r) => r.trackId))) {
    const mine = rows.filter((r) => r.trackId === id);
    const { track, timeZone } = mine[0]!;
    const today = todayIn(timeZone);
    const n = dueNow(comesBack(track, mine).flatMap(statesOf), today, dueMode(track, today)).length;
    if (n) out.set(id, n);
  }
  return out;
}

export async function dueViewOf(track: Track, timeZone: string): Promise<RecallView> {
  const today = todayIn(timeZone);
  return dueView(comesBack(track, await lessonRows(track.id)), today, dueMode(track, today));
}

// ── Answering ──────────────────────────────────────────────────────────────

/** "sort": before the lesson. "round": after a part's lessons. "due": missed on an earlier day. */
export type RecallMode = "sort" | "round" | "due";
export type RecallReply =
  | { ok: true; correct: boolean; answer: string; reason: string | null; /** What comes after it (not for the sort). */ view: RecallView | null }
  /** It wasn't the question being asked (two tabs, a second tap): what is asked now. */
  | { ok: false; stale: true; view: RecallView | null }
  | { ok: false; stale: false };

/** Marked like an exam's short answer: the very same words by rule, anything else by the AI. Blank is a miss. */
async function markFact(track: Track, fact: RecallFact, given: string, style: SubjectStyle): Promise<{ correct: boolean; reason: string | null }> {
  if (!given) return { correct: false, reason: null };
  if ((style === "language" ? exactLanguageMatch : exactMatch)(fact.answer, given)) return { correct: true, reason: null };
  const learner = await loadLearner(track.studentId);
  const [m] = await withAiContext({ purpose: "mark_answers", holder: learner ? holderRef(learner.holder) : null, studentId: track.studentId }, () =>
    ai().markAnswers([{ key: "A1", question: fact.question, expected: fact.answer, given, style, parts: [] }]),
  );
  return { correct: m!.correct, reason: m!.correct ? null : m!.reason || null };
}

/** The question asked now in a mode, from the rows as they stand; null when `lessonId`/`index` isn't it. */
function askedNow(track: Track, mode: RecallMode, rows: Awaited<ReturnType<typeof lessonRows>>, lessonId: string, index: number, today: string) {
  const row = rows.find((r) => r.id === lessonId);
  if (!row) return { row: null, group: [], view: null, current: false };
  const group = mode === "due" ? comesBack(track, rows) : rows.filter((r) => r.round === row.round && (row.round > 0 || r.part === row.part));
  if (mode === "sort") return { row, group, view: null, current: index === 0 && !!row.recall?.length && !row.doneAt && !statesOf(row)[0]!.sort };
  const view = mode === "due" ? dueView(group, today, dueMode(track, today)) : group.every((r) => r.doneAt) ? roundView(group) : null;
  return { row, group, view, current: view?.next?.lessonId === lessonId && view.next.index === index };
}

export async function answerRecall(actor: Actor, trackId: string, mode: RecallMode, lessonId: string, index: number, typed: string): Promise<RecallReply> {
  if (!/^[0-9a-f-]{36}$/i.test(trackId) || !["sort", "round", "due"].includes(mode)) return { ok: false, stale: false };
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own) return { ok: false, stale: false };
  const { track } = own;
  const [s] = await db.select({ timeZone: students.timeZone }).from(students).where(eq(students.id, track.studentId));
  const today = todayIn(s!.timeZone);
  const before = askedNow(track, mode, await lessonRows(trackId), lessonId, index, today);
  if (!before.row) return { ok: false, stale: false };
  if (!before.current) return { ok: false, stale: true, view: before.view };
  const fact = before.row.recall![index]!;
  let marked: { correct: boolean; reason: string | null };
  try {
    marked = await markFact(track, fact, String(typed ?? "").trim().slice(0, rules.learnFirst.recall.maxTyped), subjectStyleOf(track));
  } catch (err) {
    console.error(`[owlrnd learn] recall answer on track ${trackId} not marked`, err);
    return { ok: false, stale: false };
  }
  return db.transaction(async (tx) => {
    // One answer at a time per track, so two tabs can't both answer the same question.
    await tx.select({ id: tracks.id }).from(tracks).where(eq(tracks.id, trackId)).for("update");
    const now = askedNow(track, mode, await lessonRows(trackId, tx), lessonId, index, today);
    if (!now.row || !now.current) return { ok: false as const, stale: true as const, view: now.view };
    const states = flat(now.group);
    const at = refs(now.group).findIndex((r) => r.row.id === lessonId && r.index === index);
    const next =
      mode === "round"
        ? answerInRound(states, at, marked.correct, today, track.trackType === "fast_learner")
        : states.map((x, i) => (i !== at ? x : mode === "due" ? answerDue(x, marked.correct, today) : { ...x, sort: marked.correct ? ("right" as const) : ("missed" as const) }));
    const offset = refs(now.group).findIndex((r) => r.row.id === lessonId);
    const mine = next.slice(offset, offset + now.row.recall!.length);
    await tx.update(topicLessons).set({ recallState: mine }).where(eq(topicLessons.id, lessonId));
    const after = now.group.map((r) => (r.id === lessonId ? { ...r, recallState: mine } : r));
    return { ok: true as const, ...marked, answer: fact.answer, view: mode === "due" ? dueView(after, today, dueMode(track, today)) : mode === "round" ? roundView(after) : null };
  });
}

// ── Writing the questions ──────────────────────────────────────────────────

/** Writes the questions for lessons just written, as { lesson key: questions }; empty when the AI fails (they are asked for again when the lessons are opened). */
export async function recallFor(track: Track, level: string, holder: Parameters<typeof holderRef>[0], lessons: { key: string; topic: string; lesson: TopicLesson }[]): Promise<Map<string, RecallFact[]>> {
  try {
    const written = await withAiContext({ purpose: "write_lessons", holder: holderRef(holder), studentId: track.studentId }, () => ai().writeRecall({ trackName: track.name ?? "", level, subjectStyle: subjectStyleOf(track), lessons }));
    return new Map(written.map((w) => [w.topicKey, w.facts]));
  } catch (err) {
    console.error(`[owlrnd learn] recall questions for track ${track.id} not written`, err);
    return new Map();
  }
}

/** A job is writing the questions of the track's lessons. */
export async function recallBeingWritten(trackId: string): Promise<boolean> {
  const [j] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.type, "write_recall"), inArray(jobs.status, ["queued", "running"]), sql`${jobs.payload}->>'trackId' = ${trackId}`)).limit(1);
  return !!j;
}

/** Lessons without questions (written before 2027-01-02, or the AI failed): asks for them, once. */
export async function askForRecall(trackId: string, lessonIds: string[]): Promise<void> {
  if (!lessonIds.length || (await recallBeingWritten(trackId))) return;
  await enqueue("write_recall", { trackId, lessonIds }, { maxAttempts: 2 });
}

/** Job "write_recall": payload { trackId, lessonIds }. The learner never waits for it for good: after the last try the lessons go without. */
export async function writeRecallJob(payload: unknown, ctx: JobContext) {
  const { trackId, lessonIds } = payload as { trackId: string; lessonIds: string[] };
  const missing = and(inArray(topicLessons.id, lessonIds), sql`${topicLessons.recall} is null`);
  const rows = await db.select({ l: topicLessons, topic: topics.name }).from(topicLessons).innerJoin(topics, eq(topics.id, topicLessons.topicId)).where(missing).orderBy(asc(topics.position));
  const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
  const learner = track ? await loadLearner(track.studentId) : null;
  if (!rows.length || !track || !learner) return;
  const { student, holder } = learner;
  const without = () => db.update(topicLessons).set({ recall: [] }).where(missing);
  if (!(await learnerConsent(student)).practiseAllowed || (await examWriteBlocked(holder))) return void (await without());
  const level = student.type === "self_managed" ? "a learner preparing on their own" : formatClass(student.className);
  const facts = await recallFor(track, level, holder, rows.map((r, i) => ({ key: `L${i + 1}`, topic: r.topic, lesson: r.l.lesson })));
  if (!facts.size) {
    if (ctx.isLastAttempt) return void (await without());
    throw new Error(`write_recall: no questions for track ${trackId}`);
  }
  for (const [i, r] of rows.entries()) await db.update(topicLessons).set({ recall: facts.get(`L${i + 1}`) ?? [] }).where(and(eq(topicLessons.id, r.l.id), sql`${topicLessons.recall} is null`));
}
