import "server-only";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { holderRef } from "@/domain/accounts";
import type { Actor } from "@/domain/permissions";
import type { ExamHold } from "@/domain/examHold";
import type { PlanSlot, WrittenQuestion } from "@/domain/examPlan";
import { formatClass } from "@/domain/identity";
import { pickFromBank } from "@/domain/sampleBank";
import { todayIn } from "@/domain/tracks";
import {
  mockPlan,
  nextStep,
  offersTestPrep,
  practicePlan,
  rankTopics,
  readiness,
  testPrepPlan,
  topicProgress,
  type HistoryAnswer,
  type PrepAnswer,
  type PrepKind,
  type RoundState,
  type TestPrepReady,
  type TestPrepState,
  type TestSheet,
} from "@/domain/testPrep";
export type { TestPrepReady, TestPrepState } from "@/domain/testPrep";
import { rules } from "@/config/rules";
import { sampleTrack } from "@/content/samples";
import { ai } from "./ai";
import { examWriteBlocked, withAiContext } from "./ai/usage";
import { db } from "./db";
import { answers, examQuestions, exams, flashcards, marks, questions, testPreps, topicResults, topics, tracks } from "./db/schema";
import { trackMaterial } from "./examWriter";
import { enqueue } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { authorizeTrack, loadLearner, type AuthorizedLearner } from "./learners";
import { queueVisuals, unskipVisuals } from "./visuals";
import { shortMarking, subjectStyleOf } from "@/domain/subjectStyle";

/**
 * Test prep (owner, 2026-12-10; docs/plan-test-prep.md). On a track that reached its goal the learner presses Test
 * prep: round 1 is written from the track's whole history, then practice rounds until every weak topic is cleared,
 * then mock tests until one gets full marks; no limit on rounds. The "Before your test" sheet is written from the
 * misses. Nothing starts until the button is pressed, and none of it changes the goal.
 */

const AVOID_LAST_EXAMS = 3;

type Keyed = { key: string; id: string; name: string; description: string };

async function keyedTopics(trackId: string): Promise<Keyed[]> {
  const tps = await db.select().from(topics).where(eq(topics.trackId, trackId)).orderBy(asc(topics.position));
  return tps.map((t, i) => ({ key: `T${i + 1}`, id: t.id, name: t.name, description: t.description }));
}

type HistoryRow = HistoryAnswer & {
  questionId: string;
  options: string[];
  expected: string;
  given: string;
  explanation: string;
  topicName: string;
  /** The test prep the answer was given in, its round, and whether it was asked a level easier. */
  prepId: string | null;
  round: number | null;
  easier: boolean;
};

/** Every marked answer on the track, oldest first (exam number, then paper order), with what was asked and given. */
async function trackHistory(studentId: string, keyed: Keyed[]): Promise<HistoryRow[]> {
  if (!keyed.length) return [];
  const rows = await db
    .select({
      topicId: topicResults.topicId,
      number: exams.number,
      prepId: exams.testPrepId,
      round: exams.testPrepRound,
      easier: examQuestions.easier,
      correct: topicResults.correct,
      q: questions,
      chosen: answers.chosenOption,
      text: answers.text,
    })
    .from(topicResults)
    .innerJoin(exams, eq(exams.id, topicResults.examId))
    .innerJoin(questions, eq(questions.id, topicResults.questionId))
    .leftJoin(examQuestions, and(eq(examQuestions.examId, topicResults.examId), eq(examQuestions.questionId, topicResults.questionId)))
    .leftJoin(answers, and(eq(answers.examId, topicResults.examId), eq(answers.questionId, topicResults.questionId)))
    .where(and(eq(topicResults.studentId, studentId), inArray(topicResults.topicId, keyed.map((k) => k.id)), ne(questions.type, "long")))
    .orderBy(asc(exams.number), asc(examQuestions.position));
  return rows.map((r) => {
    const t = keyed.find((k) => k.id === r.topicId)!;
    const opt = (i: number | null) => (i === null || i === undefined ? "" : (r.q.options[i] ?? ""));
    return {
      topicKey: t.key,
      topicName: t.name,
      exam: r.number,
      correct: r.correct,
      prompt: r.q.prompt,
      type: r.q.type as "multiple_choice" | "short",
      questionId: r.q.id,
      options: r.q.options,
      expected: r.q.type === "multiple_choice" ? opt(r.q.correctOption) : (r.q.expectedAnswer ?? ""),
      given: r.q.type === "multiple_choice" ? opt(r.chosen) : (r.text ?? ""),
      explanation: r.q.explanation,
      prepId: r.prepId,
      round: r.round,
      easier: r.easier ?? false,
    };
  });
}

