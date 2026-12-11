import type { ExamHold } from "./examHold";
import { rules } from "@/config/rules";
import { assignTypes, type PlanSlot, type QuestionType } from "./examPlan";

/**
 * Test prep (owner, 2026-12-10; docs/plan-test-prep.md). A track that reached its goal only looks at each topic's
 * last 5 answers, so older misses and topics that never got full marks stay hidden. Before a real test the learner
 * presses Test prep: round 1 is a paper on the topics hardest over the track's whole history, then practice rounds
 * until every weak topic is cleared, then mock tests until one gets full marks. There is no limit on rounds (owner,
 * 2026-12-10). None of it changes the goal.
 */
export type TestPrepOptions = {
  questions: number;
  retries: number;
  maxPerTopic: number;
  harderShare: number;
  recencyDecay: number;
  clearStreak: number;
  weakWindow: number;
  perTopic: number;
  round: { min: number; max: number };
  stuckAfter: number;
  mock: { questions: number };
  sheet: { minPoints: number; maxPoints: number; missesRead: number };
};
const defaults = (): TestPrepOptions => rules.testPrep;

/** One marked answer in the track's history. `exam` orders exams oldest first (the track's exam number). */
export type HistoryAnswer = { topicKey: string; exam: number; correct: boolean; prompt: string; type: QuestionType };

export type TopicRank = {
  key: string;
  name: string;
  answered: number;
  missed: number;
  /** Share of answers missed, each exam back weighing `recencyDecay` as much as the one after it (0 to 1). */
  share: number;
  lastMissedExam: number | null;
};

/** A topic with no answers yet counts as half missed: there is no evidence it is known. */
const UNTESTED_SHARE = 0.5;

/** Every topic, hardest first: weighted share missed, then most misses, then most recently missed, then track order. */
export function rankTopics(topics: { key: string; name: string }[], history: HistoryAnswer[], opts: TestPrepOptions = defaults()): TopicRank[] {
  const latest = history.reduce((m, h) => Math.max(m, h.exam), 0);
  const ranks = topics.map((t, i) => {
    const mine = history.filter((h) => h.topicKey === t.key);
    let weighted = 0;
    let total = 0;
    for (const h of mine) {
      const w = Math.pow(opts.recencyDecay, latest - h.exam);
      total += w;
      if (!h.correct) weighted += w;
    }
    const misses = mine.filter((h) => !h.correct);
    return {
      rank: {
        key: t.key,
        name: t.name,
        answered: mine.length,
        missed: misses.length,
        share: mine.length ? weighted / total : UNTESTED_SHARE,
        lastMissedExam: misses.length ? Math.max(...misses.map((m) => m.exam)) : null,
      },
      order: i,
    };
  });
  return ranks
    .sort((a, b) => b.rank.share - a.rank.share || b.rank.missed - a.rank.missed || (b.rank.lastMissedExam ?? -1) - (a.rank.lastMissedExam ?? -1) || a.order - b.order)
    .map((r) => r.rank);
}

/** Round 1's topics: ever missed, or never answered. The rest are "clean". (Practice rounds use `topicProgress`.) */
export const isHard = (t: TopicRank) => t.missed > 0 || t.answered === 0;

/**
 * How many questions each hard topic gets: one each for as many topics as fit, then the rest by share missed (the
 * highest-average method), at most `cap` per topic. With `strictCap` false (no other topics to turn to) the cap gives
 * way once every topic has reached it.
 */
function allocate(hard: TopicRank[], n: number, cap: number, strictCap: boolean): Map<string, number> {
  const used = hard.slice(0, n);
  const counts = new Map(used.map((t) => [t.key, 1]));
  for (let left = n - used.length; left > 0; left--) {
    const open = used.filter((t) => counts.get(t.key)! < cap);
    if (!open.length && strictCap) break;
    const from = open.length ? open : used;
    const best = from.reduce((a, b) => (b.share / (counts.get(b.key)! + 1) > a.share / (counts.get(a.key)! + 1) ? b : a));
    counts.set(best.key, counts.get(best.key)! + 1);
  }
  return counts;
}

/** Multiple choice first, then in the order given (hardest topic first). */
function paperOrder(slots: PlanSlot[]): PlanSlot[] {
  return slots
    .map((s, i) => ({ s, i }))
    .sort((a, b) => Number(a.s.type !== "multiple_choice") - Number(b.s.type !== "multiple_choice") || a.i - b.i)
    .map((x) => x.s);
}

