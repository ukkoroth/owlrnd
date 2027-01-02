import { describe, expect, it } from "vitest";
import { rules } from "@/config/rules";
import { expectedPercent, expectedScore, topicExpectation, type GivenAnswer } from "./expectedScore";

// Expected score (owner, 2027-01-02; rules §4a).
const typed = (correct: boolean): GivenAnswer => ({ correct, multipleChoice: false });
const chosen = (correct: boolean): GivenAnswer => ({ correct, multipleChoice: true });
const from = (examId: string, a: GivenAnswer) => ({ ...a, examId });

describe("expected score", () => {
  it("shows nothing before an answer, and counts a topic never asked as low", () => {
    expect(expectedPercent([[], []])).toBeNull();
    expect(topicExpectation([])).toBe(rules.expectedScore.unasked);
    expect(expectedPercent([[typed(true)], []])!).toBeLessThan(expectedPercent([[typed(true)], [typed(true)]])!);
  });
  it("trusts a typed answer more than a chosen one, both ways", () => {
    expect(topicExpectation([typed(true)])).toBeGreaterThan(topicExpectation([chosen(true)]));
    expect(topicExpectation([typed(false)])).toBeLessThan(topicExpectation([chosen(false)]));
  });
  it("goes by the latest answers only, and can go down", () => {
    const old = Array.from({ length: 10 }, () => typed(false));
    const good = Array.from({ length: rules.expectedScore.window }, () => typed(true));
    expect(topicExpectation([...old, ...good])).toBe(topicExpectation(good));
    expect(topicExpectation([...good, typed(false)])).toBeLessThan(topicExpectation(good));
  });
  it("never passes the cap", () => {
    expect(expectedPercent([Array.from({ length: 8 }, () => typed(true))])!).toBeLessThanOrEqual(rules.expectedScore.max * 100);
  });
  it("compares with the score before the last exam; the first one has no change", () => {
    const one = [[from("a", typed(false))], [from("a", typed(false))]];
    expect(expectedScore(one, "a")).toMatchObject({ change: null });
    const two = one.map((t) => [...t, from("b", typed(true))]);
    const s = expectedScore(two, "b")!;
    expect(s.change).toBe(s.percent - expectedPercent(one)!);
    expect(s.change!).toBeGreaterThan(0);
  });
});