const latestOf = (trackId: string) =>
  db.select().from(testPreps).where(eq(testPreps.trackId, trackId)).orderBy(desc(testPreps.createdAt)).limit(1).then((r) => r[0] ?? null);

async function roundsOf(testPrepId: string) {
  const rows = await db
    .select({
      id: exams.id,
      round: exams.testPrepRound,
      kind: exams.testPrepKind,
      status: exams.status,
      score: exams.score,
      markedAt: exams.markedAt,
      questionCount: sql<number>`(select count(*)::int from ${examQuestions} where ${examQuestions.examId} = ${exams.id})`,
      missed: sql<number>`(select count(*)::int from ${marks} where ${marks.examId} = ${exams.id} and ${marks.verdict} = 'missed')`,
    })
    .from(exams)
    .where(eq(exams.testPrepId, testPrepId))
    .orderBy(asc(exams.testPrepRound));
  return rows.map((r) => ({ ...r, round: r.round ?? 1, kind: (r.kind ?? "practice") as PrepKind }));
}

type Round = Awaited<ReturnType<typeof roundsOf>>[number];

const toRoundState = (r: Round): RoundState => ({ round: r.round, kind: r.kind, status: r.status, missed: r.missed, score: r.score, markedAt: r.markedAt });

/**
 * Everything a test prep's next step depends on: the track's topics and history, each topic's progress in this
 * test prep (hardest first), its rounds, what comes next and whether a mock test made it ready.
 */
async function prepContext(prep: { id: string; writingRound: number | null }, track: { id: string; studentId: string; goalThreshold: number | null }) {
  const keyed = await keyedTopics(track.id);
  const history = await trackHistory(track.studentId, keyed);
  const ranks = rankTopics(keyed, history);
  const before = history.filter((h) => h.prepId !== prep.id);
  const mine: PrepAnswer[] = history
    .filter((h) => h.prepId === prep.id)
    .map((h) => ({ topicKey: h.topicKey, round: h.round ?? 1, correct: h.correct, easier: h.easier, prompt: h.prompt, type: h.type }))
    .sort((a, b) => a.round - b.round); // stable: paper order within a round
  const byRank = ranks.map((r) => keyed.find((k) => k.key === r.key)!);
  const progress = topicProgress(byRank, before, mine);
  const rounds = await roundsOf(prep.id);
  const states = rounds.map(toRoundState);
  const step = prep.writingRound !== null ? ("wait" as const) : nextStep(states, progress);
  const ready = readiness(states, track.goalThreshold ?? rules.goal.defaultThreshold);
  return { keyed, history, ranks, progress, mine, rounds, step, ready };
}
type PrepContext = Awaited<ReturnType<typeof prepContext>>;

/** The latest miss on a topic, in this test prep first, else before it: the next round asks it again in new words. */
function latestMissOf(ctx: PrepContext) {
  return (key: string) => {
    const inPrep = [...ctx.mine].reverse().find((a) => a.topicKey === key && !a.correct && a.prompt.trim());
    if (inPrep) return { prompt: inPrep.prompt, type: inPrep.type };
    const older = [...ctx.history].reverse().find((h) => h.topicKey === key && !h.correct && h.prompt.trim());
    return older ? { prompt: older.prompt, type: older.type } : null;
  };
}

/** The plan for a round: round 1 from the whole history, then practice rounds or a mock test. */
function planFor(ctx: PrepContext, round: number, kind: PrepKind): PlanSlot[] {
  if (round === 1) return testPrepPlan(ctx.ranks, ctx.history);
  if (kind === "mock") return mockPlan(ctx.ranks);
  return practicePlan(ctx.progress, latestMissOf(ctx));
}

