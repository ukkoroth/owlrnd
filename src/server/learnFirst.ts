import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { formatClass } from "@/domain/identity";
import {
  answerLesson,
  assignParts,
  basicsDone,
  canLearnFirst,
  checkView,
  initialLessonState,
  learningNow,
  lessonOver,
  type LearnGoal,
  type LearnState,
  type LessonCheckView,
  type TaughtTopic,
  type TopicLesson,
} from "@/domain/learnFirst";
import type { Actor } from "@/domain/permissions";
import { languageOf, subjectStyleOf } from "@/domain/subjectStyle";
import type { Scene } from "@/domain/visualScene";
import { ai } from "./ai";
import { examWriteBlocked, withAiContext } from "./ai/usage";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { exams, jobs, topicLessons, topicResults, topics, tracks } from "./db/schema";
import { trackMaterial } from "./examWriter";
import { enqueue } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { authorizeTrack, loadLearner, type Track } from "./learners";

/**
 * Learn first (owner, 2026-12-30; rules in domain/learnFirst.ts, docs/plan-learn-first.md). While a track is "learning",
 * write_exam (examWriter.ts) writes the part's lessons first (the write_lessons job here), then the part's easier exam,
 * which waits until the lessons are done. The next part opens when that exam is marked.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = typeof db | Tx;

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

/** Switches a track to Learn first. A waiting exam not started yet is dropped (its questions stay for later). */
export async function beginLearning(trackId: string, tx: Tx) {
  await assignLearnParts(trackId, tx);
  await tx.delete(exams).where(waitingExam(trackId));
  await tx.update(tracks).set({ learnState: "learning", learnPart: 1, learnUnlockedPart: 0, nextExam: "writing", nextExamHold: null }).where(eq(tracks.id, trackId));
  await enqueue("write_exam", { trackId }, { tx });
}

/**
 * Back to Learn first after "Taught in class now" (owner, 2026-12-31: that may have been a slip or a try-out). It goes on
 * where it stopped: the part, the lessons done and the exams so far all count. Topics added meanwhile become further parts.
 */
async function resumeLearning(track: Track, tx: Tx) {
  await assignLearnParts(track.id, tx);
  await tx.delete(exams).where(waitingExam(track.id));
  await tx.update(tracks).set({ learnState: "learning" }).where(eq(tracks.id, track.id));
  const info = (await learnInfoFor([track.id], tx)).get(track.id)!;
  // The basics were done already: it waits for class again, with no new exam.
  if (basicsDone(info)) {
    await tx.update(tracks).set({ learnState: "basics_done", nextExam: "none", nextExamHold: null }).where(eq(tracks.id, track.id));
    return;
  }
  // The current part has had its exam (it was the last one, or was marked meanwhile): the next part, when there is one.
  const [had] = await tx.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.learnPart, track.learnPart), eq(exams.status, "marked"))).limit(1);
  await tx.update(tracks).set({ ...(had && track.learnPart < info.parts ? { learnPart: track.learnPart + 1 } : {}), nextExam: "writing", nextExamHold: null }).where(eq(tracks.id, track.id));
  await enqueue("write_exam", { trackId: track.id }, { tx });
}

/** "Teach me this first": on a running track that isn't learning now, as often as wanted. The learner may ask too. */
export async function startLearnFirst(actor: Actor, trackId: string): Promise<boolean> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own) return false;
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(tracks).where(eq(tracks.id, trackId)).for("update");
    if (!t || !canLearnFirst(t)) return false;
    if (t.learnState === "taught") await resumeLearning(t, tx);
    else await beginLearning(trackId, tx);
    return true;
  });
}

/** "Taught in class now": normal exams and the normal goal from here. An exam already started is finished first. */
export async function taughtInClass(actor: Actor, trackId: string): Promise<boolean> {
  const own = await authorizeTrack(actor, "learnFirst", trackId);
  if (!own) return false;
  return db.transaction(async (tx) => {
    const [t] = await tx.select().from(tracks).where(eq(tracks.id, trackId)).for("update");
    if (!t || !learningNow(t.learnState) || (t.status !== "active" && t.status !== "paused")) return false;
    await tx.delete(exams).where(waitingExam(trackId));
    const active = t.status === "active";
    // A paused track gets its exam when it is resumed.
    await tx.update(tracks).set({ learnState: "taught", nextExam: active ? "writing" : "none", nextExamHold: null }).where(eq(tracks.id, trackId));
    if (active) await enqueue("write_exam", { trackId }, { tx });
    return true;
  });
}

