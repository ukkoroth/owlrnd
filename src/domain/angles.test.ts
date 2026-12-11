import { describe, expect, it } from "vitest";
import { anglesForPoolWrite, assignAngles, doneAngles, isMastered, ladderFor, missingAngles, nextAngles, type Angle } from "./angles";
import { giveaway, validateWrittenExam, type PlanSlot, type WrittenQuestion } from "./examPlan";
import { coverageMet, topicCoverage } from "./goals";
import { sampleVisuals } from "@/content/visuals/samples";

const set = (...a: Angle[]) => new Set<Angle>(a);

describe("doneAngles and mastery (owner, 2026-12-11)", () => {
  it("counts an angle once it is answered right; required angles only at difficulty 3 or more", () => {
    const done = doneAngles([
      { angle: "recognise", difficulty: 1, correct: true },
      { angle: "recall", difficulty: 2, correct: true },
      { angle: "apply", difficulty: 3, correct: true },
      { angle: "explain", difficulty: 4, correct: false },
      { angle: null, difficulty: 5, correct: true },
    ]);
    expect([...done]).toEqual(["recognise", "apply"]);
    expect(missingAngles(done)).toEqual(["recall", "explain"]);
  });

  it("a topic is mastered when strong and right at recall, apply and explain", () => {
    expect(isMastered(true, set("recall", "apply", "explain"))).toBe(true);
    expect(isMastered(false, set("recall", "apply", "explain"))).toBe(false);
    expect(isMastered(true, set("recognise", "recall", "apply"))).toBe(false);
  });

  it("the all_mastered goal needs every active topic mastered; strong is not enough", () => {
    const topics = [
      { strength: "strong" as const, revisionOnly: false, mastered: true },
      { strength: "strong" as const, revisionOnly: false, mastered: false },
      { strength: "needs_work" as const, revisionOnly: true, mastered: false },
    ];
    expect(coverageMet(topics, "all_strong")).toBe(true);
    expect(coverageMet(topics, "all_mastered")).toBe(false);
    expect(topicCoverage(topics, "all_mastered")).toEqual({ strong: 1, total: 2 });
    topics[1]!.mastered = true;
    expect(coverageMet(topics, "all_mastered")).toBe(true);
  });
});

describe("the angle ladder", () => {
  it("leaves pictures out of a track's first exam", () => {
    expect(ladderFor(1)).not.toContain("picture");
    expect(ladderFor(2)).toContain("picture");
  });

  it("takes the first angles not done yet, then cycles", () => {
    const ladder = ladderFor(5);
    expect(nextAngles(set("recognise"), 2, ladder)).toEqual(["recall", "apply"]);
    expect(nextAngles(new Set(ladder), 2, ladder, 3)).toEqual([ladder[3], ladder[4]]);
    expect(nextAngles(new Set(), 1, ladder, 0, 1)).toEqual(["recall"]);
  });

  it("gives each slot its topic's next angle that fits the planned type, so the multiple-choice share holds", () => {
    const slots: PlanSlot[] = [
      { topicKey: "T1", type: "multiple_choice" },
      { topicKey: "T1", type: "short" },
      { topicKey: "T2", type: "short" },
      { topicKey: "T2", type: "multiple_choice" },
    ];
    assignAngles(slots, new Map([["T1", set("recognise")], ["T2", set("recognise", "recall", "apply")]]), 4);
    expect(slots.map((s) => [s.angle, s.type])).toEqual([
      ["apply", "multiple_choice"],
      ["recall", "short"],
      ["explain", "short"],
      ["exception", "multiple_choice"],
    ]);
  });

  it("a first paper asks multiple-choice slots to recognise and short slots to recall", () => {
    const slots: PlanSlot[] = [
      { topicKey: "T1", type: "multiple_choice" },
      { topicKey: "T1", type: "short" },
    ];
    assignAngles(slots, new Map(), 1);
    expect(slots.map((s) => s.angle)).toEqual(["recognise", "recall"]);
  });

  it("once every angle that fits is done, repeats vary from exam to exam", () => {
    const all = new Set(ladderFor(5));
    const a = assignAngles([{ topicKey: "T1", type: "short" }] as PlanSlot[], new Map([["T1", all]]), 5)[0]!.angle;
    const b = assignAngles([{ topicKey: "T1", type: "short" }] as PlanSlot[], new Map([["T1", all]]), 6)[0]!.angle;
    expect(a).not.toBe(b);
  });

  it("a retry keeps the angle of the question it rewords", () => {
    const slots: PlanSlot[] = [{ topicKey: "T1", type: "multiple_choice", retryOf: "Old", retryAngle: "exception" }];
    assignAngles(slots, new Map([["T1", set("recognise")]]), 3);
    expect(slots[0]!.angle).toBe("exception");
  });

  it("a pool top-up asks for each topic's next angle when no unused question has it", () => {
    const { gaps, assign } = anglesForPoolWrite(new Map([["T1", set("recognise")], ["T2", set("recognise")]]), new Map([["T2", set("recall")]]), 3, ["T1", "T2"]);
    expect(gaps).toEqual([{ topicKey: "T1", angle: "recall" }]);
    const slots: PlanSlot[] = [{ topicKey: "T2", type: "short" }];
    assign(slots);
    expect(slots[0]!.angle).toBe("apply");
  });
});

describe("writing to the angles", () => {
  const q = (over: Partial<WrittenQuestion>): WrittenQuestion => ({
    topicKey: "T1",
    type: "short",
    prompt: "Name the gas given off.",
    options: [],
    correctIndex: null,
    expectedAnswer: "Hydrogen",
    explanation: "x",
    difficulty: 3,
    ...over,
  });

  it("finds a recall question that gives its answer away", () => {
    expect(giveaway("Hydrogen is collected over water. Name the gas.", "Hydrogen")).toBe(true);
    expect(giveaway("Name the gas collected over water.", "Hydrogen")).toBe(false);
    expect(giveaway("Name the method used.", "The downward displacement of water")).toBe(false);
    expect(giveaway("Water is collected by...", "H2")).toBe(false);
  });

  it("refuses a recall giveaway, a picture without a good figure, and too easy a question", () => {
    const plan: PlanSlot[] = [
      { topicKey: "T1", type: "short", angle: "recall" },
      { topicKey: "T1", type: "multiple_choice", angle: "picture" },
      { topicKey: "T1", type: "short", angle: "explain", minDifficulty: 3 },
    ];
    const mc = q({ type: "multiple_choice", prompt: "In the figure, what is gas P?", options: ["a", "b", "c", "d"], correctIndex: 1, expectedAnswer: null });
    const errors = validateWrittenExam(plan, [q({ prompt: "Hydrogen is light. Name the gas." }), { ...mc, figureJson: null }, q({ difficulty: 2 })]);
    expect(errors.join(" ")).toMatch(/recall question must not contain/);
    expect(errors.join(" ")).toMatch(/give a figure/);
    expect(errors.join(" ")).toMatch(/difficulty 3 or more/);
    const ok = validateWrittenExam(plan, [q({}), { ...mc, figureJson: JSON.stringify(sampleVisuals[0]!.scene) }, q({})]);
    expect(ok).toEqual([]);
  });
});