const isOpen = (status: string) => status === "ready" || status === "in_progress" || status === "submitted" || status === "marking";

/** A test prep from before the track last reached its goal (new topics were added since): a new one starts instead. */
const staleFor = (prep: { createdAt: Date }, track: { goalReachedAt: Date | null }) => !!track.goalReachedAt && prep.createdAt < track.goalReachedAt;

/** The last round was a mock test with nothing missed: this test prep is done, and a new one may start. */
const fullMarks = (rounds: Round[]) => {
  const last = rounds.reduce<Round | null>((a, b) => (!a || b.round > a.round ? b : a), null);
  return !!last && last.kind === "mock" && last.status === "marked" && last.missed === 0;
};

/**
 * The Test prep button. Opens the track's latest test prep while it is going (it carries on across days until a
 * mock test gets full marks); otherwise starts a new one, with round 1 and the sheet written in the background.
 * Null if refused.
 */
export async function startTestPrep(actor: Actor, trackId: string, now = new Date(), opts: { fresh?: boolean } = {}): Promise<string | null> {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own || !offersTestPrep(own.track.status)) return null;
  const today = todayIn(own.student.timeZone, now);
  return db.transaction(async (tx) => {
    // One press at a time per track, so a double click can't start two.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`test-prep:${trackId}`}))`);
    const [latest] = await tx.select().from(testPreps).where(eq(testPreps.trackId, trackId)).orderBy(desc(testPreps.createdAt)).limit(1);
    if (latest && !staleFor(latest, own.track)) {
      const rounds = await roundsOf(latest.id);
      if (!latest.closedAt && (latest.writingRound !== null || rounds.some((r) => isOpen(r.status)) || !fullMarks(rounds))) return latest.id;
      // Marked as completed before full marks (owner, 2026-12-11): the button opens it, so the learner can continue
      // where they left off; only "Start a new test prep" (`fresh`) starts another.
      if (latest.closedAt && !fullMarks(rounds) && !opts.fresh) return latest.id;
    }
    const sample = !!sampleTrack(own.track.sampleKey);
    const [tp] = await tx
      .insert(testPreps)
      .values({ studentId: own.student.id, trackId, day: today, writingRound: 1, writingKind: "practice", sheetState: sample ? "none" : "writing" })
      .returning({ id: testPreps.id });
    await enqueue("write_test_prep", { testPrepId: tp!.id, round: 1, kind: "practice" }, { tx });
    if (!sample) await enqueue("write_test_sheet", { testPrepId: tp!.id }, { tx });
    return tp!.id;
  });
}

/**
 * The next round, once the last one is marked: a practice round while a weak topic isn't cleared, else a mock test.
 * The first mock test also has the sheet written again, from the latest misses.
 */
export async function startNextRound(actor: Actor, testPrepId: string): Promise<boolean> {
  const tp = await authorizedTestPrep(actor, testPrepId);
  if (!tp || tp.prep.closedAt) return false;
  const ctx = await prepContext(tp.prep, tp.track);
  if (ctx.step !== "practice" && ctx.step !== "mock") return false;
  const kind: PrepKind = ctx.step;
  const round = Math.max(...ctx.rounds.map((r) => r.round)) + 1;
  const firstMock = kind === "mock" && !ctx.rounds.some((r) => r.kind === "mock");
  const rewriteSheet = firstMock && !sampleTrack(tp.track.sampleKey) && tp.prep.sheetState !== "writing";
  return db.transaction(async (tx) => {
    const done = await tx
      .update(testPreps)
      .set({ writingRound: round, writingKind: kind, writeFailed: false, hold: null, ...(rewriteSheet ? { sheetState: "writing" as const } : {}) })
      .where(and(eq(testPreps.id, tp.prep.id), isNull(testPreps.writingRound)))
      .returning({ id: testPreps.id });
    if (!done.length) return false;
    await enqueue("write_test_prep", { testPrepId: tp.prep.id, round, kind }, { tx });
    if (rewriteSheet) await enqueue("write_test_sheet", { testPrepId: tp.prep.id }, { tx });
    return true;
  });
}