/** A parent opens the part's exam without its lessons. */
export async function unlockLearnExam(actor: Actor, trackId: string): Promise<boolean> {
  const own = await authorizeTrack(actor, "unlockMissingPiece", trackId);
  if (!own || own.track.learnState !== "learning") return false;
  await db.update(tracks).set({ learnUnlockedPart: own.track.learnPart }).where(and(eq(tracks.id, trackId), eq(tracks.learnState, "learning")));
  return true;
}

// ── Where a track stands ───────────────────────────────────────────────────

export type LearnInfo = LearnGoal & {
  state: "learning" | "basics_done";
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
  /** Every part has been taught and had its exam: these are extra exams until the goal. */
  practising: boolean;
};

/** Per track with Learn first on: where it stands. Tracks without it (or already taught in class) are left out. */
export async function learnInfoFor(trackIds: string[], tx: Pick<typeof db, "select"> = db): Promise<Map<string, LearnInfo>> {
  const out = new Map<string, LearnInfo>();
  if (!trackIds.length) return out;
  const rows = await tx.select().from(tracks).where(and(inArray(tracks.id, trackIds), inArray(tracks.learnState, ["learning", "basics_done"])));
  if (!rows.length) return out;
  const ids = rows.map((r) => r.id);
  const tps = await tx.select().from(topics).where(and(inArray(topics.trackId, ids), isNotNull(topics.learnPart))).orderBy(asc(topics.position));
  const lessons = await tx.select({ topicId: topicLessons.topicId, state: topicLessons.state, doneAt: topicLessons.doneAt }).from(topicLessons).where(inArray(topicLessons.trackId, ids));
  const lessonOf = new Map(lessons.map((l) => [l.topicId, l]));
  const exs = await tx.select({ trackId: exams.trackId, status: exams.status, score: exams.score, learnPart: exams.learnPart }).from(exams).where(and(inArray(exams.trackId, ids), isNull(exams.testPrepId)));
  const right = await rightTopics(ids, tx);
  for (const t of rows) {
    const mine = tps.filter((x) => x.trackId === t.id);
    const now = mine.filter((x) => x.learnPart === t.learnPart);
    const learnExams = exs.filter((e) => e.trackId === t.id && e.learnPart !== null);
    const open = exs.some((e) => e.trackId === t.id && e.status === "in_progress");
    const written = now.every((x) => lessonOf.has(x.id));
    const learned = now.every((x) => lessonOf.get(x.id)?.doneAt);
    out.set(t.id, {
      state: t.learnState as "learning" | "basics_done",
      part: t.learnPart,
      parts: Math.max(t.learnPart, ...mine.map((x) => x.learnPart!)),
      topics: now.map((x) => ({ name: x.name, done: !!lessonOf.get(x.id)?.doneAt })),
      step: t.learnState === "basics_done" ? "basics_done" : open || learned || (written && t.learnUnlockedPart >= t.learnPart) ? "exam" : written ? "lessons" : "writing",
      started: now.some((x) => lessonOf.get(x.id)?.state.answers.some((a) => a.length > 0)),
      practising: mine.every((x) => x.learnPart! <= t.learnPart) && learnExams.some((e) => e.status === "marked" && e.learnPart === t.learnPart),
      goodExams: learnExams.filter((e) => e.status === "marked" && (e.score ?? 0) >= rules.learnFirst.goal.threshold).length,
      topicsRight: mine.filter((x) => right.has(x.id)).length,
      topicsTotal: mine.length,
    });
  }
  return out;
}

/** Topics answered right at least once in a Learn first exam. */
async function rightTopics(trackIds: string[], tx: Pick<typeof db, "select">): Promise<Set<string>> {
  const rows = await tx
    .select({ id: topicResults.topicId })
    .from(topicResults)
    .innerJoin(exams, eq(exams.id, topicResults.examId))
    .where(and(inArray(exams.trackId, trackIds), isNotNull(exams.learnPart), eq(topicResults.correct, true)))
    .groupBy(topicResults.topicId);
  return new Set(rows.map((r) => r.id));
}

/** The track whose lessons a ready exam waits for, or null. An exam already started is never held. */
export async function learnGate(studentId: string, examId: string): Promise<string | null> {
  const [e] = await db.select({ trackId: exams.trackId, status: exams.status, learnPart: exams.learnPart }).from(exams).where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!e || e.status !== "ready" || e.learnPart === null) return null;
  return (await learnInfoFor([e.trackId])).get(e.trackId)?.step === "lessons" ? e.trackId : null;
}

// ── Exams of a track that is learning ──────────────────────────────────────

