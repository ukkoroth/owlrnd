import { rules } from "@/config/rules";
import { assignTypes, type PlanSlot } from "./examPlan";
import { usableQuestion, type CheckQuestion } from "./missingPiece";
import type { Strength } from "./topicStrength";

/**
 * Learn first (owner, 2026-12-30; docs/plan-learn-first.md): for a chapter not taught in class yet. The track's topics
 * are taught a part at a time (short lessons, each with two quick checks), and an easier exam on what has been taught
 * follows each part. It aims for a basic to average understanding, not full marks: it ends at the "Basics done" goal,
 * and normal exams start once the chapter has been taught in class. After the last part come "bridge" exams (owner,
 * 2027-01-02), mostly answers from memory and a level below normal exams; the goal counts only those.
 */

/** `null`: an ordinary track. "learning": lessons and easier exams. "basics_done": waits for class. "taught": normal again. */
export type LearnState = "learning" | "basics_done" | "taught";
export const learningNow = (s: LearnState | null | undefined) => s === "learning" || s === "basics_done";

/** Whether lessons can start: on any running track not learning now, also after they were stopped (owner, 2026-12-31). */
export const canLearnFirst = (t: { status: string; learnState: LearnState | null; sampleKey: string | null }) =>
  canHaveLessons(t) && !learningNow(t.learnState);
/** A running track of the learner's own: a sample track's questions are written in advance, so it has no lessons. */
export const canHaveLessons = (t: { status: string; sampleKey: string | null }) => rules.learnFirst.enabled && t.status === "active" && !t.sampleKey;

/** A round on the weakest topics (owner, 2026-12-31), while it is on: which topics. `unlocked`: a parent opened its exam without the lessons. */
export type LearnFocus = { topicIds: string[]; unlocked?: boolean };

export type ChoiceTopic = {
  id: string;
  strength: Strength;
  revisionOnly: boolean;
  answered: number;
  /** Its last answers (rules.topicStrength.window). */
  recent: { right: number; of: number };
  /** Taught in the round just finished, with no normal exam since. */
  justTaught: boolean;
};
/**
 * What switching to a track with lessons teaches. "resume": on where the lessons were stopped. "weak": lessons on the weakest topics.
 * "whole": the whole chapter, from the start or where it stopped. "none": nothing left to teach.
 */
export type LearnChoice =
  | { kind: "resume" }
  | { kind: "weak"; topicIds: string[]; /** Weak topics left for later rounds. */ more: number; /** The whole chapter can be chosen instead. */ whole: boolean }
  | { kind: "whole"; /** There is progress, and no topic is weak now. */ noneWeak: boolean }
  | { kind: "none" };

/**
 * Picks by progress (owner, 2026-12-31). `stopped`: lessons were ended by hand and no normal exam has been marked since,
 * so it may have been a slip. `chapterDone`: every topic has been through the chapter's lessons and the basics were done.
 */
export function learnChoice(i: { stopped: boolean; chapterDone: boolean; normalExams: number; topics: ChoiceTopic[] }): LearnChoice {
  if (i.stopped) return { kind: "resume" };
  const { afterExams, askedShare, topics: atATime } = rules.learnFirst.weak;
  const active = i.topics.filter((t) => !t.revisionOnly);
  const enough = i.chapterDone || (i.normalExams >= afterExams && active.filter((t) => t.answered > 0).length >= active.length * askedShare);
  if (!enough) return { kind: "whole", noneWeak: false };
  const share = (t: ChoiceTopic) => (t.recent.of ? t.recent.right / t.recent.of : 0);
  // The sort is stable: ties stay in track order.
  const weak = active.filter((t) => t.strength === "needs_work").sort((a, b) => Number(a.justTaught) - Number(b.justTaught) || share(a) - share(b));
  if (weak.length) return { kind: "weak", topicIds: weak.slice(0, atATime).map((t) => t.id), more: Math.max(0, weak.length - atATime), whole: !i.chapterDone };
  return i.chapterDone ? { kind: "none" } : { kind: "whole", noneWeak: true };
}

