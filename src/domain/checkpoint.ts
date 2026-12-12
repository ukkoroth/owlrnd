import { rules } from "@/config/rules";
import type { PlanSlot } from "./examPlan";
import type { Strength } from "./topicStrength";

/**
 * Checkpoints (owner, 2026-12-12; docs/plan-checkpoints.md): now and then a paper ends with written answers, each
 * covering two topics already tried. Marked point by point; each marking point belongs to one topic.
 */
export type CheckpointRules = Omit<typeof rules.checkpoint, "enabled"> & { enabled: boolean };

/** A marking point of a written answer, as stored (questions.marking_points). */
export type MarkingPoint = { text: string; topicId: string };

/** One written answer to write: the topics it must cover. */
export type WrittenSlot = { topicKeys: string[] };

/** A written answer as the AI writes it, before it is stored. */
export type LongQuestion = {
  topicKeys: string[];
  prompt: string;
  /** One per mark, each naming the topic it shows. */
  markingPoints: { text: string; topicKey: string }[];
  /** A full-marks answer, shown on the marked paper. */
  modelAnswer: string;
  explanation: string;
  difficulty: number;
};

export type CheckpointTopic = { key: string; strength: Strength; mastered: boolean; tried: boolean; revision: boolean };

/**
 * Is the exam numbered `examNumber` a checkpoint? Every `every`th exam of a track, once enough topics have been tried;
 * never an end-game paper, a sample track's or a test prep paper (those callers pass `allowed: false`).
 */
export function checkpointDue(examNumber: number, topics: CheckpointTopic[], allowed: boolean, r: CheckpointRules = rules.checkpoint): boolean {
  if (!r.enabled || !allowed || examNumber < 2 || examNumber % r.every !== 0) return false;
  return topics.filter((t) => t.tried && !t.revision).length >= Math.max(r.minTopicsTried, r.topicsPerAnswer);
}

/**
 * The topics for the written answers: tried topics, those needing work first, then those not yet mastered, each
 * answer covering `topicsPerAnswer` different topics. With few topics tried, a topic may appear in two answers.
 */
export function writtenSlots(topics: CheckpointTopic[], r: CheckpointRules = rules.checkpoint): WrittenSlot[] {
  const rank = (t: CheckpointTopic) => (t.strength === "needs_work" ? 0 : !t.mastered ? 1 : 2);
  const tried = topics
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t.tried && !t.revision)
    .sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i)
    .map(({ t }) => t.key);
  if (tried.length < r.topicsPerAnswer) return [];
  const slots: WrittenSlot[] = [];
  let next = 0;
  for (let s = 0; s < r.written; s++) {
    const keys: string[] = [];
    while (keys.length < r.topicsPerAnswer) {
      const k = tried[next++ % tried.length]!;
      if (!keys.includes(k)) keys.push(k);
    }
    slots.push({ topicKeys: keys });
  }
  return slots;
}

/**
 * The paper's other questions, cut down to `n`: retries are kept first, and the share of multiple choice stays about
 * what it was. Order is kept.
 */
export function shortenPlan(plan: PlanSlot[], n: number = rules.checkpoint.otherQuestions): PlanSlot[] {
  if (n <= 0) return [];
  if (plan.length <= n) return plan;
  const mcqWanted = Math.round((plan.filter((s) => s.type === "multiple_choice").length / plan.length) * n);
  const keep = new Set<number>();
  const pick = (want: (s: PlanSlot) => boolean, limit: number) => {
    plan.forEach((s, i) => {
      if (keep.size < n && [...keep].filter((k) => want(plan[k]!)).length < limit && !keep.has(i) && want(s)) keep.add(i);
    });
  };
  const isMcq = (s: PlanSlot) => s.type === "multiple_choice";
  // Retries first, then spread over the topics: one slot per topic before a second.
  plan.forEach((s, i) => s.retryOf && keep.size < n && keep.add(i));
  const seen = new Set([...keep].map((k) => plan[k]!.topicKey));
  plan.forEach((s, i) => {
    if (keep.size >= n || keep.has(i) || seen.has(s.topicKey)) return;
    const mcqs = [...keep].filter((k) => isMcq(plan[k]!)).length;
    const others = keep.size - mcqs;
    if (isMcq(s) ? mcqs < mcqWanted : others < n - mcqWanted) {
      keep.add(i);
      seen.add(s.topicKey);
    }
  });
  pick(isMcq, mcqWanted);
  pick((s) => !isMcq(s), n - mcqWanted);
  pick(() => true, n);
  return plan.filter((_, i) => keep.has(i));
}

/** Checks the AI's written answers against the slots. Returns human-readable problems; empty means valid. */
export function validateLongQuestions(slots: WrittenSlot[], written: LongQuestion[], avoid: string[] = [], r: CheckpointRules = rules.checkpoint): string[] {
  const errors: string[] = [];
  const same = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  const recent = new Set(avoid.map(same));
  if (written.length !== slots.length) errors.push(`Expected ${slots.length} written questions, got ${written.length}.`);
  written.forEach((q, i) => {
    const n = `Written question ${i + 1}`;
    const want = slots[i]?.topicKeys ?? [];
    if (!q.prompt.trim() || q.prompt.length > 900) errors.push(`${n}: the prompt must be 1–900 characters.`);
    if (recent.has(same(q.prompt))) errors.push(`${n}: repeats a recent question; write a new one.`);
    if (q.markingPoints.length !== r.marks) errors.push(`${n}: give exactly ${r.marks} marking points (one per mark).`);
    for (const p of q.markingPoints) {
      if (!p.text.trim()) errors.push(`${n}: a marking point is empty.`);
      if (!want.includes(p.topicKey)) errors.push(`${n}: marking point "${p.text.slice(0, 40)}" names topic ${p.topicKey}, which is not one of ${want.join(", ")}.`);
    }
    for (const k of want) if (!q.markingPoints.some((p) => p.topicKey === k)) errors.push(`${n}: no marking point shows topic ${k}; every topic of the question needs at least one.`);
    if (!q.modelAnswer.trim()) errors.push(`${n}: needs a model answer.`);
    if (!q.explanation.trim()) errors.push(`${n}: needs a one-line explanation.`);
    if (!Number.isInteger(q.difficulty) || q.difficulty < r.minDifficulty || q.difficulty > 5) errors.push(`${n}: difficulty must be ${r.minDifficulty}–5.`);
  });
  return errors;
}

/** A written answer's result: marks are the points met. */
export function longResult(pointsMet: boolean[], marks: number) {
  const awarded = Math.min(marks, pointsMet.filter(Boolean).length);
  return { awarded, verdict: awarded >= marks ? ("correct" as const) : ("missed" as const) };
}

/**
 * Topic results from one written answer: one per topic it covers, right when every point of that topic was met.
 * A topic answered right here counts as an "explain" answer (the question's angle).
 */
export function topicCredit(points: MarkingPoint[], met: boolean[]): { topicId: string; correct: boolean }[] {
  const out = new Map<string, boolean>();
  points.forEach((p, i) => out.set(p.topicId, (out.get(p.topicId) ?? true) && !!met[i]));
  return [...out].map(([topicId, correct]) => ({ topicId, correct }));
}

/** "Correct", "Partly correct" or "Not correct", with the marks. */
export function longLabel(awarded: number, marks: number): string {
  const word = awarded >= marks ? "Correct" : awarded > 0 ? "Partly correct" : "Not correct";
  return `${word} · ${awarded} of ${marks} marks`;
}
