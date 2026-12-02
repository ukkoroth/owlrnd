import { rules } from "@/config/rules";
import type { Strength } from "./topicStrength";

/**
 * The missing piece (owner, 2026-12-02; rules.missingPiece). After each marked exam, which topics are worth asking
 * the AI about: a topic that keeps slipping with misses spread over more than one exam, so a repeated mistake is
 * possible. Plain rules only; the AI decides whether the misses really share one mistake.
 */
export type MissingPieceOptions = {
  enabled: boolean;
  warmupExams: number;
  window: number;
  minMisses: number;
  minMissExams: number;
  cooldownExams: number;
};

export type TopicAnswers = {
  topicId: string;
  strength: Strength;
  revisionOnly: boolean;
  /** The topic's answers, oldest first, in paper order within an exam. */
  answers: { examNumber: number; correct: boolean }[];
};

export type CheckInput = {
  /** The exam just marked (its number in the track). */
  examNumber: number;
  /** An open missing piece on the track: no new one until it clears. */
  hasActive: boolean;
  topics: TopicAnswers[];
  /** Per topic, the exam number of its last check (any outcome). */
  lastChecked: Map<string, number>;
};

/** The misses among a topic's last `window` answers. */
export function recentMisses(t: TopicAnswers, window: number = rules.missingPiece.window) {
  return t.answers.slice(-window).filter((a) => !a.correct);
}

/** Topics to check after this exam, most misses first. Empty when nothing qualifies. */
export function topicsToCheck(input: CheckInput, opts: MissingPieceOptions = rules.missingPiece): string[] {
  if (!opts.enabled || input.hasActive || input.examNumber < opts.warmupExams) return [];
  return input.topics
    .filter((t) => {
      if (t.revisionOnly || t.strength === "strong") return false;
      const misses = recentMisses(t, opts.window);
      if (misses.length < opts.minMisses) return false;
      if (new Set(misses.map((m) => m.examNumber)).size < opts.minMissExams) return false;
      // Only right after a fresh miss: the newest exam must have missed this topic.
      if (!misses.some((m) => m.examNumber === input.examNumber)) return false;
      const last = input.lastChecked.get(t.topicId);
      return last === undefined || input.examNumber - last >= opts.cooldownExams;
    })
    .sort((a, b) => recentMisses(b, opts.window).length - recentMisses(a, opts.window).length)
    .map((t) => t.topicId);
}

/** An open missing piece clears once its topic is strong (topic strength, rules §4). */
export const pieceCleared = (strength: Strength) => strength === "strong";

// ── The learner's lesson (owner, 2026-12-02): four steps; the next exam opens when all four checks are right ──

export type CheckQuestion = { question: string; options: string[]; answer: number; why: string[] };
export type CheckSlot = { about: string; variants: CheckQuestion[] };
export type PieceLesson = {
  /** One or two sentences to the learner, on the track card. */
  cardNote: string;
  /** Step 1: the idea, the explanation in three points. */
  title: string;
  lead: string;
  points: string[];
  /** Step 2: the key idea, shown with the picture. */
  keyIdea: { title: string; lead: string };
  /** Step 3: four ideas to check, each with replacement questions for a miss. */
  checks: CheckSlot[];
};
/** Per slot: which question it is on, whether it's right, misses so far, and `spent` after a miss (that question can't be answered again). */
export type CheckState = { slots: { v: number; done: boolean; misses: number; spent?: boolean; chose?: number }[] };

export const LESSON_CHECKS = 4;

/** Options differ. Case counts: "f" and "F" are different symbols (focal length, focus). */
export const distinctOptions = (q: Pick<CheckQuestion, "options">) => new Set(q.options.map((o) => o.trim())).size === q.options.length;

/** A question that can be shown: four distinct options, a reason for each, one right answer among them. */
export const usableQuestion = (q: CheckQuestion) => q.options.length === 4 && q.why.length === 4 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer <= 3 && distinctOptions(q);

/** The lesson's problems, empty when it can be shown (the AI's reply is checked before use). */
export function lessonProblems(l: PieceLesson): string[] {
  const out: string[] = [];
  if (!l.title.trim() || !l.lead.trim() || !l.cardNote.trim()) out.push("missing text");
  if (l.points.filter((p) => p.trim()).length < 3) out.push("needs three points");
  if (!l.keyIdea.title.trim()) out.push("missing key idea");
  if (l.checks.length !== LESSON_CHECKS) out.push(`needs ${LESSON_CHECKS} checks`);
  l.checks.forEach((c, i) => {
    if (c.variants.length < 2) out.push(`check ${i + 1} needs at least two questions`);
    for (const q of c.variants) {
      if (q.options.length !== 4 || q.why.length !== 4) out.push(`check ${i + 1}: four options, each with a reason`);
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) out.push(`check ${i + 1}: answer out of range`);
      if (!distinctOptions(q)) out.push(`check ${i + 1}: repeated option`);
    }
  });
  return out;
}

export const initialCheckState = (l: PieceLesson): CheckState => ({ slots: l.checks.map(() => ({ v: 0, done: false, misses: 0 })) });

/** The question a slot shows now: a miss moves on to the next one, round again after the last. */
export function currentQuestion(l: PieceLesson, s: CheckState, slot: number): CheckQuestion {
  const c = l.checks[slot]!;
  return c.variants[s.slots[slot]!.v % c.variants.length]!;
}

export type CheckAnswer = { state: CheckState; correct: boolean; why: string; rightIndex: number };

/** Answers a slot's current question. A slot already done, a missed question (ask for the next one), or a choice out of range changes nothing. */
export function answerCheck(l: PieceLesson, s: CheckState, slot: number, choice: number): CheckAnswer | null {
  const cur = s.slots[slot];
  if (!cur || cur.done || cur.spent || !Number.isInteger(choice) || choice < 0 || choice > 3) return null;
  const q = currentQuestion(l, s, slot);
  const correct = choice === q.answer;
  const slots = s.slots.map((x, i) => (i === slot ? { ...x, done: correct, misses: x.misses + (correct ? 0 : 1), spent: !correct, chose: choice } : x));
  return { state: { slots }, correct, why: q.why[choice] ?? "", rightIndex: q.answer };
}

/** After a miss: the slot shows a new question on the same idea. */
export function nextQuestion(s: CheckState, slot: number): CheckState {
  return { slots: s.slots.map((x, i) => (i === slot && !x.done && x.spent ? { ...x, v: x.v + 1, spent: false, chose: undefined } : x)) };
}

export const checksPassed = (s: CheckState) => s.slots.length > 0 && s.slots.every((x) => x.done);

/** Whether the next exam waits for the lesson: written, not passed, not unlocked by the parent, still open. */
export const pieceGates = (p: { status: string; lesson: unknown; passedAt: Date | null; unlockedAt: Date | null }) =>
  p.status === "active" && !!p.lesson && !p.passedAt && !p.unlockedAt;
