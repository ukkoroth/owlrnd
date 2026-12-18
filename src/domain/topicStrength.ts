import { rules } from "@/config/rules";

export type Strength = "strong" | "needs_work" | "not_tested";

/**
 * Rules §4 plus the owner's decision (M5). Looks at the topic's last `window` answers (oldest first):
 * - strong: at least 80% right, with at least 3 answered;
 * - needs work: any miss, and not strong;
 * - not tested: nothing answered, or only 1–2 answered and all right (not enough evidence either way).
 */
export function strengthOf(resultsOldestFirst: boolean[]): Strength {
  const { window, minAnswered, strongShare } = rules.topicStrength;
  const recent = resultsOldestFirst.slice(-window);
  if (recent.length === 0) return "not_tested";
  const right = recent.filter(Boolean).length;
  if (recent.length >= minAnswered && right / recent.length >= strongShare) return "strong";
  if (right < recent.length) return "needs_work";
  return "not_tested";
}

/**
 * Strength with memory (owner, 2026-12-02): replays the topic's answers exam by exam (oldest first). A topic becomes
 * strong as in `strengthOf`; once strong it stays strong while at least `keepStrongShare` of its last `window`
 * answers are right (3 of 5), so a single miss no longer sends it back to needs work.
 */
export function strengthOverTime(examsOldestFirst: boolean[][]): Strength {
  const { window, minAnswered, keepStrongShare } = rules.topicStrength;
  const all: boolean[] = [];
  let strong = false;
  for (const exam of examsOldestFirst) {
    all.push(...exam);
    if (strong) {
      const recent = all.slice(-window);
      strong = recent.length >= minAnswered && recent.filter(Boolean).length / recent.length >= keepStrongShare - 1e-9;
    } else strong = strengthOf(all) === "strong";
  }
  return strong ? "strong" : strengthOf(all);
}

/**
 * How many right answers in a row a topic still needs to turn strong (0 when it is strong). The window slides, so
 * a topic at 3 of 5 can still need 2: the next right answer may push an older right one out (owner, 2026-12-18).
 */
export function rightAnswersToStrong(resultsOldestFirst: boolean[], isStrongNow: boolean): number {
  if (isStrongNow) return 0;
  const all = [...resultsOldestFirst];
  let n = 0;
  while (strengthOf(all) !== "strong") {
    all.push(true);
    n++;
  }
  return n;
}

/** The most right answers in a row any topic can need: from nothing, or from a window of misses. */
export function maxRightAnswersToStrong(): number {
  const { window, minAnswered, strongShare } = rules.topicStrength;
  return Math.max(minAnswered, Math.ceil(window * strongShare - 1e-9));
}

/** "4 of its last 5 questions right." in words, from the rule's settings (for learners). */
export function strongRuleWords(): string {
  const { window, strongShare } = rules.topicStrength;
  return `at least ${Math.ceil(window * strongShare - 1e-9)} of its last ${window} questions right.`;
}

/** "It stays strong until fewer than 3 of its last 5 are right." in words, from the rule's settings. */
export function keepStrongWords(): string {
  const { window, keepStrongShare } = rules.topicStrength;
  return `It stays strong until fewer than ${Math.ceil(window * keepStrongShare - 1e-9)} of its last ${window} are right.`;
}

export type TopicTally = { topicId: string; name: string; right: number; total: number };

/** 4.1e: this exam's Strengths and Needs work, per topic ("3 of 3", "1 of 2"). A strength is ≥ 80% in this exam. */
export function examTopicSummary(results: { topicId: string; name: string; correct: boolean }[]) {
  const tallies = new Map<string, TopicTally>();
  for (const r of results) {
    const t = tallies.get(r.topicId) ?? { topicId: r.topicId, name: r.name, right: 0, total: 0 };
    t.total++;
    if (r.correct) t.right++;
    tallies.set(r.topicId, t);
  }
  const all = [...tallies.values()];
  const isStrong = (t: TopicTally) => t.right / t.total >= rules.topicStrength.strongShare;
  return { strengths: all.filter(isStrong), needsWork: all.filter((t) => !isStrong(t)) };
}
