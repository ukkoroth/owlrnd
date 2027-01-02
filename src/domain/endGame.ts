import { rules } from "@/config/rules";
import { assignTypes } from "./examPlan";
import type { MixSlot, MixTopic } from "./examMix";

/**
 * End-game papers (owner, 2026-12-02; rules §4), called "Level up" on screen and in emails (owner, 2027-01-02). Near the end of a track the 10-question mix gives most of the paper
 * to the last few topics, the score drops below the goal and the run starts again. Instead, when only a few active
 * topics aren't strong (`maxTopicsLeft`) and at least `minStrongTopics` are, the next exam is a short paper:
 * `questionsPerTopicLeft` per topic left (at least `minWeakQuestions`) and `strongQuestions` repeats from strong topics (taken in turn by `rotation`,
 * e.g. the exam number, so different ones come back). Revision topics are left out of these papers.
 */
export type EndGameOptions = {
  enabled: boolean;
  minTopicsLeft: number;
  topicsLeftShare: number;
  minStrongTopics: number;
  questionsPerTopicLeft: number;
  minWeakQuestions: number;
  strongQuestions: number;
  coverage: typeof rules.goal.coverage;
};
const defaults = (): EndGameOptions => ({ ...rules.exam.endGame, coverage: rules.goal.coverage });

/** How many topics may be left for the end-game: grows with the track (10 or 12 topics: 2; 13 or 14: 3). */
export function maxTopicsLeft(activeTopics: number, opts: EndGameOptions = defaults()): number {
  return Math.max(opts.minTopicsLeft, Math.round(activeTopics * opts.topicsLeftShare));
}

export function isEndGame(active: MixTopic[], opts: EndGameOptions = defaults()): boolean {
  if (!opts.enabled || opts.coverage === "off") return false;
  const left = active.filter((t) => t.strength !== "strong").length;
  const strong = active.length - left;
  return left >= 1 && left <= maxTopicsLeft(active.length, opts) && strong >= opts.minStrongTopics;
}

/** The end-game paper's plan, or null when the track isn't in its end-game. Multiple choice first, as on every paper. */
export function endGamePlan(active: MixTopic[], rotation = 0, opts: EndGameOptions = defaults()): MixSlot[] | null {
  if (!isEndGame(active, opts)) return null;
  const left = active.filter((t) => t.strength !== "strong");
  const strong = active.filter((t) => t.strength === "strong");
  const order: { topic: MixTopic; focus: MixSlot["focus"] }[] = [];
  const onLeft = Math.max(opts.minWeakQuestions, left.length * opts.questionsPerTopicLeft);
  for (let i = 0; i < onLeft; i++) {
    const t = left[i % left.length]!;
    order.push({ topic: t, focus: t.strength });
  }
  const start = ((rotation % strong.length) + strong.length) % strong.length;
  for (let i = 0; i < opts.strongQuestions; i++) order.push({ topic: strong[(start + i) % strong.length]!, focus: "strong" });
  const types = assignTypes(order.length);
  const slots: MixSlot[] = order.map((o, i) => ({ topicKey: o.topic.key, type: types[i]!, focus: o.focus, harder: false }));
  const rank = { needs_work: 0, not_tested: 1, strong: 2, revision: 3 } as const;
  return slots.sort((a, b) => Number(a.type !== "multiple_choice") - Number(b.type !== "multiple_choice") || rank[a.focus] - rank[b.focus]);
}

export type ExamKind = "normal" | "easier" | "memory" | "checkpoint" | "level_up" | "end_game";

/** The type of a ready exam, for its button's icon. `learn`: an exam on lessons, after a part or from memory once all is taught. */
export function examKind(exam: { endGame: boolean; checkpoint?: boolean; last?: boolean; learn?: "easier" | "memory" | null }): ExamKind {
  if (exam.endGame) return "level_up";
  if (exam.checkpoint) return "checkpoint";
  if (exam.learn) return exam.learn;
  return exam.last ? "end_game" : "normal";
}

/**
 * The words on the button that opens a ready exam: "Start exam 7", "Start Level up" for an end-game paper,
 * "Start checkpoint" for a checkpoint (owner, 2026-12-12), or "Start end-game" for one of the last exams before the goal
 * (`last`: domain/goals.inEndGame; owner, 2027-01-02).
 */
export function examButtonLabel(exam: { number: number; started: boolean; endGame: boolean; checkpoint?: boolean; last?: boolean }): string {
  const verb = exam.started ? "Continue" : "Start";
  if (exam.endGame) return `${verb} Level up`;
  if (exam.checkpoint) return `${verb} checkpoint`;
  if (exam.last) return `${verb} end-game`;
  return `${verb} exam ${exam.number}`;
}
