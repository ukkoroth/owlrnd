import { rules } from "@/config/rules";
import { giveaway } from "./examPlan";
import { addDays } from "./points";

/**
 * Recall in Learn first (owner, 2027-01-02; rules §9g): short questions answered from memory. Before a part's lessons
 * one per topic sorts what is known ("sort"); after them every fact is asked, and a miss comes back a few questions
 * later until it is right twice, not in a row ("round"). Facts that were missed return on later days ("due").
 * Nothing here affects scores, points or topic strength.
 */
export type RecallFact = { question: string; answer: string };
export type FactState = {
  /** When it was last asked in the round: 1, 2, 3…; 0 not yet. */
  at: number;
  /** Right answers since the last miss. */
  right: number;
  misses: number;
  /** Missed too often for one sitting: it comes back another day. */
  parked?: boolean;
  /** The quick sort before the lesson. */
  sort?: "right" | "missed";
  /** How many later days it has been right on. */
  box: number;
  /** The learner's day it comes back on; null when it doesn't. */
  due: string | null;
  /** Missed on this day when it came back, and how often: asked again the same day. */
  again?: { day: string; n: number };
  /** The day it was last settled as a due fact. */
  settledOn?: string;
};

export const newFactState = (): FactState => ({ at: 0, right: 0, misses: 0, box: 0, due: null });

/** Once right is enough for a fact never missed; a missed one needs two. */
export const factOver = (s: FactState) => !!s.parked || s.right >= (s.misses ? rules.learnFirst.recall.rightAfterMiss : 1);
export const roundOver = (all: FactState[]) => all.every(factOver);
export const factsLeft = (all: FactState[]) => all.filter((s) => !factOver(s)).length;

/** The round's next fact, by index; null when it is over. Never the one just asked while another can go between. */
export function nextInRound(all: FactState[]): number | null {
  if (roundOver(all)) return null;
  const now = Math.max(0, ...all.map((s) => s.at));
  const open = all.map((s, i) => ({ s, i })).filter(({ s }) => !factOver(s));
  const oldest = (xs: { s: FactState; i: number }[]) => [...xs].sort((a, b) => a.s.at - b.s.at)[0]?.i;
  const back = oldest(open.filter(({ s }) => s.at > 0 && now - s.at >= rules.learnFirst.recall.gap));
  if (back !== undefined) return back;
  const unasked = open.find(({ s }) => s.at === 0);
  if (unasked) return unasked.i;
  const other = oldest(open.filter(({ s }) => s.at !== now));
  if (other !== undefined) return other;
  // Only the fact just asked is left: one already known goes between.
  return oldest(all.map((s, i) => ({ s, i })).filter(({ s }) => s.at !== now && !s.parked)) ?? open[0]!.i;
}

/** An answer in the round. A fact missed in it comes back from the next day. */
export function answerInRound(all: FactState[], i: number, correct: boolean, today: string, /** Fast + Learner Track: back at the start of the next part. */ sameDay = false): FactState[] {
  const now = Math.max(0, ...all.map((s) => s.at));
  return all.map((s, k) => {
    if (k !== i) return s;
    const misses = s.misses + (correct ? 0 : 1);
    const next: FactState = { ...s, at: now + 1, misses, right: correct ? s.right + 1 : 0, ...(misses >= rules.learnFirst.recall.maxMisses ? { parked: true } : {}) };
    return misses && factOver(next) ? { ...next, due: sameDay ? today : addDays(today, rules.learnFirst.recall.days[0]!) } : next;
  });
}

export const isDue = (s: FactState, today: string) => s.due !== null && s.due <= today;

/**
 * Facts to bring back today, the longest waiting first; at most `perDay` in a day, those already settled today included.
 * On a Fast + Learner Track (owner, 2027-01-02) there is no such limit (`quick`), and on the exam's day or once the track
 * is finished everything still missed comes back, whatever its day (`everything`).
 */
export type DueMode = { quick?: boolean; everything?: boolean };
export function dueNow(all: FactState[], today: string, mode: DueMode = {}): number[] {
  const settled = all.filter((s) => s.settledOn === today).length;
  const due = all.map((s, i) => ({ s, i })).filter(({ s }) => (mode.everything ? s.due !== null && s.settledOn !== today : isDue(s, today)));
  const tries = (s: FactState) => (s.again?.day === today ? s.again.n : 0);
  // Those already begun today keep their place, so a missed one is never pushed out by the limit.
  const today_ = due.sort((a, b) => Number(!tries(a.s)) - Number(!tries(b.s)) || a.s.due!.localeCompare(b.s.due!) || a.i - b.i).slice(0, mode.quick || mode.everything ? undefined : Math.max(0, rules.learnFirst.recall.perDay - settled));
  return today_.sort((a, b) => tries(a.s) - tries(b.s)).map(({ i }) => i);
}

/** An answer to a due fact. Right first time: a longer wait. Missed: again the same day, then from the next day. */
export function answerDue(s: FactState, correct: boolean, today: string): FactState {
  const { days, triesPerDay } = rules.learnFirst.recall;
  const n = s.again?.day === today ? s.again.n : 0;
  if (!correct && n + 1 < triesPerDay) return { ...s, box: 0, again: { day: today, n: n + 1 } };
  if (!correct || n) return { ...s, box: 0, due: addDays(today, days[0]!), again: undefined, settledOn: today };
  const box = s.box + 1;
  return { ...s, box, due: days[box] === undefined ? null : addDays(today, days[box]!), again: undefined, settledOn: today };
}

/** What is wrong with one topic's facts, empty when they can be used (the AI's reply is checked first). */
export function recallProblems(facts: RecallFact[]): string[] {
  const { factsPerTopic, maxAnswer } = rules.learnFirst.recall;
  const out: string[] = [];
  if (facts.length !== factsPerTopic) out.push(`give exactly ${factsPerTopic} questions`);
  facts.forEach((f, i) => {
    const n = `question ${i + 1}`;
    if (!f.question.trim() || f.question.length > 300) out.push(`${n}: 1 to 300 characters`);
    if (!f.answer.trim() || f.answer.length > maxAnswer) out.push(`${n}: the answer must be 1 to ${maxAnswer} characters`);
    else if (giveaway(f.question, f.answer)) out.push(`${n}: the question must not contain its answer`);
  });
  return out;
}