export type LessonCheck = {
  /** 2–4 words: what it checks. */
  about: string;
  first: CheckQuestion;
  /** Asked after a miss, with the simpler explanation. */
  retry: CheckQuestion;
};
export type TopicLesson = {
  /** The main idea, one sentence. */
  idea: string;
  /** Two or three short paragraphs. */
  explain: string[];
  /** An everyday example. */
  example: string;
  /** Three things to remember. */
  remember: string[];
  /** The same idea again, more simply, shown after a missed check. */
  simpler: string;
  checks: LessonCheck[];
};
/** Per check, the options chosen: one, or two after a first miss. */
export type LessonState = { answers: number[][] };

// ── Parts ──────────────────────────────────────────────────────────────────

/** Sizes of the parts for `n` topics: at most `perPart` each, as even as possible (10 topics: 3, 3, 2, 2). */
export function partSizes(n: number, perPart: number = rules.learnFirst.topicsPerPart): number[] {
  if (n <= 0) return [];
  const parts = Math.ceil(n / perPart);
  return Array.from({ length: parts }, (_, i) => Math.floor(n / parts) + (i < n % parts ? 1 : 0));
}

/** The part of each of `n` topics in track order, numbered from `firstPart`. */
export const assignParts = (n: number, firstPart = 1): number[] => partSizes(n).flatMap((size, i) => Array.from({ length: size }, () => firstPart + i));

// ── A lesson's checks ──────────────────────────────────────────────────────

/** The lesson's problems, empty when it can be shown (the AI's reply is checked before use). */
export function topicLessonProblems(l: TopicLesson): string[] {
  const out: string[] = [];
  const r = rules.learnFirst;
  if (!l.idea.trim() || !l.example.trim() || !l.simpler.trim()) out.push("the idea, the example and the simpler explanation are all needed");
  if (l.explain.length < 1 || l.explain.length > 3 || l.explain.some((p) => !p.trim())) out.push("give 2 or 3 short paragraphs");
  if (l.explain.join(" ").length > r.maxExplain) out.push(`the explanation must be at most ${r.maxExplain} characters in all`);
  if (l.remember.length !== 3 || l.remember.some((p) => !p.trim())) out.push("give exactly 3 things to remember");
  if (l.checks.length !== r.checksPerTopic) out.push(`give exactly ${r.checksPerTopic} checks`);
  l.checks.forEach((c, i) => {
    for (const [name, q] of [["first", c.first], ["retry", c.retry]] as const)
      if (!q.question.trim() || !usableQuestion(q)) out.push(`check ${i + 1}, ${name} question: four different options, a reason for each and one right answer (0-3)`);
  });
  return out;
}

export const initialLessonState = (l: Pick<TopicLesson, "checks">): LessonState => ({ answers: l.checks.map(() => []) });

const questionAt = (c: LessonCheck, i: number) => (i === 0 ? c.first : c.retry);

/** A check is over once it is answered right, or missed twice: then the learner moves on. */
export function checkOver(c: LessonCheck, answers: number[]): boolean {
  return answers.length >= 2 || answers.some((a, i) => a === questionAt(c, i).answer);
}
export const lessonOver = (l: TopicLesson, s: LessonState) => l.checks.every((c, i) => checkOver(c, s.answers[i] ?? []));

/** Answers a check's current question; null when it is over or the choice isn't one of the options. */
export function answerLesson(l: TopicLesson, s: LessonState, slot: number, choice: number): LessonState | null {
  const c = l.checks[slot];
  if (!c || !Number.isInteger(choice) || choice < 0 || choice > 3 || checkOver(c, s.answers[slot] ?? [])) return null;
  return { answers: l.checks.map((_, i) => (i === slot ? [...(s.answers[i] ?? []), choice] : (s.answers[i] ?? []))) };
}

/** A question as the learner sees it: the right option and the reason only once answered. */
export type AskedQuestion = { question: string; options: string[]; result: { chose: number; rightIndex: number; why: string } | null };
export type LessonCheckView = { about: string; asked: AskedQuestion[]; over: boolean; missedFirst: boolean };