/**
 * Round 1. About `questions` slots: most on the hard topics (shared by how often they were missed), `harderShare` as
 * harder questions on clean topics, and up to `retries` new wordings of the hard topics' latest misses. When nothing
 * was ever missed, every question is a harder one, spread over all topics.
 */
export function testPrepPlan(ranks: TopicRank[], history: HistoryAnswer[], opts: TestPrepOptions = defaults()): PlanSlot[] {
  if (!ranks.length) return [];
  const n = opts.questions;
  const hard = ranks.filter(isHard);
  const clean = ranks.filter((t) => !isHard(t));
  const types = assignTypes(n);

  if (!hard.length) return paperOrder(Array.from({ length: n }, (_, i) => ({ topicKey: clean[i % clean.length]!.key, type: types[i]!, harder: true })));

  const counts = allocate(hard, n - (clean.length ? Math.max(1, Math.round(n * opts.harderShare)) : 0), opts.maxPerTopic, clean.length > 0);
  // Whatever the hard topics can't take (at most maxPerTopic each) becomes harder questions on the clean ones.
  const nHarder = n - [...counts.values()].reduce((a, b) => a + b, 0);
  const order: { key: string; harder: boolean }[] = [];
  for (const t of hard) for (let i = 0; i < (counts.get(t.key) ?? 0); i++) order.push({ key: t.key, harder: false });
  for (let i = 0; i < nHarder; i++) order.push({ key: clean[i % clean.length]!.key, harder: true });
  const slots: PlanSlot[] = order.map((o, i) => ({ topicKey: o.key, type: types[i]!, ...(o.harder ? { harder: true } : {}) }));

  // New wordings of the latest miss on each of the hardest topics.
  let retries = 0;
  for (const t of hard) {
    if (retries >= opts.retries) break;
    const miss = [...history].reverse().find((h) => h.topicKey === t.key && !h.correct && h.prompt.trim());
    if (!miss) continue;
    const slot = slots.find((s) => s.topicKey === t.key && !s.retryOf && !s.harder && s.type === miss.type) ?? slots.find((s) => s.topicKey === t.key && !s.retryOf && !s.harder);
    if (!slot) continue;
    slot.type = miss.type;
    slot.retryOf = miss.prompt;
    retries++;
  }
  return paperOrder(slots);
}

/** "Before your test": the points the learner most often got wrong, each with the right way and a tiny example. */
export type TestSheet = {
  intro: string;
  points: { topic: string; headline: string; mistake: string; rightWay: string; example: string }[];
};

/** Problems with a written sheet (AI §6: only the track's topics); empty means valid. */
export function validateSheet(sheet: TestSheet, topicNames: string[], opts: TestPrepOptions = defaults()): string[] {
  const errors: string[] = [];
  const names = new Set(topicNames.map((n) => n.toLowerCase().trim()));
  const { minPoints, maxPoints } = opts.sheet;
  if (sheet.points.length < minPoints || sheet.points.length > maxPoints) errors.push(`Write ${minPoints} to ${maxPoints} points, not ${sheet.points.length}.`);
  sheet.points.forEach((p, i) => {
    if (!names.has(p.topic.toLowerCase().trim())) errors.push(`Point ${i + 1}: "${p.topic}" is not one of the track's topics; use a topic name exactly as given.`);
    if (!p.headline.trim() || !p.rightWay.trim()) errors.push(`Point ${i + 1}: needs a headline and the right way.`);
  });
  return errors;
}

/**
 * A round's paper (owner, 2026-12-10): practice (round 1, then the rounds on topics not cleared yet) or a mock test
 * on all the track's topics at the normal level, like the real test.
 */
export type PrepKind = "practice" | "mock";

/** "Test prep · round 2", or "Test prep · round 5 · mock test": the name of a test prep paper wherever an exam's number would show. */
export const testPrepLabel = (round: number, kind: PrepKind | null = "practice") => (kind === "mock" ? `Test prep · round ${round} · mock test` : `Test prep · round ${round}`);

/** "Exam 7", or "Test prep · round 2" for a test prep paper. */
export const examLabel = (e: { number: number; testPrepRound: number | null; testPrepKind?: PrepKind | null }) =>
  e.testPrepRound ? testPrepLabel(e.testPrepRound, e.testPrepKind ?? "practice") : `Exam ${e.number}`;

/** One marked answer in this test prep, in round and paper order. `easier`: asked a level easier (a stuck topic). */
export type PrepAnswer = { topicKey: string; round: number; correct: boolean; easier: boolean; prompt: string; type: QuestionType };