/** What the exam writer needs for the part's exam: null while its lessons aren't written yet. */
export async function learnExamContext(track: Track): Promise<{ topicIds: string[]; fresh: string[]; earlier: Omit<TaughtTopic, "key">[]; earlierIds: string[]; taught: string } | null> {
  const tps = await db.select().from(topics).where(and(eq(topics.trackId, track.id), isNotNull(topics.learnPart))).orderBy(asc(topics.position));
  const lessons = new Map((await db.select().from(topicLessons).where(eq(topicLessons.trackId, track.id))).map((l) => [l.topicId, l.lesson]));
  const taught = tps.filter((t) => t.learnPart! <= track.learnPart);
  if (!taught.length || taught.some((t) => t.learnPart === track.learnPart && !lessons.has(t.id))) return null;
  // The part has had its exam already (the last part): extra practice over everything taught.
  const [had] = await db.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, track.id), eq(exams.learnPart, track.learnPart), eq(exams.status, "marked"))).limit(1);
  const fresh = had ? [] : taught.filter((t) => t.learnPart === track.learnPart);
  const earlier = taught.filter((t) => !fresh.includes(t));
  const right = await rightTopics([track.id], db);
  const answered = new Map(
    (
      await db
        .select({ id: topicResults.topicId, n: sql<number>`count(*)::int` })
        .from(topicResults)
        .innerJoin(exams, eq(exams.id, topicResults.examId))
        .where(and(eq(exams.trackId, track.id), isNotNull(exams.learnPart)))
        .groupBy(topicResults.topicId)
    ).map((r) => [r.id, r.n]),
  );
  return {
    topicIds: taught.map((t) => t.id),
    fresh: fresh.map((t) => t.id),
    earlierIds: earlier.map((t) => t.id),
    earlier: earlier.map((t) => ({ right: right.has(t.id), answered: answered.get(t.id) ?? 0 })),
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
 * After an exam on a learning track is marked (inside the marking transaction, its results saved): the goal, or the next
 * part, or another exam. Returns whether to write the next one.
 */
export async function advanceLearning(tx: Tx, track: Track, exam: { learnPart: number | null }): Promise<void> {
  const info = (await learnInfoFor([track.id], tx)).get(track.id);
  if (!info || info.state !== "learning") return;
  const active = track.status === "active";
  if (basicsDone(info)) {
    await tx.update(tracks).set({ learnState: "basics_done", nextExam: "none", nextExamHold: null }).where(eq(tracks.id, track.id));
    return;
  }
  const next = exam.learnPart === track.learnPart && track.learnPart < info.parts;
  await tx
    .update(tracks)
    .set({ ...(next ? { learnPart: track.learnPart + 1 } : {}), nextExam: active ? "writing" : "none", nextExamHold: null })
    .where(eq(tracks.id, track.id));
  if (active) await enqueue("write_exam", { trackId: track.id }, { tx });
}

// ── Writing the lessons ────────────────────────────────────────────────────

/** Asks for the part's lessons, once: a job already writing them asks for the exam itself, or is waited for. */
export async function askForLessons(trackId: string, part: number) {
  const pending = await db
    .select({ payload: jobs.payload })
    .from(jobs)
    .where(and(eq(jobs.type, "write_lessons"), inArray(jobs.status, ["queued", "running"]), sql`${jobs.payload}->>'trackId' = ${trackId}`, sql`${jobs.payload}->>'part' = ${String(part)}`));
  if (!pending.length) await enqueue("write_lessons", { trackId, part });
  // Being written ahead: nothing would ask for the exam afterwards, so look again shortly.
  else if (pending.every((p) => (p.payload as { ahead?: boolean }).ahead)) await enqueue("write_exam", { trackId }, { runAt: new Date(Date.now() + 10_000) });
}

/**
 * Job "write_lessons": payload { trackId, part, ahead? }. Writes the part's missing lessons in one call, asks for its exam,
 * then draws the pictures. `ahead`: the next part, written while the learner takes this part's exam; nothing waits on it,
 * so it is dropped when the AI can't be used now or fails.
 */
export async function writeLessonsJob(payload: unknown, ctx: JobContext) {
  const { trackId, part, ahead } = payload as { trackId: string; part: number; ahead?: boolean };
  try {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!track || track.learnState !== "learning" || track.status === "archived" || track.status === "draft") return;
    const learner = await loadLearner(track.studentId);
    if (!learner) return;
    const { student, holder } = learner;
    const tps = await db.select().from(topics).where(and(eq(topics.trackId, trackId), isNotNull(topics.learnPart))).orderBy(asc(topics.position));
    const have = new Set((await db.select({ id: topicLessons.topicId }).from(topicLessons).where(eq(topicLessons.trackId, trackId))).map((r) => r.id));
    const todo = tps.filter((t) => t.learnPart === part && !have.has(t.id));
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
      const written = await withAiContext({ purpose: "write_lessons", holder: holderRef(holder), studentId: student.id }, () =>
        ai().writeLessons({
          audience,
          trackName: track.name ?? "",
          level,
          topics: keyed.map(({ key, name, description }) => ({ key, name, description })),
          earlier: tps.filter((t) => t.learnPart! < part).map((t) => t.name),
          later: tps.filter((t) => t.learnPart! > part).map((t) => t.name),
          material,
          subjectStyle: style,
        }),
      );
      await db
        .insert(topicLessons)
        .values(
          written.map((w) => ({
            trackId,
            topicId: keyed.find((k) => k.key === w.topicKey)!.id,
            lesson: w.lesson,
            state: initialLessonState(w.lesson),
            pictureDoneAt: w.picture && rules.visuals.enabled ? null : new Date(),
          })),
        )
        .onConflictDoNothing({ target: topicLessons.topicId });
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
        for (const [i, w] of toDraw.entries()) await db.update(topicLessons).set({ scene: drawn.get(w.topicKey) ?? null, pictureDoneAt: new Date() }).where(eq(topicLessons.topicId, ids[i]!));
      }
      return;
    }
    if (!ahead) await enqueue("write_exam", { trackId });
  } catch (err) {
    if (ahead) {
      console.error(`[owlrnd learn] lessons ahead for track ${trackId} part ${part} not written; they are written when needed`, err);
      return;
    }
    if (ctx.isLastAttempt) await db.update(tracks).set({ nextExam: "failed", nextExamHold: null }).where(eq(tracks.id, trackId));
    throw err;
  }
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
};
export type LearnView = {
  trackId: string;
  trackName: string;
  /** A second-language track's language, for the page's `lang`; null otherwise. */
  language: { name: string; code: string } | null;
  part: number;
  parts: number;
  /** The part being taught now; earlier ones can be read again. */
  current: number;
  lessons: LessonView[];
  /** The exam waiting behind the current part's lessons, once written. */
  exam: { id: string; number: number } | null;
  /** It is still being written. */
  examWriting: boolean;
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
  };
}

