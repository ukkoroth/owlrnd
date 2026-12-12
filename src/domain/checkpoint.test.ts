import { describe, expect, it } from "vitest";
import { rules } from "@/config/rules";
import { checkpointDue, longLabel, longResult, shortenPlan, topicCredit, validateLongQuestions, writtenSlots, type CheckpointTopic, type LongQuestion } from "./checkpoint";
import type { PlanSlot } from "./examPlan";

const topic = (key: string, over: Partial<CheckpointTopic> = {}): CheckpointTopic => ({ key, strength: "strong", mastered: false, tried: true, revision: false, ...over });

describe("checkpointDue (owner, 2026-12-12)", () => {
  const three = [topic("T1"), topic("T2"), topic("T3")];
  it("is every 4th exam once 3 topics are tried", () => {
    expect([2, 3, 4, 5, 8, 12].map((n) => checkpointDue(n, three, true))).toEqual([false, false, true, false, true, true]);
  });
  it("waits until enough topics are tried, and ignores revision topics", () => {
    expect(checkpointDue(4, [topic("T1"), topic("T2"), topic("T3", { tried: false })], true)).toBe(false);
    expect(checkpointDue(4, [topic("T1"), topic("T2"), topic("T3", { revision: true })], true)).toBe(false);
  });
  it("never on an end-game paper, a sample track or when turned off", () => {
    expect(checkpointDue(4, three, false)).toBe(false);
    expect(checkpointDue(4, three, true, { ...rules.checkpoint, enabled: false })).toBe(false);
  });
});

describe("writtenSlots", () => {
  it("covers two different topics per answer, weakest first", () => {
    const slots = writtenSlots([topic("T1", { mastered: true }), topic("T2", { strength: "needs_work" }), topic("T3"), topic("T4"), topic("T5", { tried: false })]);
    expect(slots).toEqual([{ topicKeys: ["T2", "T3"] }, { topicKeys: ["T4", "T1"] }]);
  });
  it("reuses a topic when only three are tried, never twice in one answer", () => {
    const slots = writtenSlots([topic("T1"), topic("T2"), topic("T3")]);
    expect(slots).toEqual([{ topicKeys: ["T1", "T2"] }, { topicKeys: ["T3", "T1"] }]);
  });
});

describe("shortenPlan", () => {
  const plan: PlanSlot[] = [
    ...["T1", "T2", "T3", "T4", "T5"].map((k) => ({ topicKey: k, type: "multiple_choice" as const })),
    ...["T1", "T2", "T3", "T4", "T5"].map((k) => ({ topicKey: k, type: "short" as const })),
  ];
  it("keeps 6 questions with the same share of multiple choice, in order", () => {
    const out = shortenPlan(plan, 6);
    expect(out).toHaveLength(6);
    expect(out.filter((s) => s.type === "multiple_choice")).toHaveLength(3);
    expect(out.map((s) => plan.indexOf(s))).toEqual([...out.map((s) => plan.indexOf(s))].sort((a, b) => a - b));
  });
  it("keeps retries", () => {
    const withRetry = plan.map((s, i) => (i === 9 ? { ...s, retryOf: "an old question" } : s));
    expect(shortenPlan(withRetry, 6).some((s) => s.retryOf)).toBe(true);
  });
  it("keeps none when the checkpoint is written answers only", () => {
    expect(shortenPlan(plan, 0)).toEqual([]);
  });
  it("leaves a short plan alone", () => {
    expect(shortenPlan(plan.slice(0, 4), 6)).toHaveLength(4);
  });
});

describe("validateLongQuestions", () => {
  const good: LongQuestion = {
    topicKeys: ["T1", "T2"],
    prompt: "Factorise x^2 - 9 and use it to evaluate 103 x 97. Show your working.",
    markingPoints: [
      { text: "(x + 3)(x - 3)", topicKey: "T1" },
      { text: "Writes 103 x 97 as (100 + 3)(100 - 3)", topicKey: "T2" },
      { text: "9991", topicKey: "T2" },
    ],
    modelAnswer: "x^2 - 9 = (x + 3)(x - 3); 103 x 97 = 100^2 - 9 = 9991",
    explanation: "Difference of squares, used to multiply.",
    difficulty: 3,
  };
  const slots = [{ topicKeys: ["T1", "T2"] }];
  it("accepts a good question", () => expect(validateLongQuestions(slots, [good])).toEqual([]));
  it("needs one point per mark and every topic covered", () => {
    expect(validateLongQuestions(slots, [{ ...good, markingPoints: good.markingPoints.slice(0, 2) }]).join()).toMatch(/exactly 3 marking points/);
    expect(validateLongQuestions(slots, [{ ...good, markingPoints: good.markingPoints.map((p) => ({ ...p, topicKey: "T2" })) }]).join()).toMatch(/no marking point shows topic T1/);
    expect(validateLongQuestions(slots, [{ ...good, markingPoints: [...good.markingPoints.slice(0, 2), { text: "x", topicKey: "T9" }] }]).join()).toMatch(/T9/);
  });
  it("refuses easy questions and repeats", () => {
    expect(validateLongQuestions(slots, [{ ...good, difficulty: 2 }]).join()).toMatch(/difficulty/);
    expect(validateLongQuestions(slots, [good], [good.prompt]).join()).toMatch(/repeats/);
  });
});

describe("marking a written answer", () => {
  const points = [
    { text: "a", topicId: "A" },
    { text: "b", topicId: "B" },
    { text: "c", topicId: "A" },
  ];
  it("gives a mark per point met; full marks only when every point is met", () => {
    expect(longResult([true, true, true], 3)).toEqual({ awarded: 3, verdict: "correct" });
    expect(longResult([true, false, true], 3)).toEqual({ awarded: 2, verdict: "missed" });
  });
  it("gives each topic a result: right only when all its points were met", () => {
    expect(topicCredit(points, [true, true, false])).toEqual([
      { topicId: "A", correct: false },
      { topicId: "B", correct: true },
    ]);
  });
  it("labels the marks", () => {
    expect([longLabel(3, 3), longLabel(2, 3), longLabel(0, 3)]).toEqual(["Correct · 3 of 3 marks", "Partly correct · 2 of 3 marks", "Not correct · 0 of 3 marks"]);
  });
});
