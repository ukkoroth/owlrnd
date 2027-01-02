import { describe, expect, it } from "vitest";
import { cardLines, type CardInput } from "./trackCard";
import { trackPlan } from "./trackPlan";
import { switchMessage } from "./trackSwitch";
import { daysWords, learnerDays, minutesWords, planComesFirst, suggestedType, timeOf, trackSteps } from "./trackType";

// The three track types (owner, 2027-01-02; rules §9h).
describe("how long a track takes", () => {
  it("is as agreed for 12 topics", () => {
    expect(timeOf("fast", 12)).toBe("2 to 3 hours nonstop, or 1 week");
    expect(timeOf("learner", 12)).toBe("about 1 week for the basics, 2 weeks to be ready");
    expect(timeOf("fast_learner", 12)).toBe("about 4 hours");
    expect(timeOf("learner", 12, "list")).toBe("about 1 to 2 weeks");
    expect(learnerDays(12)).toEqual({ basics: 6, gentle: [7, 8], weak: [9, 11], good: [12, 14], all: 14 });
  });
  it("follows the number of topics, and isn't given until they are known", () => {
    expect(timeOf("fast", 0)).toBeNull();
    expect(timeOf("fast", 4)).toBe("about 1 hour nonstop, or 3 days");
    expect(timeOf("fast_learner", 3)).toBe("about 1 hour");
    expect(timeOf("fast", 24)).toBe("4 to 6 hours nonstop, or 2 weeks");
  });
  it("is said in plain words", () => {
    expect([40, 62, 210, 240].map(minutesWords)).toEqual(["40 min", "1 h", "3 h 30 min", "4 h"]);
    expect([1, 5, 6, 14].map(daysWords)).toEqual(["1 day", "5 days", "1 week", "2 weeks"]);
  });
});

describe("the type selected at first", () => {
  it("is Fast Track, lessons at speed for a test today or tomorrow, and a Learner Track for a chapter not learned yet", () => {
    const today = "2027-01-02";
    expect(suggestedType(null, today)).toBe("fast");
    expect(suggestedType("2027-01-04", today)).toBe("fast");
    expect(suggestedType("2027-01-02", today)).toBe("fast_learner");
    expect(suggestedType("2027-01-03", today)).toBe("fast_learner");
    expect(suggestedType("2027-01-01", today)).toBe("fast");
    expect(suggestedType(null, today, true)).toBe("learner");
    expect(suggestedType("2027-01-03", today, true)).toBe("fast_learner");
  });
});

describe("Your plan", () => {
  it("comes before anything is started, until it is seen", () => {
    expect(planComesFirst({ planSeenAt: null }, false)).toBe(true);
    expect(planComesFirst({ planSeenAt: null }, true)).toBe(false);
    expect(planComesFirst({ planSeenAt: new Date() }, false)).toBe(false);
  });
  it("ends the same way on every type", () => {
    const base = { parts: [["A", "B", "C"], ["D"]], topics: 4, threshold: 8, runLength: 3, mastery: true, checkpoints: true };
    for (const type of ["fast", "learner", "fast_learner"] as const) expect(trackPlan({ ...base, type }).finish).toMatch(/3 (good )?exams in a row, with every topic mastered/);
    const quick = trackPlan({ ...base, type: "fast_learner" });
    expect(quick.clock).toEqual({ parts: [30, 30], exams: 40 });
    expect(quick.steps.steps.map((s) => s.note[0])).toEqual(["A + 2 more", "D"]);
    expect(trackPlan({ ...base, type: "learner" }).steps.steps.map((s) => s.name)).toEqual(["Part 1", "Part 2", "Good exam 1", "Good exam 2"]);
    expect(trackPlan({ ...base, type: "fast", parts: [], checkpoints: false }).steps.steps.map((s) => s.name)).toEqual(["Exam 1", "More exams", "3 good exams"]);
  });
});

const part = (n: number, right: number | null) => ({ part: n, lessons: 3, score: right === null ? null : { right, of: 6 } });
const learning = (over = {}) => ({ part: 2, practising: false, state: "learning" as const, goodExams: 0, step: "lessons", topics: [{ name: "a", done: true }, { name: "b", done: false }, { name: "c", done: false }], ...over });