/** A part's lessons, if `actor` may practise on the track and they are written. Later parts stay closed. */
export async function getLearnView(actor: Actor, trackId: string, part?: number): Promise<LearnView | null> {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own?.track.learnState || own.track.status === "archived") return null;
  const { track } = own;
  const wanted = part && part >= 1 && part <= track.learnPart ? part : track.learnPart;
  const all = await db.select().from(topics).where(and(eq(topics.trackId, trackId), isNotNull(topics.learnPart))).orderBy(asc(topics.position));
  const rows = await db
    .select({ l: topicLessons, name: topics.name })
    .from(topicLessons)
    .innerJoin(topics, eq(topics.id, topicLessons.topicId))
    .where(and(eq(topicLessons.trackId, trackId), eq(topics.learnPart, wanted)))
    .orderBy(asc(topics.position));
  if (!rows.length) return null;
  const [open] = await db
    .select({ id: exams.id, number: exams.number })
    .from(exams)
    .where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress"])))
    .limit(1);
  return {
    trackId,
    trackName: track.name ?? "",
    language: languageOf(track.name),
    part: wanted,
    parts: Math.max(track.learnPart, ...all.map((t) => t.learnPart!)),
    current: track.learnPart,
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
    if ((topic!.learnPart ?? 0) > track!.learnPart) return null; // a part not opened yet
    const state = answerLesson(row!.lesson, row!.state, slot, choice);
    if (!state) return lessonView(row!, topic!.name);
    const doneNow = !row!.doneAt && lessonOver(row!.lesson, state);
    const [saved] = await tx
      .update(topicLessons)
      .set({ state, ...(doneNow ? { doneAt: new Date() } : {}) })
      .where(eq(topicLessons.id, lessonId))
      .returning();
    if (doneNow && track!.learnState === "learning" && topic!.learnPart === track!.learnPart) {
      const info = (await learnInfoFor([track!.id], tx)).get(track!.id)!;
      if (info.topics.every((t) => t.done) && info.part < info.parts) await enqueue("write_lessons", { trackId: track!.id, part: info.part + 1, ahead: true }, { tx, maxAttempts: 1 });
    }
    return lessonView(saved!, topic!.name);
  });
}