/**
 * "Mark as completed" (owner, 2026-12-11): after full marks, or at any stage (the real test may come first). The
 * track moves from Today's cards to Completed; a round written but not taken is left unused, and Test prep then
 * starts a new one.
 */
export async function closeTestPrep(actor: Actor, testPrepId: string, now = new Date()): Promise<boolean> {
  const tp = await authorizedTestPrep(actor, testPrepId);
  if (!tp || tp.prep.closedAt) return false;
  await db.update(testPreps).set({ closedAt: now }).where(and(eq(testPreps.id, tp.prep.id), isNull(testPreps.closedAt)));
  return true;
}

/**
 * "Continue where you left off" (owner, 2026-12-11): undoes Mark as completed on the track's latest test prep, if it
 * stopped short of full marks. The card returns to Today as it was: the same topics cleared, the same next round.
 */
export async function reopenTestPrep(actor: Actor, testPrepId: string): Promise<boolean> {
  const tp = await authorizedTestPrep(actor, testPrepId);
  if (!tp || !tp.prep.closedAt) return false;
  const latest = await latestOf(tp.prep.trackId);
  if (latest?.id !== tp.prep.id) return false;
  const ctx = await prepContext(tp.prep, tp.track);
  if (ctx.step === "full_marks") return false;
  await db.update(testPreps).set({ closedAt: null }).where(eq(testPreps.id, tp.prep.id));
  return true;
}

/** Try again after a round couldn't be written. */
export async function retryTestPrep(actor: Actor, testPrepId: string): Promise<boolean> {
  const tp = await authorizedTestPrep(actor, testPrepId);
  if (!tp || tp.prep.closedAt || !tp.prep.writeFailed || tp.prep.writingRound === null) return false;
  await db.transaction(async (tx) => {
    await tx.update(testPreps).set({ writeFailed: false, hold: null }).where(eq(testPreps.id, tp.prep.id));
    await enqueue("write_test_prep", { testPrepId: tp.prep.id, round: tp.prep.writingRound, kind: tp.prep.writingKind ?? "practice" }, { tx });
  });
  return true;
}

async function authorizedTestPrep(actor: Actor, testPrepId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(testPrepId)) return null;
  const [prep] = await db.select().from(testPreps).where(eq(testPreps.id, testPrepId));
  if (!prep) return null;
  const own = await authorizeTrack(actor, "practise", prep.trackId);
  if (!own || !offersTestPrep(own.track.status) || staleFor(prep, own.track)) return null;
  return { prep, ...own };
}

export type TestPrepView = {
  track: { id: string; name: string; goalReachedAt: Date | null; goalScore: number };
  prep: {
    id: string;
    day: string;
    writingRound: number | null;
    writingKind: PrepKind;
    hold: ExamHold | null;
    writeFailed: boolean;
    sheet: TestSheet | null;
    sheetState: "writing" | "ready" | "none" | "failed";
    rounds: { id: string; round: number; kind: PrepKind; status: string; score: number | null; questionCount: number; missed: number }[];
    step: ReturnType<typeof nextStep>;
    /** The weak topics, hardest first, and how far each is from cleared. */
    topics: { name: string; streak: number; cleared: boolean; stuck: boolean }[];
    /** The latest mock test reached the goal: its mark goes on the certificate. */
    ready: TestPrepReady | null;
    /** Questions the next round will have. */
    nextRoundSize: number;
    /** Marked as completed after full marks (owner, 2026-12-11). */
    closed: boolean;
  } | null;
  /** A new test prep can be started (the latest got full marks, or was marked as completed). */
  canStartNew: boolean;
  /** Marked as completed before full marks: it can be continued where it was left off (owner, 2026-12-11). */
  canContinue: boolean;
};

