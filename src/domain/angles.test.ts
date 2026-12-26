import { describe, expect, it } from "vitest";
import { anglesForPoolWrite, assignAngles, assignAnglesFast, doneAngles, wantsHarder, isMastered, ladderFor, missingAngles, nextAngles, type Angle } from "./angles";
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

describe("faster mastery (owner, 2026-12-12)", () => {
  type Slot = { topicKey: string; type: "multiple_choice" | "short"; angle?: Angle; retryOf?: string; retryAngle?: Angle | null };
  const slot = (topicKey: string, type: Slot["type"]): Slot => ({ topicKey, type });

  it("asks required angles hard from the start, so a right answer always counts", () => {
    expect(wantsHarder("recall", undefined)).toBe(false);
    expect(wantsHarder("recall", undefined, true)).toBe(true);
    expect(wantsHarder("recognise", undefined, true)).toBe(false);
  });

  it("exam 1 keeps its types and asks recall on short answers and apply on multiple choice", () => {
    const slots = [slot("T1", "multiple_choice"), slot("T2", "short"), slot("T1", "short"), slot("T2", "multiple_choice")];
    assignAnglesFast(slots, new Map(), 1);
    expect(slots.map((s) => [s.topicKey, s.type, s.angle])).toEqual([
      ["T1", "multiple_choice", "apply"],
      ["T2", "short", "recall"],
      ["T1", "short", "recall"],
      ["T2", "multiple_choice", "apply"],
    ]);
  });

  it("later, the missing angle sets the type: a topic once dealt only multiple choice still gets recall and explain", () => {
    const done = new Map<string, Set<Angle>>([["T1", new Set<Angle>(["apply"])], ["T2", new Set<Angle>(["recall", "apply", "explain"])]]);
    const slots = [slot("T1", "multiple_choice"), slot("T1", "multiple_choice"), slot("T2", "multiple_choice"), slot("T2", "short")];
    assignAnglesFast(slots, done, 5, 0.25);
    expect(slots.slice(0, 2).map((s) => [s.type, s.angle])).toEqual([["short", "recall"], ["short", "explain"]]);
    // T2 has nothing left to prove: its slots follow the ladder (multiple choice keeps the paper's floor).
    expect(slots[2]!.type).toBe("multiple_choice");
  });

  it("keeps at least the floor of multiple choice, switching apply slots first", () => {
    const slots = ["T1", "T2", "T3", "T4"].map((k) => slot(k, "short"));
    const done = new Map<string, Set<Angle>>([["T1", new Set<Angle>(["recall"])], ["T2", new Set<Angle>(["recall"])]]);
    assignAnglesFast(slots, done, 4, 0.5);
    expect(slots.filter((s) => s.type === "multiple_choice")).toHaveLength(2);
    expect(slots.filter((s) => s.type === "multiple_choice").every((s) => s.angle === "apply")).toBe(true);
  });

  it("a retry keeps its angle", () => {
    const slots: Slot[] = [{ topicKey: "T1", type: "multiple_choice", retryOf: "old", retryAngle: "exception" }];
    assignAnglesFast(slots, new Map(), 3);
    expect([slots[0]!.angle, slots[0]!.type]).toEqual(["exception", "multiple_choice"]);
  });
});

describe("language tracks have no picture questions (owner, 2026-12-26)", () => {
  it("leaves the picture angle out of papers and pool writes", () => {
    const all = new Set<Angle>(["recognise", "recall", "apply", "explain", "exception", "assertion_reason"]);
    const slots = () => Array.from({ length: 8 }, () => ({ topicKey: "T1", type: "multiple_choice" as const }));
    expect(assignAngles(slots(), new Map([["T1", all]]), 5).some((s) => (s as { angle?: Angle }).angle === "picture")).toBe(true);
    expect(assignAngles(slots(), new Map([["T1", all]]), 5, false).some((s) => (s as { angle?: Angle }).angle === "picture")).toBe(false);
    expect(anglesForPoolWrite(new Map([["T1", all]]), new Map(), 5, ["T1"], false, false).gaps).toEqual([]);
  });
});
