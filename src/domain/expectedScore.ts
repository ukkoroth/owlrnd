import { rules } from "@/config/rules";

/**
 * Expected score (owner, 2027-01-02; rules §4a): an estimate of what the learner would get if the exam on this chapter
 * were now, so they can stop at a score they are happy with. It changes no exam, point or goal.
 */
export type GivenAnswer = { correct: boolean; /** Chosen from options, so it may have been guessed. */ multipleChoice: boolean };

/** One topic's share, 0 to 1, from its answers, oldest first. */
export function topicExpectation(answers: GivenAnswer[], r: typeof rules.expectedScore = rules.expectedScore): number {
  if (!answers.length) return r.unasked;
  const weight = (a: GivenAnswer) => (a.multipleChoice ? r.multipleChoiceWeight : 1);
  const recent = answers.slice(-r.window);
  const all = recent.reduce((n, a) => n + weight(a), 0);
  const right = recent.reduce((n, a) => n + (a.correct ? weight(a) : 0), 0);
  return (r.prior * r.priorWeight + right) / (r.priorWeight + all);
}

/** The average over the chapter's topics, in whole percent; null before anything has been answered. */
export function expectedPercent(topics: GivenAnswer[][]): number | null {
  if (!topics.some((t) => t.length)) return null;
  const share = topics.reduce((n, t) => n + topicExpectation(t), 0) / topics.length;
  return Math.round(Math.min(rules.expectedScore.max, share) * 100);
}

/** `change`: against the score before the last marked exam; null after the first one. */
export type ExpectedScore = { percent: number; change: number | null };

/** From each topic's answers with the exam they came from, oldest first. `lastExam`: the latest marked exam. */
export function expectedScore(topics: (GivenAnswer & { examId: string })[][], lastExam: string | null): ExpectedScore | null {
  const percent = expectedPercent(topics);
  if (percent === null) return null;
  const before = expectedPercent(topics.map((t) => t.filter((a) => a.examId !== lastExam)));
  return { percent, change: before === null ? null : percent - before };
}