/** Everything the test prep page shows: the track's latest test prep, or null before the first press. */
export async function getTestPrepView(actor: Actor, trackId: string): Promise<TestPrepView | null> {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own || !offersTestPrep(own.track.status)) return null;
  const goalScore = own.track.goalThreshold ?? rules.goal.defaultThreshold;
  const track = { id: own.track.id, name: own.track.name ?? "", goalReachedAt: own.track.goalReachedAt, goalScore };
  const latest = await latestOf(trackId);
  if (!latest || staleFor(latest, own.track)) return { track, prep: null, canStartNew: true, canContinue: false };
  const ctx = await prepContext(latest, own.track);
  const next = ctx.step === "practice" ? planFor(ctx, 2, "practice").length : ctx.step === "mock" ? rules.testPrep.mock.questions : 0;
  return {
    track,
    prep: {
      id: latest.id,
      day: latest.day,
      writingRound: latest.writingRound,
      writingKind: latest.writingKind ?? "practice",
      hold: latest.hold,
      writeFailed: latest.writeFailed,
      sheet: latest.sheet,
      sheetState: latest.sheetState,
      rounds: ctx.rounds,
      step: ctx.step,
      topics: ctx.progress.filter((t) => t.weak).map((t) => ({ name: t.name, streak: Math.min(t.streak, rules.testPrep.clearStreak), cleared: t.cleared, stuck: t.stuck })),
      ready: ctx.ready,
      nextRoundSize: next,
      closed: latest.closedAt !== null,
    },
    canStartNew: ctx.step === "full_marks" || latest.closedAt !== null,
    canContinue: latest.closedAt !== null && ctx.step !== "full_marks",
  };
}

// ── Background jobs ─────────────────────────────────────────────────────────

async function levelOf(learner: AuthorizedLearner, trackName: string) {
  return learner.student.type === "self_managed" ? `a learner preparing on their own for the exam in "${trackName}"` : formatClass(learner.student.className);
}

/** Prompts not to repeat: this test prep's earlier rounds and the track's last exams. */
async function avoidFor(prepId: string, trackId: string): Promise<string[][]> {
  const earlier = await db.select({ id: exams.id }).from(exams).where(eq(exams.testPrepId, prepId)).orderBy(desc(exams.testPrepRound));
  const recent = await db
    .select({ id: exams.id })
    .from(exams)
    .where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId)))
    .orderBy(desc(exams.number))
    .limit(AVOID_LAST_EXAMS);
  const ids = [...earlier, ...recent].map((e) => e.id);
  if (!ids.length) return [];
  const rows = await db
    .select({ examId: examQuestions.examId, prompt: questions.prompt })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(inArray(examQuestions.examId, ids));
  return ids.map((id) => rows.filter((r) => r.examId === id).map((r) => r.prompt));
}

