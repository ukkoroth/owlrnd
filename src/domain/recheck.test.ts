import { describe, expect, it } from "vitest";
import { recheckPoints } from "./points";
import { canRecheck, recheckedScore, recheckOutcome, recheckTitle, type RecheckedMark, type RecheckVerdict } from "./recheck";

const short: RecheckedMark = { type: "short", marks: 1, awarded: 0, points: null, canSplit: true };
const v = (over: Partial<RecheckVerdict>): RecheckVerdict => ({ situation: "stays", fullMarks: false, pointsMet: null, parts: null, message: "m", ...over });
const parts = (...met: boolean[]) => met.map((m, i) => ({ text: `part ${i}`, met: m }));

describe("a mark checked again (rules §6a)", () => {
  it("gives full marks, or leaves the mark", () => {
    expect(recheckOutcome(short, v({ situation: "faulty_question", fullMarks: true }))).toMatchObject({ raised: true, awarded: 1, marks: 1, newParts: null });
    expect(recheckOutcome(short, v({}))).toMatchObject({ raised: false, awarded: 0 });
    // It says the mark stays, so a stray "full marks" doesn't count.
    expect(recheckOutcome(short, v({ fullMarks: true })).raised).toBe(false);
  });

  it("splits a one-mark question that asked for several things", () => {
    expect(recheckOutcome(short, v({ situation: "partly_right", parts: parts(true, true, false) }))).toEqual({ raised: true, marks: 3, awarded: 2, points: [true, true, false], newParts: ["part 0", "part 1", "part 2"] });
    for (const p of [parts(false, false), parts(true, true), parts(true), parts(true, true, true, false)]) expect(recheckOutcome(short, v({ situation: "partly_right", parts: p })).raised).toBe(false);
    expect(recheckOutcome({ ...short, canSplit: false }, v({ situation: "partly_right", parts: parts(true, false) })).raised).toBe(false);
    expect(recheckOutcome({ ...short, type: "multiple_choice" }, v({ situation: "partly_right", parts: parts(true, false) })).raised).toBe(false);
  });

  it("never takes a part away", () => {
    const m: RecheckedMark = { type: "long", marks: 3, awarded: 1, points: [true, false, false], canSplit: true };
    expect(recheckOutcome(m, v({ situation: "partly_right", pointsMet: [false, true, false] }))).toMatchObject({ raised: true, awarded: 2, points: [true, true, false] });
    expect(recheckOutcome(m, v({ situation: "partly_right", pointsMet: [false, false, false] })).raised).toBe(false);
    expect(recheckOutcome(m, v({ situation: "partly_right", pointsMet: [true, true] })).raised).toBe(false);
    expect(recheckOutcome(m, v({ situation: "another_way", fullMarks: true }))).toMatchObject({ awarded: 3, points: [true, true, true] });
  });

  it("never lowers the score, though a split question weighs more", () => {
    expect(recheckedScore(9, 10, 12)).toBe(9); // 9 of 10 right, then 1 of 3 on the miss
    expect(recheckedScore(5, 5, 8)).toBe(6);
  });

  it("is offered once, for an answered question that lost marks", () => {
    const q = { awarded: 0, marks: 1, answered: true, recheck: null };
    const r = { status: "kept" as const, message: null, before: null, after: null, by: "learner" as const };
    expect(canRecheck(q)).toBe(true);
    expect(canRecheck({ ...q, answered: false })).toBe(false);
    expect(canRecheck({ ...q, awarded: 1 })).toBe(false);
    expect(canRecheck({ ...q, recheck: r })).toBe(false);
    expect(canRecheck({ ...q, recheck: { ...r, status: "failed" } })).toBe(true);
    expect(recheckTitle({ ...r, status: "raised", before: { awarded: 0, marks: 1 }, after: { awarded: 2, marks: 3 } })).toBe("Checked again: now 2 of 3 marks (was 0 of 1)");
  });

  it("adds only the points the raised mark earns", () => {
    const base = { nowCorrect: true, correctBefore: 3, previousCorrect: 3, topicsNowStrong: [], nowPerfect: false, full: false };
    expect(recheckPoints(base).map((l) => [l.kind, l.points])).toEqual([["correct", 2]]);
    expect(recheckPoints({ ...base, full: true }).map((l) => [l.kind, l.points])).toEqual([["correct", 2], ["improvement", 5]]);
    expect(recheckPoints({ ...base, full: true, previousCorrect: 5 })).toHaveLength(1);
    expect(recheckPoints({ ...base, nowCorrect: false, full: true })).toEqual([]);
  });
});
