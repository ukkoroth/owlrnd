import { rules } from "@/config/rules";
import { typeForAngle, type Angle } from "./angles";
import { normaliseShortAnswer } from "./scoring";
import { sameWording } from "./flashcards";

/**
 * The preloaded question bank for the mobile app (owner, 2026-12-22). One file per chapter in src/content/catalogue,
 * written ahead and shared by every learner. A chapter plays the part a track plays on the web: its own exams, topics
 * and goal. Questions are original: textbooks are used as reference only, and no wording is copied from them.
 */
export type CatalogueQuestion = {
  /** Never reused or renumbered once live: learners' history points at it. */
  id: string;
  angle: Exclude<Angle, "picture">;
  type: "multiple_choice" | "short";
  difficulty: number;
  /** Questions sharing a group ask the same idea in other words: a missed one comes back as another of its group. */
  group: string;
  prompt: string;
  /** Multiple choice: 4 options. Left out for assertion_reason, whose options are always ASSERTION_OPTIONS. */
  options?: string[];
  correctIndex?: number;
  /** Short answers: the expected answer, and other forms that are marked right without asking the AI. */
  answer?: string;
  accept?: string[];
  explanation: string;
};
export type CatalogueCard = { id: string; front: string; answer: string; explanation: string };
export type CatalogueTopic = { key: string; name: string; questions: CatalogueQuestion[]; cards: CatalogueCard[] };
export type CatalogueChapter = {
  id: string;
  board: "cbse";
  classLevel: number;
  subject: "mathematics" | "science" | "social_science";
  number: number;
  title: string;
  topics: CatalogueTopic[];
};

export const ASSERTION_OPTIONS = [
  "Both A and R are true, and R is the correct explanation of A.",
  "Both A and R are true, but R is not the correct explanation of A.",
  "A is true, but R is false.",
  "A is false, but R is true.",
];

export const optionsOf = (q: CatalogueQuestion): string[] => (q.angle === "assertion_reason" ? ASSERTION_OPTIONS : (q.options ?? []));

/** What every topic must hold, so papers can climb the angle ladder and rarely repeat. */
export const TOPIC_MINIMUM: Record<CatalogueQuestion["angle"], number> = { recognise: 2, recall: 4, apply: 4, explain: 3, exception: 2, assertion_reason: 1 };
export const CARDS_PER_TOPIC = 5;

const LIMITS = { prompt: 320, option: 90, answer: 160, explanation: 300, topicName: 48 };