export type TopicProgress = {
  key: string;
  name: string;
  /** Missed in its last `weakWindow` answers before this test prep, or in this test prep, or never answered before it: it must be cleared. */
  weak: boolean;
  /** Right answers in a row in this test prep at the normal level or harder; easier ones don't count, a miss resets it. */
  streak: number;
  /** `clearStreak` right in a row. A miss later (in a mock test too) takes it back. */
  cleared: boolean;
  /** Missed in each of the last `stuckAfter` rounds it was asked in: the next round explains it and starts a level easier. */
  stuck: boolean;
};

/** Where each topic stands in this test prep, in the order given. `before`: the track's answers outside this test prep, oldest first. */
export function topicProgress(topics: { key: string; name: string }[], before: HistoryAnswer[], prep: PrepAnswer[], opts: TestPrepOptions = defaults()): TopicProgress[] {
  return topics.map((t) => {
    const old = before.filter((h) => h.topicKey === t.key);
    const mine = prep.filter((a) => a.topicKey === t.key);
    let streak = 0;
    for (const a of mine) {
      if (!a.correct) streak = 0;
      else if (!a.easier) streak++;
    }
    const rounds = [...new Set(mine.map((a) => a.round))].sort((x, y) => x - y).slice(-opts.stuckAfter);
    return {
      key: t.key,
      name: t.name,
      // Recent answers only (owner, 2026-12-10): on a long track nearly every topic was missed once, long ago.
      weak: old.length === 0 || old.slice(-opts.weakWindow).some((h) => !h.correct) || mine.some((a) => !a.correct),
      streak,
      cleared: streak >= opts.clearStreak,
      stuck: opts.stuckAfter > 0 && rounds.length >= opts.stuckAfter && rounds.every((r) => mine.some((a) => a.round === r && !a.correct)),
    };
  });
}

/** Topics still to clear. */
export const openTopics = (progress: TopicProgress[]) => progress.filter((t) => t.weak && !t.cleared);

/** Balances the paper: multiple choice while it has fewer of those than short answers. */
const nextType = (slots: PlanSlot[]): QuestionType => (slots.filter((s) => s.type === "multiple_choice").length <= slots.filter((s) => s.type === "short").length ? "multiple_choice" : "short");

/**
 * A practice round (round 2 on, owner 2026-12-10): `perTopic` questions on each topic not cleared yet, hardest first
 * (`progress` in that order), at most `round.max` in all. Each starts with a new wording of the topic's latest miss;
 * a stuck topic first gets a question a level easier with a "How it works" note. Fewer than `round.min`: topped up
 * with cleared topics, to keep them fresh, then more on the open ones.
 */
export function practicePlan(progress: TopicProgress[], latestMiss: (topicKey: string) => { prompt: string; type: QuestionType } | null, opts: TestPrepOptions = defaults()): PlanSlot[] {
  const open = openTopics(progress).slice(0, Math.max(1, Math.floor(opts.round.max / opts.perTopic)));
  if (!open.length) return [];
  const slots: PlanSlot[] = [];
  for (const t of open) {
    const mine: PlanSlot[] = [];
    if (t.stuck) mine.push({ topicKey: t.key, type: "multiple_choice", easier: true, explain: true });
    const miss = latestMiss(t.key);
    if (miss && mine.length < opts.perTopic) mine.push({ topicKey: t.key, type: miss.type, retryOf: miss.prompt });
    while (mine.length < opts.perTopic) mine.push({ topicKey: t.key, type: nextType(mine) });
    slots.push(...mine);
  }
  const revise = progress.filter((t) => t.weak && t.cleared);
  for (let i = 0; slots.length < opts.round.min && i < revise.length; i++) slots.push({ topicKey: revise[i]!.key, type: nextType(slots) });
  for (let i = 0; slots.length < opts.round.min; i++) slots.push({ topicKey: open[i % open.length]!.key, type: nextType(slots) });
  return paperOrder(slots.slice(0, opts.round.max));
}

/** A mock test: `mock.questions` across all the track's topics (hardest first when there are more topics than questions), at the normal level. */
export function mockPlan(ranks: TopicRank[], opts: TestPrepOptions = defaults()): PlanSlot[] {
  if (!ranks.length) return [];
  const n = opts.mock.questions;
  const types = assignTypes(n);
  return paperOrder(Array.from({ length: n }, (_, i) => ({ topicKey: ranks[i % ranks.length]!.key, type: types[i]! })));
}

