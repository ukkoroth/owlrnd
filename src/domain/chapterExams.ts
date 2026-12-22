import { rules } from "@/config/rules";
import { assignAnglesFast, doneAngles, isMastered, type Angle, type AngleResult } from "./angles";
import { optionsOf, type CatalogueChapter, type CatalogueQuestion } from "./catalogue";
import { endGamePlan } from "./endGame";
import { nextExamFocus, nextExamPlan, type MixSlot, type MixTopic } from "./examMix";
import { coverageMet, goalProgress, goalReached, trackCompletion } from "./goals";
import { maxRightAnswersToStrong, rightAnswersToStrong, strengthOverTime, type Strength } from "./topicStrength";

/**
 * Exams from the preloaded bank (mobile app, owner 2026-12-22). A chapter follows the web's track rules: the same mix,
 * angles, strength, mastery and goal (rules §3, §4). Only the source differs: questions are picked from the shared
 * bank, never written while the learner waits.
 */

/** A question as it was on the paper. Kept whole, so later edits to the bank never change a marked paper. */
export type PaperItem = {
  id: string;
  topicKey: string;
  type: "multiple_choice" | "short";
  angle: CatalogueQuestion["angle"];
  difficulty: number;
  group: string;
  prompt: string;
  options: string[];
  correctOption: number | null;
  answer: string | null;
  accept: string[];
  explanation: string;
};
export type ItemMark = { correct: boolean; note: string | null; by: "rule" | "ai" };

/** A marked exam, as history needs it. */
export type MarkedExam = { number: number; score: number; paper: PaperItem[]; marks: Record<string, ItemMark> };

export type TopicState = { key: string; name: string; strength: Strength; done: Set<Angle>; mastered: boolean; answered: number; progress: number };

/** Every topic's state after the given marked exams (oldest first). */
export function topicStates(chapter: CatalogueChapter, history: MarkedExam[]): TopicState[] {
  return chapter.topics.map((t) => {
    const perExam = history.map((e) => e.paper.filter((q) => q.topicKey === t.key).map((q) => ({ q, correct: !!e.marks[q.id]?.correct }))).filter((r) => r.length);
    const all = perExam.flat();
    const strength = strengthOverTime(perExam.map((r) => r.map((x) => x.correct)));
    const done = doneAngles(all.map((x): AngleResult => ({ angle: x.q.angle, difficulty: x.q.difficulty, correct: x.correct })));
    const left = rightAnswersToStrong(all.map((x) => x.correct), strength === "strong");
    return { key: t.key, name: t.name, strength, done, mastered: isMastered(strength === "strong", done), answered: all.length, progress: all.length ? Math.max(0, 1 - left / maxRightAnswersToStrong()) : 0 };
  });
}

export type ChapterState = { topics: TopicState[]; run: number; mastered: number; reached: boolean; completion: number };

/** Where a chapter stands: the goal is the web's default (8 or more, 3 in a row) with every topic mastered. */
export function chapterState(chapter: CatalogueChapter, history: MarkedExam[]): ChapterState {
  const topics = topicStates(chapter, history);
  const coverage = topics.map((t) => ({ strength: t.strength, mastered: t.mastered, revisionOnly: false }));
  const { defaultThreshold, defaultRunLength, newTrackCoverage } = rules.goal;
  const run = goalProgress(history.map((e) => e.score), defaultThreshold);
  const reached = goalReached(run, defaultRunLength, coverageMet(coverage, newTrackCoverage));
  return { topics, run, mastered: topics.filter((t) => t.mastered).length, reached, completion: trackCompletion({ progress: run, runLength: defaultRunLength, topics: coverage, reached }, newTrackCoverage) };
}

const mixTopics = (topics: TopicState[]): MixTopic[] => topics.map((t) => ({ key: t.key, name: t.name, strength: t.strength, answered: t.answered }));

function planFor(topics: TopicState[], number: number): { slots: MixSlot[]; endGame: boolean } {
  const mix = mixTopics(topics);
  const end = endGamePlan(mix, number);
  return { slots: end ?? nextExamPlan(mix), endGame: !!end };
}

/** How many questions the next exam has, and the sentence about it on the result. */
export function nextExamPreview(chapter: CatalogueChapter, history: MarkedExam[], number: number): { questions: number; focus: string } {
  const topics = topicStates(chapter, history);
  const { slots, endGame } = planFor(topics, number);
  // On a phone, naming the weak topics is enough: the rest of a chapter's topics would make it a list of everything.
  const named = !endGame && slots.some((s) => s.focus === "needs_work") ? slots.filter((s) => s.focus !== "not_tested") : slots;
  return { questions: slots.length, focus: nextExamFocus(number, named, mixTopics(topics), endGame) };
}

/** A small, stable hash (FNV-1a), so a paper's choices depend only on the learner, chapter and exam number. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/**
 * Picks the next paper. Each slot takes the best question left on its topic:
 * - one answered right never comes back while the topic has another; a missed one comes back as another of its group,
 *   and no idea returns within `rules.exam.repeatWindowExams` exams;
 * - then the slot's angle and type, a difficulty that counts towards mastery, and the difficulty wanted.
 * When a topic has run out of new questions, the ones seen longest ago return, missed ones first.
 */
