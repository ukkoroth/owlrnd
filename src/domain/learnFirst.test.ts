import { describe, expect, it } from "vitest";
import { learnChoice, type ChoiceTopic, answerLesson, assignParts, basicsDone, checkView, goodDays, initialLessonState, learnExamPlan, learnGoalStatus, lessonOver, partSizes, topicLessonProblems, type TopicLesson } from "./learnFirst";

const q = (question: string, answer: number) => ({ question, options: ["a", "b", "c", "d"], answer, why: ["w0", "w1", "w2", "w3"] });
const lesson = (over: Partial<TopicLesson> = {}): TopicLesson => ({
  idea: "Idea",
  explain: ["One.", "Two."],
  example: "Example",
  remember: ["1", "2", "3"],
  simpler: "Simpler",
  checks: [
    { about: "A", first: q("A1", 1), retry: q("A2", 2) },
    { about: "B", first: q("B1", 0), retry: q("B2", 3) },
  ],
  ...over,
});

describe("Learn first: parts", () => {
  it("splits topics into parts of at most three, as even as possible", () => {
    expect(partSizes(12)).toEqual([3, 3, 3, 3]);
    expect(partSizes(10)).toEqual([3, 3, 2, 2]);
    expect(partSizes(4)).toEqual([2, 2]);
    expect(partSizes(1)).toEqual([1]);
    expect(partSizes(0)).toEqual([]);
  });
  it("numbers later topics after the parts there are", () => {
    expect(assignParts(4)).toEqual([1, 1, 2, 2]);
    expect(assignParts(2, 5)).toEqual([5, 5]);
  });
});

describe("Learn first: a lesson's checks", () => {
  it("right first time ends the check; a miss brings one more question, then the learner moves on", () => {
    const l = lesson();
    let s = initialLessonState(l);
    s = answerLesson(l, s, 0, 1)!;
    expect(answerLesson(l, s, 0, 1)).toBeNull(); // over
    s = answerLesson(l, s, 1, 2)!;
    expect(lessonOver(l, s)).toBe(false);
    s = answerLesson(l, s, 1, 0)!; // wrong again: moves on all the same
    expect(lessonOver(l, s)).toBe(true);
    expect(answerLesson(l, s, 1, 3)).toBeNull();
  });
  it("refuses choices that aren't there", () => {
    const l = lesson();
    for (const [slot, choice] of [[0, 4], [0, -1], [0, 0.5], [2, 0]] as const) expect(answerLesson(l, initialLessonState(l), slot, choice)).toBeNull();
  });
  it("never sends the right option before the answer", () => {
    const c = lesson().checks[0]!;
    expect(checkView(c, []).asked).toEqual([{ question: "A1", options: ["a", "b", "c", "d"], result: null }]);
    const missed = checkView(c, [0]);
    expect(missed.asked[0]!.result).toEqual({ chose: 0, rightIndex: 1, why: "w0" });
    expect(missed.asked[1]!.result).toBeNull();
    expect(missed).toMatchObject({ over: false, missedFirst: true });
  });
  it("refuses a lesson the AI got wrong", () => {
    expect(topicLessonProblems(lesson())).toEqual([]);
    expect(topicLessonProblems(lesson({ remember: ["1"] }))).toHaveLength(1);
    expect(topicLessonProblems(lesson({ simpler: " " }))).toHaveLength(1);
    expect(topicLessonProblems(lesson({ explain: ["x".repeat(2000)] }))).toHaveLength(1);
    const same = { ...q("A1", 1), options: ["a", "a", "c", "d"] };
    expect(topicLessonProblems(lesson({ checks: [{ about: "A", first: same, retry: q("A2", 1) }, lesson().checks[1]!] }))).toHaveLength(1);
  });
});

describe("Learn first: the easier exam", () => {
  const count = (plan: { topicKey: string }[], keys: string[]) => plan.filter((s) => keys.includes(s.topicKey)).length;
  it("is half multiple choice, all easier, multiple choice first", () => {
    const plan = learnExamPlan(["a", "b", "c"], []);
    expect(plan).toHaveLength(10);
    expect(plan.every((s) => s.easier)).toBe(true);
    const mcq = plan.filter((s) => s.type === "multiple_choice").length;
    expect(mcq).toBe(5);
    expect(plan.slice(0, mcq).every((s) => s.type === "multiple_choice")).toBe(true);
    for (const k of ["a", "b", "c"]) expect(count(plan, [k])).toBeGreaterThanOrEqual(3);
  });
  it("puts most on the new part, and the rest on earlier topics not right yet first", () => {
    const plan = learnExamPlan(["d", "e"], [{ key: "a", right: true, answered: 3 }, { key: "b", right: false, answered: 3 }, { key: "c", right: true, answered: 4 }, { key: "x", right: false, answered: 0 }]);
    expect(count(plan, ["d", "e"])).toBe(6);
    expect(count(plan, ["b"])).toBe(1);
    expect(count(plan, ["x"])).toBe(1);
    expect(count(plan, ["a", "b", "c", "x"])).toBe(4);
  });
  it("reaches every topic still to get right when practising after the last part", () => {
    const earlier = Array.from({ length: 12 }, (_, i) => ({ key: `t${i}`, right: i > 2, answered: 2 }));
    const plan = learnExamPlan([], earlier);
    expect(plan).toHaveLength(10);
    for (const k of ["t0", "t1", "t2"]) expect(count(plan, [k])).toBe(1);
  });
});

