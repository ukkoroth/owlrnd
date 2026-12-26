import { rules } from "@/config/rules";
import type { QuestionType } from "./examPlan";

/**
 * Question angles and topic mastery (owner, 2026-12-11; docs/plan-topic-mastery.md). An angle is what a question
 * asks of a fact; papers stay multiple choice and short answers, and the angle decides which.
 */
export type Angle = (typeof rules.angles.ladder)[number];
export const ANGLES: readonly Angle[] = rules.angles.ladder;

export const isAngle = (s: unknown): s is Angle => typeof s === "string" && (ANGLES as readonly string[]).includes(s);

/** Words for parents and learners ("Recall", "Assertion and reason"). */
export const ANGLE_NAMES: Record<Angle, string> = {
  recognise: "Recognise",
  recall: "Recall",
  apply: "Apply",
  explain: "Explain",
  exception: "Exception",
  assertion_reason: "Assertion and reason",
  picture: "Picture",
};

/** The type an angle is asked as; "apply" follows the type it was given (`fallback`). */
export function typeForAngle(angle: Angle, fallback: QuestionType): QuestionType {
  const t = rules.angles.type[angle];
  return t === "multiple_choice" || t === "short" ? t : fallback;
}

/** One marked answer on a topic, for the ladder and mastery. Questions written before angles have none. */
export type AngleResult = { angle: Angle | null; difficulty: number; correct: boolean };

const required = (): readonly Angle[] => rules.mastery.requiredAngles;

/**
 * The angles a topic has "done": answered right at least once. A required angle (recall, apply, explain) counts only
 * with a question of at least `rules.mastery.minDifficulty`, so easy questions alone never master a topic.
 */
export function doneAngles(results: AngleResult[]): Set<Angle> {
  const done = new Set<Angle>();
  for (const r of results) {
    if (!r.correct || !r.angle) continue;
    if (required().includes(r.angle) && r.difficulty < rules.mastery.minDifficulty) continue;
    done.add(r.angle);
  }
  return done;
}

/** Mastered: strong, and every required angle done. */
export function isMastered(strong: boolean, done: Set<Angle>): boolean {
  return strong && required().every((a) => done.has(a));
}

/** The required angles a topic still lacks, in ladder order (for "Not mastered yet: apply, explain"). */
export const missingAngles = (done: Set<Angle>): Angle[] => ANGLES.filter((a) => required().includes(a) && !done.has(a));

/** The ladder this track uses: without pictures, or before `picturesFromExam`, the picture angle is left out (always, on language tracks). */
export function ladderFor(examNumber: number, allowPictures = true): Angle[] {
  const pictures = allowPictures && rules.angles.pictures && examNumber >= rules.angles.picturesFromExam;
  return ANGLES.filter((a) => a !== "picture" || pictures);
}

/**
 * The next `n` angles for a topic: first the ladder's angles not done yet, in order; then (all done, or more slots
 * than angles left) the ladder again from `cycleFrom`, so strong topics get a varied mix. A topic with nothing done
 * yet starts at recognise; `startAt` 1 starts it at recall instead, so a first paper with one slot per topic still
 * mixes multiple choice and short answers.
 */
export function nextAngles(done: Set<Angle>, n: number, ladder: Angle[], cycleFrom = 0, startAt = 0): Angle[] {
  const out: Angle[] = [];
  let todo = ladder.filter((a) => !done.has(a));
  if (!done.size && startAt > 0 && todo.length > startAt) todo = [...todo.slice(startAt), ...todo.slice(0, startAt)];
  for (const a of todo) if (out.length < n) out.push(a);
  for (let i = 0; out.length < n; i++) out.push(ladder[(cycleFrom + i) % ladder.length]!);
  return out;
}

/**
 * Gives every slot of a paper its angle. The plan's question types are kept (so the paper keeps its share of multiple
 * choice, rules §4): each slot takes its topic's next angle that fits its type and isn't done yet or already on this
 * paper, then repeats cycle from exam to exam. Short slots climb recall → apply → explain; multiple-choice slots
 * recognise → apply → exception → assertion-reason → picture. A retry keeps the angle of the question it rewords.
 */
export function assignAngles<S extends { topicKey: string; type: QuestionType; angle?: Angle; retryOf?: string; retryAngle?: Angle | null }>(
  slots: S[],
  doneByTopic: Map<string, Set<Angle>>,
  examNumber: number,
  allowPictures = true,
): S[] {
  const ladder = ladderFor(examNumber, allowPictures);
  const fits = (a: Angle, t: QuestionType) => typeForAngle(a, t) === t;
  const onPaper = new Map<string, Set<Angle>>();
  for (const s of slots) {
    if (s.retryOf && s.retryAngle) {
      s.angle = s.retryAngle;
      s.type = typeForAngle(s.angle, s.type);
      continue;
    }
    const done = doneByTopic.get(s.topicKey) ?? new Set<Angle>();
    const used = onPaper.get(s.topicKey) ?? new Set<Angle>();
    const options = ladder.filter((a) => fits(a, s.type));
    const fresh = options.find((a) => !done.has(a) && !used.has(a));
    const notOnPaper = options.filter((a) => !used.has(a));
    const pool = notOnPaper.length ? notOnPaper : options;
    s.angle = fresh ?? pool[examNumber % pool.length]!;
    onPaper.set(s.topicKey, new Set([...used, s.angle]));
  }
  return slots;
}

/**
 * Whether a slot's question should be at least `minDifficulty`: a required angle, once the topic has been tried. With
 * `fast` (faster mastery, owner 2026-12-12) a required angle is always asked hard, so a right answer always counts.
 */
