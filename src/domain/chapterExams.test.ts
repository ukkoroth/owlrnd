import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { copiedRuns, validateChapter, type CatalogueChapter } from "./catalogue";
import { chapterState, markByRule, normaliseBankAnswer, pickPaper, type ItemMark, type MarkedExam, type PaperItem } from "./chapterExams";
import { scoreOutOf10 } from "./scoring";

const dir = "src/content/catalogue";
const chapters = readdirSync(dir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as CatalogueChapter);
const chapter = chapters[0]!;

/** Sits `n` exams (or until the goal), answering each question right when `right` says so. */
function sit(c: CatalogueChapter, n: number, right: (q: PaperItem, exam: number) => boolean, seed = "s"): MarkedExam[] {
  const history: MarkedExam[] = [];
  for (let number = 1; number <= n && !chapterState(c, history).reached; number++) {
    const paper = pickPaper(c, history, number, seed);
    const marks: Record<string, ItemMark> = Object.fromEntries(paper.map((q) => [q.id, { correct: right(q, number), note: null, by: "rule" as const }]));
    history.push({ number, paper, marks, score: scoreOutOf10(paper.filter((q) => marks[q.id]!.correct).length, paper.length) });
  }
  return history;
}

describe("the question bank", () => {
  it("has the nine Class 8 chapters, and every file is valid", () => {
    expect(chapters).toHaveLength(9);
    for (const c of chapters) expect(validateChapter(c), c.id).toEqual([]);
  });
  it("finds wording copied from a book", () => {
    const book = "one two three four five six seven eight nine ten";
    expect(copiedRuns([{ id: "a", text: "So: two three four five six seven eight nine, ten!" }], book)).toHaveLength(1);
    expect(copiedRuns([{ id: "a", text: "two three four five other six seven eight nine ten" }], book)).toEqual([]);
  });
});

describe("pickPaper", () => {
  it("sets 10 different questions on a first exam, multiple choice first, over the chapter's topics", () => {
    for (const c of chapters) {
      const paper = pickPaper(c, [], 1, "s");
      expect(paper).toHaveLength(10);
      expect(new Set(paper.map((q) => q.id)).size).toBe(10);
      expect(new Set(paper.map((q) => q.topicKey)).size).toBe(Math.min(10, c.topics.length));
      const types = paper.map((q) => q.type);
      expect(types.lastIndexOf("multiple_choice")).toBeLessThan(types.indexOf("short"));
    }
  });
  it("is the same paper for the same learner, and another for someone else", () => {
    const ids = (seed: string) => pickPaper(chapter, [], 1, seed).map((q) => q.id);
    expect(ids("a")).toEqual(ids("a"));
    expect(ids("a")).not.toEqual(ids("b"));
  });
  it("keeps the right option right after shuffling, and assertion and reason in its usual order", () => {
    for (const c of chapters) {
      const bank = new Map(c.topics.flatMap((t) => t.questions).map((q) => [q.id, q]));
      for (const e of sit(c, 8, () => true))
        for (const q of e.paper) {
          const src = bank.get(q.id)!;
          if (q.angle === "assertion_reason") expect(q.correctOption).toBe(src.correctIndex);
          else if (q.type === "multiple_choice") expect(q.options[q.correctOption!]).toBe(src.options![src.correctIndex!]);
        }
    }
  });
  it("repeats an idea within 3 exams, or a question at all, only when the topic has nothing newer", () => {
    for (const c of chapters) {
      const history = sit(c, 12, (q, n) => (q.id.length + n) % 3 !== 0);
      const seen = new Set<string>();
      history.forEach((e, i) => {
        const idea = (q: { group: string }, topic: string) => `${topic}:${q.group}`;
        const recent = new Set(history.slice(Math.max(0, i - 3), i).flatMap((x) => x.paper.map((q) => idea(q, q.topicKey))));
        const here = new Set(e.paper.map((q) => idea(q, q.topicKey)));
        for (const q of e.paper) {
          const unseen = c.topics.find((t) => t.key === q.topicKey)!.questions.filter((x) => !seen.has(x.id) && !e.paper.some((p) => p.id === x.id));
          if (seen.has(q.id)) expect(unseen, `${c.id} exam ${e.number} ${q.id}`).toEqual([]);
          else if (recent.has(idea(q, q.topicKey))) expect(unseen.filter((x) => !recent.has(idea(x, q.topicKey)) && !here.has(idea(x, q.topicKey))), `${c.id} exam ${e.number} ${q.id}`).toEqual([]);
        }
        for (const q of e.paper) seen.add(q.id);
      });
    }
  });
  it("leans on the topics that need work", () => {
    const weak = chapter.topics[0]!.key;
    const history = sit(chapter, 3, (q) => q.topicKey !== weak);
    const paper = pickPaper(chapter, history, 4, "s");
    expect(paper.filter((q) => q.topicKey === weak).length).toBeGreaterThan(2);
  });
});

describe("the goal", () => {
  it("can be reached in every chapter: by a learner who is always right, and by one who misses 1 in 8", () => {
    for (const c of chapters) {
      const perfect = sit(c, 40, () => true);
      expect(chapterState(c, perfect).reached, c.id).toBe(true);
      expect(perfect.length, c.id).toBeLessThanOrEqual(12);
      let n = 0;
      const good = sit(c, 60, () => ++n % 8 !== 0);
      expect(chapterState(c, good).reached, c.id).toBe(true);
      expect(good.length, c.id).toBeLessThanOrEqual(30);
    }
  });
  it("still sets full papers when a chapter's questions run out", () => {
    for (const e of sit(chapter, 40, () => false)) expect(new Set(e.paper.map((q) => q.id)).size).toBe(10);
  });
});

describe("marking by rule", () => {
  const q = (answer: string, accept: string[] = []): PaperItem => ({ id: "x", topicKey: "t", type: "short", angle: "recall", difficulty: 3, group: "g", prompt: "", options: [], correctOption: null, answer, accept, explanation: "" });
  const mark = (item: PaperItem, text: string) => markByRule(item, { chosenOption: null, text });
  it("ignores case, spaces, articles and grouping commas, and reads typed powers", () => {
    expect(mark(q("The nucleus"), " nucleus. ")).toBe(true);
    expect(mark(q("1,00,000"), "100000")).toBe(true);
    expect(mark(q("3^4"), "3⁴")).toBe(true);
    expect(mark(q("2^-3"), "2^(−3)")).toBe(true);
    expect(mark(q("5 × 10^6"), "5 x 10^6")).toBe(true);
    expect(mark(q("12 cm", ["12"]), "12")).toBe(true);
  });
  it("never takes one value for another", () => {
    expect(mark(q("3^4"), "34")).not.toBe(true);
    expect(mark(q("2^-3"), "2^3")).not.toBe(true);
    expect(mark(q("-6"), "6")).toBe(false);
    expect(mark(q("2, 3"), "23")).not.toBe(true);
    expect(mark(q("1.5"), "15")).toBe(false);
  });
  it("marks blanks wrong and leaves other wording to the AI", () => {
    expect(mark(q("Nucleus"), "  ")).toBe(false);
    expect(mark(q("Nucleus"), "the control centre")).toBe(null);
    expect(normaliseBankAnswer("Micro-organisms")).toBe(normaliseBankAnswer("microorganisms"));
  });
});
