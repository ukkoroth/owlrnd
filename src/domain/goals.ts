import { rules } from "@/config/rules";
import type { Strength } from "./topicStrength";

/**
 * Rules §3: progress counts consecutive qualifying exams in the track, newest backwards, and resets to 0 on an
 * exam below X.
 */
export function goalProgress(scoresOldestFirst: number[], threshold: number): number {
  let run = 0;
  for (let i = scoresOldestFirst.length - 1; i >= 0 && scoresOldestFirst[i]! >= threshold; i--) run++;
  return run;
}

export type CoverageMode = "all_strong" | "all_tested" | "off" | "all_mastered";
/**
 * The scores the run is counted from, oldest first. A Level up exam below the goal's score is left out (owner, 2027-01-02):
 * it is mostly on the weakest topics, so it says nothing new about the rest. One at the score or above counts as usual.
 */
export const runScores = <T extends { score: number | null; endGame: boolean }>(examsOldestFirst: T[], threshold: number): T[] => examsOldestFirst.filter((e) => !e.endGame || (e.score ?? 0) >= threshold);

/** `mastered`: strong and answered right at every required angle (domain/angles.ts, owner 2026-12-11). */
export type CoverageTopic = { strength: Strength; revisionOnly: boolean; mastered?: boolean };

/** A track's coverage rule: its own (tracks.goal_coverage, set on tracks created from 2026-12-11), else the default. */
export const coverageOf = (track: { goalCoverage?: CoverageMode | null }): CoverageMode => track.goalCoverage ?? rules.goal.coverage;

/** Only the track's active topics count; after a restart (2j) the earlier topics are revision. */
const activeTopics = (topics: CoverageTopic[]) => topics.filter((t) => !t.revisionOnly);

/**
 * How many active topics are strong, out of how many (for "10 of 12 topics strong"). Under "all_mastered", `strong`
 * counts mastered topics ("7 of 12 topics mastered").
 */
export function topicCoverage(topics: CoverageTopic[], mode: CoverageMode = rules.goal.coverage): { strong: number; total: number } {
  const active = activeTopics(topics);
  const done = (t: CoverageTopic) => (mode === "all_mastered" ? !!t.mastered : t.strength === "strong");
  return { strong: active.filter(done).length, total: active.length };
}

/**
 * 0.2 coverage (rules §3): every active topic strong ("all_strong"), or none untested and none needing work
 * ("all_tested"; the same as all_strong under today's strength rules, §4), or not required ("off", 0.1).
 */
export function coverageMet(topics: CoverageTopic[], mode: CoverageMode = rules.goal.coverage): boolean {
  if (mode === "off") return true;
  const active = activeTopics(topics);
  if (mode === "all_tested") return active.every((t) => t.strength !== "not_tested" && t.strength !== "needs_work");
  if (mode === "all_mastered") return active.every((t) => !!t.mastered);
  return active.every((t) => t.strength === "strong");
}

/** The goal is reached when the score run is complete and the topics are covered. */
export function goalReached(progress: number, runLength: number, covered = true): boolean {
  return progress >= runLength && covered;
}

/**
 * The end-game (owner, 2027-01-02): the last exams before the goal. Every active topic is covered (mastered, or strong
 * on older tracks) and the run has at least one good exam, but not all of them. A score below the goal's ends it: the run
 * is back at 0. Only the name changes; the exams are written as usual. Not to be confused with the short papers on the
 * last few topics (domain/endGame.ts), which were called end-game before and are "Level up" on screen.
 */
export const inEndGame = (goal: { progress: number; runLength: number; covered: boolean }) => goal.covered && goal.progress >= 1 && goal.progress < goal.runLength;