/** Problems with a chapter file; empty when it can go live. */
export function validateChapter(c: CatalogueChapter): string[] {
  const errors: string[] = [];
  if (c.id !== `${c.board}-${c.classLevel}-${c.subject}-${c.number}`) errors.push(`id ${c.id} doesn't match its board, class, subject and number.`);
  if (c.topics.length < 3 || c.topics.length > rules.track.maxTopics) errors.push(`${c.topics.length} topics; expected 3–${rules.track.maxTopics}.`);
  const ids = new Set<string>();
  const prompts: { id: string; prompt: string }[] = [];
  const unique = (id: string) => (ids.has(id) ? errors.push(`${id}: used twice.`) : ids.add(id));
  for (const t of c.topics) {
    if (!/^[a-z0-9_]+$/.test(t.key)) errors.push(`topic key "${t.key}" must be lower case letters, digits and _.`);
    if (!t.name.trim() || t.name.length > LIMITS.topicName) errors.push(`${t.key}: the name must be 1–${LIMITS.topicName} characters.`);
    unique(`topic:${t.key}`);
    for (const [angle, min] of Object.entries(TOPIC_MINIMUM)) {
      const n = t.questions.filter((q) => q.angle === angle).length;
      if (n < min) errors.push(`${t.key}: ${n} ${angle} questions, needs ${min}.`);
    }
    for (const type of ["multiple_choice", "short"]) if (t.questions.filter((q) => q.angle === "apply" && q.type === type).length < 2) errors.push(`${t.key}: needs 2 apply questions as ${type}.`);
    for (const angle of rules.mastery.requiredAngles) {
      if (t.questions.filter((q) => q.angle === angle && q.difficulty >= rules.mastery.minDifficulty).length < 2) errors.push(`${t.key}: needs 2 ${angle} questions of difficulty ${rules.mastery.minDifficulty}+.`);
    }
    for (const q of t.questions) {
      unique(q.id);
      const bad = (m: string) => errors.push(`${q.id}: ${m}`);
      if (!q.id.startsWith(`${t.key}-`)) bad(`id must start with "${t.key}-".`);
      if (!q.group) bad("no group.");
      if (!(q.angle in TOPIC_MINIMUM)) bad(`unknown angle ${q.angle}.`);
      else if (typeForAngle(q.angle, q.type) !== q.type) bad(`${q.angle} can't be ${q.type}.`);
      if (!Number.isInteger(q.difficulty) || q.difficulty < 1 || q.difficulty > 5) bad("difficulty must be 1–5.");
      if (!q.prompt?.trim() || q.prompt.length > LIMITS.prompt) bad(`the prompt must be 1–${LIMITS.prompt} characters.`);
      if (!q.explanation?.trim() || q.explanation.length > LIMITS.explanation) bad(`the explanation must be 1–${LIMITS.explanation} characters.`);
      if (/\boption [a-d1-4]\b|\b(all|none) of the above\b/i.test(`${q.explanation} ${(q.options ?? []).join(" ")}`)) bad("don't name options by letter or use all/none of the above.");
      if (q.angle === "assertion_reason") {
        if (!/^Assertion \(A\): .+\nReason \(R\): .+$/.test(q.prompt)) bad('the prompt must be "Assertion (A): …\\nReason (R): …".');
        if (q.options) bad("leave options out.");
      }
      if (q.type === "multiple_choice") {
        const opts = optionsOf(q);
        if (opts.length !== 4) bad("needs 4 options.");
        if (new Set(opts.map((o) => o.trim().toLowerCase())).size !== opts.length) bad("two options are the same.");
        if (q.angle !== "assertion_reason" && opts.some((o) => !o.trim() || o.length > LIMITS.option)) bad(`options must be 1–${LIMITS.option} characters.`);
        if (q.correctIndex === undefined || q.correctIndex < 0 || q.correctIndex > 3) bad("correctIndex must be 0–3.");
        if (q.answer) bad("multiple choice has no answer field.");
      } else {
        if (!q.answer?.trim() || q.answer.length > LIMITS.answer) bad(`the answer must be 1–${LIMITS.answer} characters.`);
        if (q.options || q.correctIndex !== undefined) bad("a short answer has no options.");
        const a = normaliseShortAnswer(q.answer ?? "");
        if (q.angle === "recall" && a.length > 4 && normaliseShortAnswer(q.prompt).includes(a)) bad("the answer appears in the question.");
      }
      const twin = prompts.find((p) => sameWording(p.prompt, q.prompt));
      if (twin && q.angle !== "assertion_reason") bad(`nearly the same words as ${twin.id}.`);
      prompts.push({ id: q.id, prompt: q.prompt });
    }
    if (t.cards.length < CARDS_PER_TOPIC) errors.push(`${t.key}: ${t.cards.length} cards, needs ${CARDS_PER_TOPIC}.`);
    for (const k of t.cards) {
      unique(k.id);
      const F = rules.flashcards;
      if (!k.id.startsWith(`${t.key}-c`)) errors.push(`${k.id}: card ids start with "${t.key}-c".`);
      if (!k.front?.trim() || k.front.length > F.maxFront) errors.push(`${k.id}: front too long or empty.`);
      if (!k.answer?.trim() || k.answer.length > F.maxAnswer) errors.push(`${k.id}: answer too long or empty (max ${F.maxAnswer}).`);
      if (!k.explanation?.trim() || k.explanation.length > F.maxExplanation) errors.push(`${k.id}: explanation too long or empty.`);
    }
  }
  return errors;
}

/** Runs of `n` words a text shares with the textbook, so nothing is copied from it. */
export function copiedRuns(texts: { id: string; text: string }[], book: string, n = 9): string[] {
  const words = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ");
  const b = words(book);
  const runs = new Set(b.map((_, i) => b.slice(i, i + n).join(" ")));
  return texts.flatMap(({ id, text }) => {
    const w = words(text);
    for (let i = 0; i + n <= w.length; i++) {
      const run = w.slice(i, i + n).join(" ");
      if (runs.has(run)) return [`${id}: copies the book ("${run}").`];
    }
    return [];
  });
}
