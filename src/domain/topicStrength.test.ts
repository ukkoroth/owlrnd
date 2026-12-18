import { describe, expect, it } from "vitest";
import { examTopicSummary, keepStrongWords, maxRightAnswersToStrong, rightAnswersToStrong, strengthOf, strengthOverTime } from "./topicStrength";

describe("rightAnswersToStrong (progress in the topic strip)", () => {
  const seq = (s: string) => s.split("").map((c) => c === "1");
  it("is 0 for a strong topic", () => expect(rightAnswersToStrong(seq("11110"), true)).toBe(0));
  it("counts the sliding window: 3 of the last 5 right can still need 2", () => {
    expect(rightAnswersToStrong(seq("0110010011"), false)).toBe(2); // last 5: 1 0 0 1 1
  });
  it("needs 4 after five misses and 3 when nothing is answered", () => {
    expect(rightAnswersToStrong(seq("00000"), false)).toBe(4);
    expect(rightAnswersToStrong([], false)).toBe(3);
    expect(rightAnswersToStrong(seq("1"), false)).toBe(2);
  });
  it("never needs more than the maximum", () => {
    for (const s of ["", "0", "00000", "1010101", "0000011", "11100000"]) expect(rightAnswersToStrong(seq(s), false)).toBeLessThanOrEqual(maxRightAnswersToStrong());
  });
});

const R = true, W = false;

describe("strengthOf (rules §4 + owner decision)", () => {
  it("is not tested with no answers, or 1–2 answers all right", () => {
    expect(strengthOf([])).toBe("not_tested");
    expect(strengthOf([R])).toBe("not_tested");
    expect(strengthOf([R, R])).toBe("not_tested");
  });
  it("needs work after any miss, until strong", () => {
    expect(strengthOf([W])).toBe("needs_work");
    expect(strengthOf([R, W])).toBe("needs_work");
    expect(strengthOf([R, R, W])).toBe("needs_work"); // 67%
  });
  it("is strong at 80% or more of the last 5, with at least 3 answered", () => {
    expect(strengthOf([R, R, R])).toBe("strong");
    expect(strengthOf([R, W, R, R, R])).toBe("strong"); // 4 of 5
    expect(strengthOf([W, W, R, R, R, R, R])).toBe("strong"); // only the last 5 count
    expect(strengthOf([R, R, R, W, W])).toBe("needs_work"); // 3 of 5
  });
});

describe("strengthOverTime: once strong, stays strong until under 3 of 5 (owner, 2026-12-02)", () => {
  it("keeps a strong topic strong after one miss, and drops it after a second", () => {
    expect(strengthOverTime([[R, R, R, W, R]])).toBe("strong"); // 4 of 5: strong
    expect(strengthOverTime([[R, R, R, W, R], [W]])).toBe("strong"); // 3 of 5: stays strong
    expect(strengthOverTime([[R, R, R, W, R], [W], [W]])).toBe("needs_work"); // 2 of 5
  });
  it("needs 4 of 5 to become strong again once it has dropped", () => {
    expect(strengthOverTime([[R, R, R, W, R], [W, W], [R, R]])).toBe("needs_work"); // R W W R R: 3 of 5, wasn't strong
    expect(strengthOverTime([[R, R, R, W, R], [W, W], [R, R, R, R]])).toBe("strong"); // W R R R R: 4 of 5
  });
  it("never made strong, 3 of 5 is still needs work", () => {
    expect(strengthOverTime([[R, W, R], [W, R]])).toBe("needs_work");
  });
  it("checks after each exam, not after each answer", () => {
    // Within one exam: 4 of 5 then a miss → judged at the end (3 of 5), and it wasn't strong before.
    expect(strengthOverTime([[R, W, R, R], [R, W]])).toBe("needs_work");
  });
  it("agrees with strengthOf for not tested and new topics", () => {
    expect(strengthOverTime([])).toBe("not_tested");
    expect(strengthOverTime([[R, R]])).toBe("not_tested");
    expect(strengthOverTime([[R, R, R]])).toBe("strong");
  });
  it("says the rule in words", () => {
    expect(keepStrongWords()).toBe("It stays strong until fewer than 3 of its last 5 are right.");
  });
});

describe("examTopicSummary (4.1e)", () => {
  it("splits this exam's topics into strengths and needs work", () => {
    const out = examTopicSummary([
      { topicId: "a", name: "Ohm's law", correct: true },
      { topicId: "a", name: "Ohm's law", correct: true },
      { topicId: "b", name: "Parallel", correct: false },
      { topicId: "c", name: "Power", correct: true },
      { topicId: "c", name: "Power", correct: false },
    ]);
    expect(out.strengths).toEqual([{ topicId: "a", name: "Ohm's law", right: 2, total: 2 }]);
    expect(out.needsWork.map((t) => `${t.name} ${t.right} of ${t.total}`)).toEqual(["Parallel 0 of 1", "Power 1 of 2"]);
  });
});
