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