describe("Learn first: the bridge exam (owner, 2027-01-02)", () => {
  it("is mostly short answers, at a level between easier and normal", () => {
    const plan = learnExamPlan(["a", "b", "c"], [], true);
    expect(plan).toHaveLength(10);
    expect(plan.filter((s) => s.type === "short")).toHaveLength(7);
    expect(plan.every((s) => !s.easier && s.minDifficulty === 2 && s.maxDifficulty === 3)).toBe(true);
  });
});

describe("Teach me this first: what it picks (owner, 2026-12-31)", () => {
  const topic = (id: string, right: number, of: number, over: Partial<ChoiceTopic> = {}): ChoiceTopic => ({ id, strength: of === 0 ? "not_tested" : right / of >= 0.8 ? "strong" : "needs_work", revisionOnly: false, answered: of, recent: { right, of }, justTaught: false, ...over });
  const base = { stopped: false, chapterDone: false, normalExams: 3, topics: [topic("a", 3, 5), topic("b", 0, 5), topic("c", 5, 5), topic("d", 2, 5), topic("e", 2, 5), topic("f", 0, 0)] };
  it("teaches the weakest topics once there is enough progress, ties in track order", () => {
    expect(learnChoice(base)).toEqual({ kind: "weak", topicIds: ["b", "d", "e"], more: 1, whole: true });
  });
  it("teaches the whole chapter before that: under 3 exams, or under half the topics asked", () => {
    expect(learnChoice({ ...base, normalExams: 2 })).toEqual({ kind: "whole", noneWeak: false });
    expect(learnChoice({ ...base, topics: [topic("a", 0, 5), topic("b", 0, 0), topic("c", 0, 0)] })).toEqual({ kind: "whole", noneWeak: false });
  });
  it("goes on where it was stopped by hand, whatever the progress", () => {
    expect(learnChoice({ ...base, stopped: true })).toEqual({ kind: "resume" });
  });
  it("leaves topics just taught for last, and revision topics out", () => {
    const topics = [topic("a", 0, 5, { justTaught: true }), topic("b", 2, 5), topic("c", 0, 5, { revisionOnly: true }), topic("d", 3, 5)];
    expect(learnChoice({ ...base, topics })).toMatchObject({ topicIds: ["b", "d", "a"], more: 0 });
  });
  it("offers the whole chapter when nothing is weak, unless it has been taught", () => {
    const topics = [topic("a", 5, 5), topic("b", 5, 5)];
    expect(learnChoice({ ...base, topics })).toEqual({ kind: "whole", noneWeak: true });
    expect(learnChoice({ ...base, topics, chapterDone: true })).toEqual({ kind: "none" });
    expect(learnChoice({ ...base, normalExams: 0, chapterDone: true })).toMatchObject({ kind: "weak", whole: false });
  });
});

describe("Learn first: basics done", () => {
  it("counts a day once, and only with the score and half the typed answers", () => {
    const e = (day: string, score: number, shortsRight: number, shorts = 7) => ({ day, score, shorts, shortsRight });
    expect(goodDays([e("2027-01-01", 6, 4), e("2027-01-01", 9, 7)])).toEqual(["2027-01-01"]);
    expect(goodDays([e("2027-01-01", 5, 3), e("2027-01-02", 4, 4), e("2027-01-03", 5, 4)])).toEqual(["2027-01-03"]);
    expect(goodDays([e("2027-01-01", 5, 2, 4)])).toEqual(["2027-01-01"]); // exactly half
  });
  it("needs two good days and every topic right once", () => {
    expect(basicsDone({ goodExams: 2, topicsRight: 12, topicsTotal: 12 })).toBe(true);
    expect(basicsDone({ goodExams: 1, topicsRight: 12, topicsTotal: 12 })).toBe(false);
    expect(basicsDone({ goodExams: 4, topicsRight: 11, topicsTotal: 12 })).toBe(false);
    expect(basicsDone({ goodExams: 2, topicsRight: 0, topicsTotal: 0 })).toBe(false);
  });
  it("says how far it is", () => {
    expect(learnGoalStatus({ goodExams: 3, topicsRight: 7, topicsTotal: 12 })).toBe("2 of 2 good days · 7 of 12 topics right");
  });
});