export type RoundState = {
  round: number;
  kind: PrepKind;
  status: "ready" | "in_progress" | "submitted" | "marking" | "marked";
  missed: number;
  score: number | null;
  markedAt: Date | null;
};

/**
 * What comes next (no limit on rounds, owner 2026-12-10): round 1; wait for the open round; practice while a weak
 * topic isn't cleared; then a mock test; done once a mock test has nothing missed.
 */
export function nextStep(rounds: RoundState[], progress: TopicProgress[]): "first_round" | "wait" | "practice" | "mock" | "full_marks" {
  if (!rounds.length) return "first_round";
  const last = rounds.reduce((a, b) => (b.round > a.round ? b : a));
  if (last.status !== "marked") return "wait";
  if (last.kind === "mock" && last.missed === 0) return "full_marks";
  return openTopics(progress).length ? "practice" : "mock";
}

/** "Ready for your test": the latest marked mock test scored the track's goal or more. Its mark goes on the certificate. */
export type TestPrepReady = { score: number; at: Date };

export function readiness(rounds: RoundState[], goalScore: number): TestPrepReady | null {
  const mocks = rounds.filter((r) => r.kind === "mock" && r.status === "marked" && r.score !== null);
  if (!mocks.length) return null;
  const last = mocks.reduce((a, b) => (b.round > a.round ? b : a));
  return last.score! >= goalScore ? { score: last.score!, at: last.markedAt ?? new Date() } : null;
}

/**
 * Where a finished track's latest test prep stands, for its cards and Completed row. `round` and `kind`: the round
 * being written, taken or marked, else the last one marked. `cleared` of `weak` topics; `ready` once a mock test
 * reached the goal.
 */
export type TestPrepState = {
  /** The test prep itself, for the buttons that start its next round. */
  prepId: string;
  step: "writing" | "write_failed" | "take" | "marking" | "practice" | "mock" | "full_marks";
  round: number;
  kind: PrepKind;
  cleared: number;
  weak: number;
  ready: TestPrepReady | null;
  /** While writing: why it is postponed (the AI allowance is used up), or null. */
  hold: ExamHold | null;
  /** Marked as completed (owner, 2026-12-11): after full marks, or at any stage, e.g. once the real test is over. */
  closed: boolean;
};

/**
 * A track whose test prep has started stays a card on Today (owner, 2026-12-11), through every round and after full
 * marks, until the learner presses "Mark as completed"; only then does it sit under Completed.
 */
export const testPrepOnToday = (s: TestPrepState | null | undefined): s is TestPrepState => !!s && !s.closed;

/** Test prep under way: anything short of a mock test with full marks, unless marked as completed. */
export const testPrepGoing = (s: TestPrepState | null | undefined): s is TestPrepState => !!s && !s.closed && s.step !== "full_marks";

/** The line under a finished track's name while test prep is under way; null when there is none or it got full marks. */
export function testPrepStatus(s: TestPrepState | null | undefined): string | null {
  if (!s) return null;
  // Marked as completed (owner, 2026-12-11): before full marks, say where it stopped, as it can be continued.
  if (s.closed) return s.step === "full_marks" ? "Test prep · completed" : s.ready ? `Test prep · stopped at ${s.ready.score}/10` : `Test prep · stopped at round ${s.round}`;
  const paper = s.kind === "mock" ? "mock test" : `round ${s.round}`;
  switch (s.step) {
    case "writing":
      return `Test prep · ${paper} ${s.hold ? "on hold" : "being prepared"}`;
    case "write_failed":
      return `Test prep · ${paper} couldn't be written`;
    case "take":
      return `Test prep · ${paper} to take`;
    case "marking":
      return `Test prep · ${paper} being marked`;
    case "practice":
      return `Test prep · ${s.cleared} of ${s.weak} ${s.weak === 1 ? "topic" : "topics"} cleared`;
    case "mock":
      return s.ready ? "Test prep · mock test again, for full marks" : "Test prep · mock test to start";
    default:
      return null;
  }
}

/** The Test prep button's words: "Continue test prep" while one is under way. */
export const testPrepButtonLabel = (s: TestPrepState | null | undefined) => (testPrepGoing(s) ? "Continue test prep" : "Test prep");

/** Only a track that reached its goal offers Test prep: a running track already adapts, and has its end-game. */
export const offersTestPrep = (status: string) => status === "goal_reached";