describe("the steps on a card", () => {
  const base = { parts: [part(1, 5), part(2, null)], goalProgress: 0, goalRunLength: 3, reached: false, nextExam: null };
  const line = (s: { state: string; label: string; note: string }) => `${s.state} ${s.label} ${s.note}`.trim();
  it("marks the part being taught, then the exams", () => {
    expect(trackSteps({ ...base, type: "fast_learner", learn: learning() }).map(line)).toEqual(["done Part 1 5 / 6", "now Part 2 Topic 2 of 3", "later Weak-topic exams", "later 3 good exams in a row 0 of 3"]);
    const done = { ...base, type: "fast_learner" as const, learn: null, parts: [part(1, 5), part(2, 4)] };
    expect(trackSteps({ ...done, nextExam: { number: 3, started: false } }).map(line)).toEqual(["done Part 1 5 / 6", "done Part 2 4 / 6", "now Weak-topic exams Exam 3", "later 3 good exams in a row 0 of 3"]);
    expect(trackSteps({ ...done, goalProgress: 1 }).map(line).slice(2)).toEqual(["done Weak-topic exams", "now 3 good exams in a row 1 of 3"]);
    expect(trackSteps({ ...done, goalProgress: 3, reached: true }).every((s) => s.state === "done")).toBe(true);
  });
  it("has the basics on a Learner Track", () => {
    const steps = trackSteps({ ...base, type: "learner", parts: [part(1, 5), part(2, 4)], learn: learning({ practising: true, goodExams: 1, step: "exam" }) });
    expect(steps.map(line).slice(2)).toEqual(["now Basics: good exams on 2 days 1 of 2", "later 3 good exams in a row 0 of 3"]);
  });
});

describe("a card's lines", () => {
  const quick = (over: Partial<CardInput> = {}): CardInput => ({ type: "fast_learner", learn: null, parts: [part(1, 5), part(2, 4)], minutesLeft: 120, examToday: false, scored: true, exam: { number: 3, started: false, questionCount: 10, checkpoint: false }, goalProgress: 0, goalRunLength: 3, goalThreshold: 8, covered: false, ...over });
  const learn = { weak: false, quick: true, parts: 2, started: false, recallLeft: 0, ...learning() };
  it("says where a Fast + Learner Track stands and how long is left", () => {
    expect(cardLines(quick({ learn }))).toEqual({ line: "Part 2 of 2 · about 2 h left", text: "Topic 2 of 3. You can stop here and come back." });
    expect(cardLines(quick())).toEqual({ line: "All 2 parts done · about 2 h left", text: "Only exams from here, mostly on your weak topics." });
    expect(cardLines(quick({ goalProgress: 1, minutesLeft: 40 }))).toEqual({ line: "1 of 3 good exams · about 40 min left", text: "Two more at 8 / 10, with every topic mastered, and you're ready." });
    expect(cardLines(quick({ examToday: true }))!.text).toBe("Happy with your expected score? Stop here and go over what you missed.");
    expect(cardLines(quick({ examToday: true, scored: false }))!.text).not.toContain("expected score");
  });
  it("leaves a Fast Track's card as it is", () => expect(cardLines(quick({ type: "fast" }))).toBeNull());
});

describe("the message before a switch", () => {
  const base = { to: "learner" as const, finishFirst: null, learning: true, allTaught: false, choice: null, minutesLeft: 210 };
  it("says what happens, to the learner or the parent", () => {
    expect(switchMessage(base).text).toMatch(/^You keep everything you've done\. Lessons go at a daily pace/);
    expect(switchMessage(base, "Scout").text).toMatch(/^Scout keeps everything done so far\./);
    expect(switchMessage({ ...base, to: "fast_learner" }).text).toBe("The lessons and exams left take about 3 h 30 min in one sitting, with breaks when you like. Best when your test is today or tomorrow.");
    expect(switchMessage({ ...base, finishFirst: 2 })).toMatchObject({ confirm: false, text: "Finish exam 2 first. Then you can switch track." });
    const weak = { kind: "weak" as const, topics: ["A", "B"], more: 0, whole: true, begun: false };
    expect(switchMessage({ ...base, learning: false, choice: weak })).toMatchObject({ text: "Lessons on your 2 weakest topics first:", topics: ["A", "B"], after: "Your scores stay.", whole: true });
    expect(switchMessage({ ...base, learning: false, choice: { ...weak, kind: "none" } }).confirm).toBe(false);
  });
});
