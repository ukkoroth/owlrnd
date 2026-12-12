import { describe, expect, it } from "vitest";
import { factDue, factProblems, licenceAllowed, pickFact } from "./facts";

describe("facts from history (owner, 2026-12-11)", () => {
  const exam = (number: number, more: Partial<Parameters<typeof factDue>[0]> = {}) => ({ number, status: "submitted", testPrep: false, shownToday: false, ...more });
  it("comes while every 3rd exam is marked, never the first, a test prep round, a paper not handed in, or twice a day", () => {
    expect([1, 2, 3, 4, 5, 6, 9].map((n) => factDue(exam(n)))).toEqual([false, false, true, false, false, true, true]);
    expect(factDue(exam(3, { testPrep: true }))).toBe(false);
    expect(factDue(exam(3, { status: "in_progress" }))).toBe(false);
    expect(factDue(exam(3, { status: "ready" }))).toBe(false);
    expect(["marking", "marked"].map((status) => factDue(exam(3, { status })))).toEqual([true, true]);
    expect(factDue(exam(3, { shownToday: true }))).toBe(false);
  });

  const f = (position: number, topic: string, more: { shownAt?: Date; flaggedAt?: Date } = {}) => ({ position, topic, shownAt: more.shownAt ?? null, flaggedAt: more.flaggedAt ?? null });
  it("picks a fact on a topic in this paper, weakest first, never one shown or flagged", () => {
    const facts = [f(0, "A"), f(1, "B"), f(2, "C"), f(3, "B")];
    expect(pickFact(facts, ["B", "C"], ["C", "B"])!.position).toBe(2);
    expect(pickFact(facts, ["B", "C"], ["B"])!.position).toBe(1);
    expect(pickFact(facts, ["Z"], [])!.position).toBe(0);
    expect(pickFact([f(0, "A", { shownAt: new Date() }), f(1, "A", { flaggedAt: new Date() })], ["A"], [])).toBeNull();
  });

  it("checks topics and lengths", () => {
    const ok = { topic: "Optics", kind: "Invention", when: "1668 · Cambridge", title: "Newton's telescope", body: "A story.", pictureQuery: null };
    expect(factProblems([ok], ["Optics"])).toEqual([]);
    expect(factProblems([{ ...ok, topic: "Gravity" }], ["Optics"])[0]).toMatch(/not one of the track's topics/);
    expect(factProblems([{ ...ok, body: "x".repeat(1000) }], ["Optics"])[0]).toMatch(/story/);
    expect(factProblems([], ["Optics"])).toHaveLength(1);
  });

  it("keeps only pictures we may show with a credit", () => {
    for (const ok of ["Public domain", "CC0", "CC BY 4.0", "CC BY-SA 3.0", "PD-old"]) expect(licenceAllowed(ok)).toBe(true);
    for (const no of ["CC BY-NC 2.0", "CC BY-ND 4.0", "CC BY-NC-SA 3.0", "Fair use", "", "GFDL"]) expect(licenceAllowed(no)).toBe(false);
  });
});
