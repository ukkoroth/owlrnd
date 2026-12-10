import type { ExamHold } from "./examHold";
import { rules } from "@/config/rules";
import { assignTypes, type PlanSlot, type QuestionType } from "./examPlan";

/**
 * Test prep (owner, 2026-12-10; docs/plan-test-prep.md). A track that reached its goal only looks at each topic's
 * last 5 answers, so older misses and topics that never got full marks stay hidden. Before a real test the learner
 * presses Test prep: round 1 is a paper on the topics hardest over the track's whole history, and each later round
 * asks again only what the round before missed. None of it changes the goal.
 */
export type TestPrepOptions = {
  questions: number;
  retries: number;
  maxPerTopic: number;
  harderShare: number;
  recencyDecay: number;
  maxRounds: number;
  followUp: { min: number; max: number };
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

/** Topics a test prep paper works on: ever missed, or never answered. The rest are "clean". */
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

/**
 * Round 2 and later: one new wording of each question the last round missed (hardest topic first, at most
 * `followUp.max`), topped up to `followUp.min` with more questions on the same topics. Nothing missed: no round.
 */
export function followUpPlan(missed: { topicKey: string; type: QuestionType; prompt: string }[], ranks: TopicRank[], opts: TestPrepOptions = defaults()): PlanSlot[] {
  if (!missed.length) return [];
  const rankOf = (k: string) => {
    const i = ranks.findIndex((r) => r.key === k);
    return i === -1 ? ranks.length : i;
  };
  const sorted = missed.map((m, i) => ({ m, i })).sort((a, b) => rankOf(a.m.topicKey) - rankOf(b.m.topicKey) || a.i - b.i);
  const slots: PlanSlot[] = sorted.slice(0, opts.followUp.max).map(({ m }) => ({ topicKey: m.topicKey, type: m.type, retryOf: m.prompt }));
  const topicsMissed = [...new Set(sorted.map((x) => x.m.topicKey))];
  for (let i = 0; slots.length < opts.followUp.min; i++) {
    const mcq = slots.filter((s) => s.type === "multiple_choice").length;
    slots.push({ topicKey: topicsMissed[i % topicsMissed.length]!, type: mcq < slots.length / 2 ? "multiple_choice" : "short" });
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

/** "Test prep · round 2": the name of a test prep paper wherever an exam's number would show. */
export const testPrepLabel = (round: number) => `Test prep · round ${round}`;

/** "Exam 7", or "Test prep · round 2" for a test prep paper. */
export const examLabel = (e: { number: number; testPrepRound: number | null }) => (e.testPrepRound ? testPrepLabel(e.testPrepRound) : `Exam ${e.number}`);

/**
 * Where a finished track's latest test prep stands (owner, 2026-12-10), so its cards and Completed row say so and
 * tracks with test prep going stand apart from those without. `round` is the round being written, taken or marked,
 * or the last one taken.
 */
export type TestPrepState = {
  step: "writing" | "write_failed" | "take" | "marking" | "next_round" | "ready" | "all_rounds";
  round: number;
  day: string;
  /** While writing: why it is postponed (the AI allowance is used up), or null. */
  hold: ExamHold | null;
};

/** Test prep under way: a round being written, to take or being marked, or the next round to ask for. */
export const testPrepGoing = (s: TestPrepState | null | undefined): s is TestPrepState => !!s && s.step !== "ready" && s.step !== "all_rounds";

/** The line under a finished track's name while test prep is under way or after all rounds; null when ready or none. */
export function testPrepStatus(s: TestPrepState | null | undefined): string | null {
  if (!s) return null;
  switch (s.step) {
    case "writing":
      return `Test prep · round ${s.round} ${s.hold ? "on hold" : "being prepared"}`;
    case "write_failed":
      return `Test prep · round ${s.round} couldn't be written`;
    case "take":
      return `Test prep · round ${s.round} to take`;
    case "marking":
      return `Test prep · round ${s.round} being marked`;
    case "next_round":
      return `Test prep · round ${s.round + 1} to start`;
    case "all_rounds":
      return `Test prep · all ${s.round} rounds taken`;
    default:
      return null;
  }
}

/** The Test prep button's words: "Continue test prep" while one is under way. */
export const testPrepButtonLabel = (s: TestPrepState | null | undefined) => (testPrepGoing(s) ? "Continue test prep" : "Test prep");

/** Only a track that reached its goal offers Test prep: a running track already adapts, and has its end-game. */
export const offersTestPrep = (status: string) => status === "goal_reached";

export type RoundState = { round: number; status: "ready" | "in_progress" | "submitted" | "marking" | "marked"; missed: number };

/**
 * What comes after the rounds so far: wait for the open round, a next round on what was missed, or done (nothing
 * missed in the last round, or `maxRounds` taken).
 */
export function nextStep(rounds: RoundState[], opts: TestPrepOptions = defaults()): "wait" | "next_round" | "ready" | "all_rounds" | "first_round" {
  if (!rounds.length) return "first_round";
  const last = rounds.reduce((a, b) => (b.round > a.round ? b : a));
  if (last.status !== "marked") return "wait";
  if (last.missed === 0) return "ready";
  return last.round >= opts.maxRounds ? "all_rounds" : "next_round";
}