export const wantsHarder = (angle: Angle | undefined, done: Set<Angle> | undefined, fast = false) => !!angle && required().includes(angle) && (fast || !!done?.size);

/**
 * Faster mastery (owner, 2026-12-12; research "Faster track mastery"). The usual `assignAngles` keeps each slot's type,
 * and because types alternate along the paper a topic could keep getting only multiple choice, which never asks recall
 * or explain. Here the angle comes first:
 * - exam 1 keeps its types (half multiple choice) and asks the required angles that fit them: recall (short), apply;
 * - later, a slot on a topic still missing a required angle takes the next one (recall, apply, explain), and that angle
 *   sets the type; other slots follow the ladder as usual;
 * - multiple choice stays at least `mcqShare` of the paper: apply slots switch first, then slots on topics with nothing
 *   left to prove, then the last written slots become apply.
 * A retry keeps its angle.
 */
export function assignAnglesFast<S extends { topicKey: string; type: QuestionType; angle?: Angle; retryOf?: string; retryAngle?: Angle | null }>(
  slots: S[],
  doneByTopic: Map<string, Set<Angle>>,
  examNumber: number,
  mcqShare: number = rules.mastery.fast.minMultipleChoiceShare,
  allowPictures = true,
): S[] {
  const fits = (a: Angle, t: QuestionType) => typeForAngle(a, t) === t;
  const onPaper = new Map<string, Set<Angle>>();
  const note = (s: S, a: Angle) => onPaper.set(s.topicKey, new Set([...(onPaper.get(s.topicKey) ?? []), a]));
  const rest: S[] = [];
  for (const s of slots) {
    if (s.retryOf && s.retryAngle) {
      s.angle = s.retryAngle;
      s.type = typeForAngle(s.angle, s.type);
      note(s, s.angle);
      continue;
    }
    const done = doneByTopic.get(s.topicKey) ?? new Set<Angle>();
    const used = onPaper.get(s.topicKey) ?? new Set<Angle>();
    const missing = required().filter((a) => !done.has(a) && !used.has(a) && (examNumber > 1 || fits(a, s.type)));
    const a = missing[0];
    if (!a) {
      rest.push(s);
      continue;
    }
    s.angle = a;
    s.type = typeForAngle(a, s.type);
    note(s, a);
  }
  if (rest.length) {
    const seen = new Map(doneByTopic);
    for (const [k, used] of onPaper) seen.set(k, new Set([...(seen.get(k) ?? []), ...used]));
    assignAngles(rest, seen, examNumber, allowPictures);
    for (const s of rest) note(s, s.angle!);
  }
  // Keep enough multiple choice on the paper.
  const floor = Math.ceil(slots.length * mcqShare);
  const mcq = () => slots.filter((s) => s.type === "multiple_choice").length;
  const free = slots.filter((s) => !(s.retryOf && s.retryAngle));
  for (const s of free) if (mcq() < floor && s.type === "short" && s.angle === "apply") s.type = "multiple_choice";
  const ladder = ladderFor(examNumber, allowPictures);
  for (const s of free.filter((x) => rest.includes(x))) {
    if (mcq() >= floor || s.type !== "short") continue;
    const used = onPaper.get(s.topicKey) ?? new Set<Angle>();
    s.angle = ladder.find((a) => typeForAngle(a, "short") === "multiple_choice" && !used.has(a)) ?? "apply";
    s.type = "multiple_choice";
    note(s, s.angle);
  }
  for (const s of [...free].reverse()) {
    if (mcq() >= floor || s.type !== "short") continue;
    s.angle = "apply";
    s.type = "multiple_choice";
    note(s, "apply");
  }
  return slots;
}

/**
 * Angles for a pool top-up (owner, 2026-12-11). `gaps`: each active topic whose next angle (the first on the ladder it
 * hasn't done) has no unused question yet, so the top-up writes one. `assign` gives the rest of the batch angles:
 * each topic's next angles not done and not already in stock, then the ladder again; a retry keeps its angle.
 */
export function anglesForPoolWrite(done: Map<string, Set<Angle>>, stocked: Map<string, Set<Angle>>, examNumber: number, activeKeys: string[], fast = false, allowPictures = true) {
  const ladder = ladderFor(examNumber, allowPictures);
  const gaps: { topicKey: string; angle: Angle }[] = [];
  for (const key of activeKeys) {
    // Faster mastery (owner, 2026-12-12): a topic's next angle is the first required one it lacks.
    const next = (fast ? required().find((a) => !done.get(key)?.has(a)) : undefined) ?? ladder.find((a) => !done.get(key)?.has(a));
    if (next && !stocked.get(key)?.has(next)) gaps.push({ topicKey: key, angle: next });
  }
  const assign = <S extends { topicKey: string; type: QuestionType; angle?: Angle; retryOf?: string; retryAngle?: Angle | null }>(slots: S[]): S[] => {
    const covered = new Map<string, Set<Angle>>();
    for (const key of new Set([...done.keys(), ...stocked.keys()])) covered.set(key, new Set([...(done.get(key) ?? []), ...(stocked.get(key) ?? [])]));
    for (const s of slots) if (s.angle) covered.set(s.topicKey, new Set([...(covered.get(s.topicKey) ?? []), s.angle]));
    assignAngles(
      slots.filter((s) => !s.angle),
      covered,
      examNumber,
      allowPictures,
    );
    for (const s of slots) if (s.angle) s.type = typeForAngle(s.angle, s.type);
    return slots;
  };
  return { gaps, assign };
}