/** Job "write_test_prep" {testPrepId, round, kind}: writes the round's paper as a ready exam on the track. Idempotent. */
export async function writeTestPrepJob(payload: unknown, ctx: JobContext) {
  const { testPrepId, round, kind: asked } = payload as { testPrepId: string; round: number; kind?: PrepKind };
  const kind: PrepKind = asked ?? "practice";
  const [prep] = await db.select().from(testPreps).where(eq(testPreps.id, testPrepId));
  if (!prep || prep.writingRound !== round) return; // gone, or another round asked for meanwhile
  const done = () => db.update(testPreps).set({ writingRound: null, hold: null, writeFailed: false }).where(eq(testPreps.id, testPrepId));
  try {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, prep.trackId));
    if (!track || !offersTestPrep(track.status)) return void (await done()); // restarted or archived meanwhile
    const [existing] = await db.select({ id: exams.id }).from(exams).where(and(eq(exams.testPrepId, testPrepId), eq(exams.testPrepRound, round)));
    if (existing) return void (await done());
    const learner = await loadLearner(track.studentId);
    if (!learner) return;
    const pc = await prepContext({ id: prep.id, writingRound: null }, track);
    const keyed = pc.keyed;
    if (!keyed.length) return void (await done());
    const plan = planFor(pc, round, kind);
    if (!plan.length) return void (await done());
    const avoidByExam = await avoidFor(testPrepId, track.id);
    const topicKeys = keyed.map((k) => k.key);

    const sample = sampleTrack(track.sampleKey);
    let written: WrittenQuestion[];
    if (sample) {
      written = pickFromBank(plan, sample.questions, topicKeys, avoidByExam);
    } else {
      const blocked = await examWriteBlocked(learner.holder);
      if (blocked) {
        await db.update(testPreps).set({ hold: blocked.reason }).where(eq(testPreps.id, testPrepId));
        await enqueue("write_test_prep", { testPrepId, round, kind }, { runAt: blocked.retryAt });
        return;
      }
      const material = await trackMaterial(track.id);
      const deckFronts = (await db.select({ front: flashcards.front }).from(flashcards).where(eq(flashcards.trackId, track.id))).map((c) => c.front);
      written = await withAiContext({ purpose: "write_test_prep", holder: holderRef(learner.holder), studentId: learner.student.id }, async () =>
        ai().writeQuestions({
          trackName: track.name ?? "",
          subjectStyle: subjectStyleOf(track),
          audience: learner.student.type === "self_managed" ? "learner" : "parent",
          level: await levelOf(learner, track.name ?? ""),
          topics: keyed,
          focusNotes: track.focusNotes,
          material,
          plan,
          avoid: avoidByExam.flat(),
          deckFronts,
        }),
      );
    }
    if (!written.length) throw new Error(`write_test_prep: nothing written for ${testPrepId}`);

    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`test-prep:${track.id}`}))`);
      const [again] = await tx.select({ id: exams.id }).from(exams).where(and(eq(exams.testPrepId, testPrepId), eq(exams.testPrepRound, round)));
      if (again) return;
      const inserted = await tx
        .insert(questions)
        .values(
          written.map((q) => ({
            trackId: track.id,
            topicId: keyed.find((t) => t.key === q.topicKey)!.id,
            type: q.type,
            prompt: q.prompt.trim(),
            options: q.type === "multiple_choice" ? q.options.map((o) => o.trim()) : [],
            correctOption: q.type === "multiple_choice" ? q.correctIndex : null,
            expectedAnswer: q.type === "short" ? q.expectedAnswer!.trim() : null,
            ...(q.type === "multiple_choice" ? { marks: rules.marks.multipleChoice } : shortMarking(q, keyed.find((t) => t.key === q.topicKey)!.id)),
            difficulty: q.difficulty,
            explanation: q.explanation.trim(),
          })),
        )
        .returning({ id: questions.id });
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`coalesce(max(${exams.number}), 0)::int` }).from(exams).where(eq(exams.trackId, track.id));
      const [exam] = await tx
        .insert(exams)
        .values({ studentId: track.studentId, trackId: track.id, number: n + 1, status: "ready", testPrepId, testPrepRound: round, testPrepKind: kind })
        .returning({ id: exams.id });
      // The written questions follow the plan's order (validated), so slot i carries question i's easier level and note.
      await tx.insert(examQuestions).values(
        inserted.map((q, i) => ({
          examId: exam!.id,
          questionId: q.id,
          position: i + 1,
          easier: !!plan[i]?.easier,
          howItWorks: plan[i]?.explain ? written[i]?.howItWorks?.trim() || null : null,
        })),
      );
      if (!sample) {
        await unskipVisuals("questions", inserted.map((q) => q.id), tx);
        await queueVisuals(track.id, tx);
      }
      await tx.update(testPreps).set({ writingRound: null, hold: null, writeFailed: false }).where(eq(testPreps.id, testPrepId));
    });
  } catch (err) {
    if (ctx.isLastAttempt) await db.update(testPreps).set({ writeFailed: true, hold: null }).where(eq(testPreps.id, testPrepId));
    throw err;
  }
}

/** Job "write_test_sheet" {testPrepId}: "Before your test", from the misses on the hardest topics. */
export async function writeTestSheetJob(payload: unknown, ctx: JobContext) {
  const { testPrepId } = payload as { testPrepId: string };
  const [prep] = await db.select().from(testPreps).where(eq(testPreps.id, testPrepId));
  if (!prep || prep.sheetState !== "writing") return;
  try {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, prep.trackId));
    const learner = track ? await loadLearner(track.studentId) : null;
    if (!track || !learner) return;
    const keyed = await keyedTopics(track.id);
    const history = await trackHistory(track.studentId, keyed);
    const order = rankTopics(keyed, history).map((r) => r.key);
    // The latest misses, hardest topics first, each question once.
    const seen = new Set<string>();
    const misses = [...history]
      .reverse()
      .filter((h) => !h.correct && !seen.has(h.questionId) && seen.add(h.questionId))
      .slice(0, rules.testPrep.sheet.missesRead)
      .sort((a, b) => order.indexOf(a.topicKey) - order.indexOf(b.topicKey));
    if (!misses.length) return void (await db.update(testPreps).set({ sheetState: "none" }).where(eq(testPreps.id, testPrepId)));
    const blocked = await examWriteBlocked(learner.holder);
    if (blocked) {
      await enqueue("write_test_sheet", { testPrepId }, { runAt: blocked.retryAt });
      return;
    }
    const sheet = await withAiContext({ purpose: "write_test_sheet", holder: holderRef(learner.holder), studentId: learner.student.id }, async () =>
      ai().writeTestSheet({
        audience: learner.student.type === "self_managed" ? "learner" : "parent",
        trackName: track.name ?? "",
        level: await levelOf(learner, track.name ?? ""),
        topics: keyed.map((k) => ({ name: k.name, description: k.description })),
        misses: misses.map((m) => ({ topic: m.topicName, question: m.prompt, options: m.options, expected: m.expected, given: m.given, explanation: m.explanation })),
      }),
    );
    await db.update(testPreps).set({ sheet, sheetState: "ready" }).where(eq(testPreps.id, testPrepId));
  } catch (err) {
    if (ctx.isLastAttempt) await db.update(testPreps).set({ sheetState: "failed" }).where(eq(testPreps.id, testPrepId));
    throw err;
  }
}


/**
 * The latest test prep of each finished track that has one, for its cards and Completed row. No permission check:
 * callers pass their own tracks.
 */
export async function testPrepStates(trackIds: string[]): Promise<Map<string, TestPrepState>> {
  const out = new Map<string, TestPrepState>();
  if (!trackIds.length) return out;
  const preps = await db
    .selectDistinctOn([testPreps.trackId], { prep: testPreps, track: tracks })
    .from(testPreps)
    .innerJoin(tracks, eq(tracks.id, testPreps.trackId))
    .where(and(inArray(testPreps.trackId, trackIds), eq(tracks.status, "goal_reached")))
    .orderBy(testPreps.trackId, desc(testPreps.createdAt));
  for (const { prep, track } of preps) {
    if (staleFor(prep, track)) continue;
    const ctx = await prepContext(prep, track);
    const weak = ctx.progress.filter((t) => t.weak);
    const base = { prepId: prep.id, closed: prep.closedAt !== null, cleared: weak.filter((t) => t.cleared).length, weak: weak.length, ready: ctx.ready, hold: null };
    if (prep.writingRound !== null) {
      out.set(track.id, {
        ...base,
        step: prep.writeFailed ? "write_failed" : "writing",
        round: prep.writingRound,
        kind: prep.writingKind ?? "practice",
        hold: prep.writeFailed ? null : prep.hold,
      });
      continue;
    }
    if (!ctx.rounds.length) continue;
    const last = ctx.rounds.reduce((a, b) => (b.round > a.round ? b : a));
    if (ctx.step === "wait") out.set(track.id, { ...base, step: last.status === "ready" || last.status === "in_progress" ? "take" : "marking", round: last.round, kind: last.kind });
    else if (ctx.step === "practice" || ctx.step === "mock" || ctx.step === "full_marks") out.set(track.id, { ...base, step: ctx.step, round: last.round, kind: ctx.step === "full_marks" ? "mock" : ctx.step });
  }
  return out;
}

/**
 * Finished tracks whose latest mock test reached the goal (owner, 2026-12-10): their cards show "Ready for your
 * test" in the certificate style, with the mark.
 */
export async function testPrepReady(trackIds: string[]): Promise<Map<string, TestPrepReady>> {
  const out = new Map<string, TestPrepReady>();
  for (const [id, s] of await testPrepStates(trackIds)) if (s.ready) out.set(id, s.ready);
  return out;
}