export function checkView(c: LessonCheck, answers: number[]): LessonCheckView {
  const over = checkOver(c, answers);
  const asked = answers.map((chose, i): AskedQuestion => {
    const q = questionAt(c, i);
    return { question: q.question, options: q.options, result: { chose, rightIndex: q.answer, why: q.why[chose] ?? "" } };
  });
  if (!over) {
    const q = questionAt(c, answers.length);
    asked.push({ question: q.question, options: q.options, result: null });
  }
  return { about: c.about, asked, over, missedFirst: answers.length > 0 && answers[0] !== c.first.answer };
}

// ── The easier exams ───────────────────────────────────────────────────────

/** A topic taught in an earlier part. `right`: answered right in one of these exams already. */
export type TaughtTopic = { key: string; right: boolean; answered: number };

/**
 * The exam after a part: most questions on the part's own topics, the rest on earlier ones, those not answered right
 * yet first. After the last part's exam `fresh` is empty: practice over everything, topics still to get right first.
 * About half multiple choice, all a step easier than usual; a bridge exam is mostly short answers, a level below normal.
 */
export function learnExamPlan(fresh: string[], earlier: TaughtTopic[], bridge = false, total: number = rules.learnFirst.questions): PlanSlot[] {
  const r = rules.learnFirst;
  const opts = { total, mcqShare: bridge ? r.bridge.multipleChoiceShare : r.multipleChoiceShare, newShare: r.newPartShare };
  const level = bridge ? { minDifficulty: r.bridge.minDifficulty, maxDifficulty: r.bridge.maxDifficulty } : { easier: true };
  if (!fresh.length && !earlier.length) return [];
  const old = [...earlier].sort((a, b) => Number(a.right) - Number(b.right) || a.answered - b.answered).map((t) => t.key);
  const onNew = !fresh.length ? 0 : !old.length ? opts.total : Math.max(fresh.length, Math.round(opts.total * opts.newShare));
  const order = Array.from({ length: opts.total }, (_, i) => (i < onNew ? fresh[i % fresh.length]! : old[(i - onNew) % old.length]!));
  const types = assignTypes(order.length, opts.mcqShare);
  return order
    .map((topicKey, i): PlanSlot => ({ topicKey, type: types[i]!, ...level, angle: types[i] === "multiple_choice" ? "recognise" : "recall" }))
    .sort((a, b) => Number(a.type !== "multiple_choice") - Number(b.type !== "multiple_choice"));
}

// ── The "Basics done" goal ─────────────────────────────────────────────────

export type LearnGoal = { goodExams: number; topicsRight: number; topicsTotal: number };

/**
 * The learner's days with a good bridge exam (owner, 2027-01-02): the score, and enough of the answers from memory. Two
 * good exams on one day count once: what is still there on another day has been learned.
 */
export function goodDays(list: { day: string; score: number; shorts: number; shortsRight: number }[]): string[] {
  const { threshold, shortShare } = rules.learnFirst.goal;
  return [...new Set(list.filter((e) => e.score >= threshold && e.shortsRight >= e.shorts * shortShare).map((e) => e.day))].sort();
}

/** Good exams on two days (`goodExams` counts the days), and every topic answered right at least once. */
export const basicsDone = (g: LearnGoal, goal: { exams: number } = rules.learnFirst.goal) => g.topicsTotal > 0 && g.goodExams >= goal.exams && g.topicsRight >= g.topicsTotal;

export const learnGoalLabel = () => `score ${rules.learnFirst.goal.threshold} / 10 or more on ${rules.learnFirst.goal.exams} different days with at least half the typed answers right, and answer every topic right at least once`;
export const learnGoalStatus = (g: LearnGoal) =>
  `${Math.min(g.goodExams, rules.learnFirst.goal.exams)} of ${rules.learnFirst.goal.exams} good days · ${g.topicsRight} of ${g.topicsTotal} ${g.topicsTotal === 1 ? "topic" : "topics"} right`;