export function pickPaper(chapter: CatalogueChapter, history: MarkedExam[], number: number, seed: string): PaperItem[] {
  const topics = topicStates(chapter, history);
  const { slots } = planFor(topics, number);
  assignAnglesFast(slots, new Map(topics.map((t) => [t.key, t.done])), number);

  const lastSeen = new Map<string, { exam: number; correct: boolean }>();
  const groupSeen = new Map<string, { exam: number; correct: boolean }>();
  for (const e of history)
    for (const q of e.paper) {
      const seen = { exam: e.number, correct: !!e.marks[q.id]?.correct };
      lastSeen.set(q.id, seen);
      groupSeen.set(`${q.topicKey}:${q.group}`, seen);
    }

  const taken = new Set<string>();
  const takenGroups = new Set<string>();
  const required = rules.mastery.requiredAngles as readonly Angle[];
  const paper: PaperItem[] = [];
  for (const slot of slots) {
    const topic = chapter.topics.find((t) => t.key === slot.topicKey)!;
    const wanted = slot.harder ? 5 : rules.mastery.minDifficulty;
    const cost = (q: CatalogueQuestion) => {
      const group = `${topic.key}:${q.group}`;
      const seen = lastSeen.get(q.id);
      const idea = groupSeen.get(group);
      let c = 0;
      if (takenGroups.has(group)) c += 4000;
      if (seen) c += 2000 + (seen.correct ? 500 : 0) - Math.min(400, (number - seen.exam) * 10);
      if (idea && number - idea.exam <= rules.exam.repeatWindowExams) c += 1000;
      else if (idea && !idea.correct && !seen) c -= 15;
      if (q.type !== slot.type) c += 100;
      if (q.angle !== slot.angle) c += 50;
      if (required.includes(q.angle) && q.difficulty < rules.mastery.minDifficulty) c += 20;
      return c + Math.abs(q.difficulty - wanted) * 2 + (hash(`${seed}:${number}:${q.id}`) % 1000) / 1000;
    };
    const best = topic.questions.filter((q) => !taken.has(q.id)).reduce<{ q: CatalogueQuestion; c: number } | null>((b, q) => {
      const c = cost(q);
      return !b || c < b.c ? { q, c } : b;
    }, null);
    if (!best) continue;
    taken.add(best.q.id);
    takenGroups.add(`${topic.key}:${best.q.group}`);
    paper.push(toItem(topic.key, best.q, `${seed}:${number}`));
  }
  return paper.sort((a, b) => Number(a.type === "short") - Number(b.type === "short"));
}

/** The question as printed, its options in an order of their own (assertion and reason keeps the usual order). */
function toItem(topicKey: string, q: CatalogueQuestion, seed: string): PaperItem {
  const options = optionsOf(q);
  const order = options.map((_, i) => i);
  if (q.angle !== "assertion_reason") order.sort((a, b) => hash(`${seed}:${q.id}:${a}`) - hash(`${seed}:${q.id}:${b}`));
  return {
    id: q.id,
    topicKey,
    type: q.type,
    angle: q.angle,
    difficulty: q.difficulty,
    group: q.group,
    prompt: q.prompt,
    options: q.type === "multiple_choice" ? order.map((i) => options[i]!) : [],
    correctOption: q.type === "multiple_choice" ? order.indexOf(q.correctIndex!) : null,
    answer: q.answer ?? null,
    accept: q.accept ?? [],
    explanation: q.explanation,
  };
}

const SUPERSCRIPT: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9", "⁻": "-" };

/**
 * A short answer as compared with the bank's: case, spaces and sentence punctuation don't matter, but every sign that
 * changes a value does (3^4 is not 34, -3 is not 3), which scoring.ts's looser comparison lets through.
 */
export function normaliseBankAnswer(s: string): string {
  return s
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => `^${[...m].map((c) => SUPERSCRIPT[c]).join("")}`)
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/^(the|an|a)\s+/, "")
    .replace(/[−–—]/g, "-")
    .replace(/(\d)\s*[x*]\s*(?=[\d(])/g, "$1×")
    .replace(/(\d),(?=\d)/g, "$1")
    .replace(/(\d)\s*[,;]\s+(?=[-\d])/g, "$1;") // a list, "2, 3", isn't 23
    // A hyphen between words is only spelling ("micro-organism"); before a digit it is a minus sign.
    .replace(/-(?=\s*\p{L})/gu, "")
    .replace(/\^\((-?\d+)\)/g, "^$1")
    .replace(/[^\p{L}\p{M}\p{N}.%°^√∛/×÷+=<>()₹;-]+/gu, "")
    .replace(/\.(?!\d)/g, "");
}

/** Marked by rule: true or false when certain, null when the AI should read it. */
export function markByRule(q: PaperItem, given: { chosenOption: number | null; text: string | null } | undefined): boolean | null {
  if (q.type === "multiple_choice") return given?.chosenOption != null && given.chosenOption === q.correctOption;
  const text = normaliseBankAnswer(given?.text ?? "");
  if (!text) return false;
  if ([q.answer ?? "", ...q.accept].some((a) => normaliseBankAnswer(a) === text)) return true;
  // A bare number against a bare number needs no reading.
  if (q.answer && [q.answer, given!.text!].every((a) => /^-?\d+(\.\d+)?$/.test(normaliseBankAnswer(a)))) return Number(normaliseBankAnswer(q.answer)) === Number(text);
  return null;
}
