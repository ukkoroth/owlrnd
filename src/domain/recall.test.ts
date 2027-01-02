import { describe, expect, it } from "vitest";
import { answerDue, answerInRound, dueNow, factOver, factsLeft, newFactState, nextInRound, recallProblems, roundOver, type FactState } from "./recall";

// Recall in Learn first (owner, 2027-01-02; rules §9g).
const DAY = "2027-01-02";
const fresh = (n: number): FactState[] => Array.from({ length: n }, newFactState);
/** Plays a round; `wrong(i, nth)` says whether the nth time fact i is asked is a miss. Returns the order and the end. */
function play(n: number, wrong: (i: number, nth: number) => boolean) {
  let all = fresh(n);
  const order: number[] = [];
  for (let k = 0; k < 200; k++) {
    const i = nextInRound(all);
    if (i === null) return { order, all };
    order.push(i);
    all = answerInRound(all, i, !wrong(i, order.filter((x) => x === i).length), DAY);
  }
  throw new Error("the round never ended");
}

describe("the recall round", () => {
  it("asks each fact once when all are right, and nothing comes back later", () => {
    const { order, all } = play(6, () => false);
    expect(order).toEqual([0, 1, 2, 3, 4, 5]);
    expect(all.every((s) => s.due === null)).toBe(true);
  });
  it("brings a miss back after three others, until right twice, and again from the next day", () => {
    const { order, all } = play(6, (i, nth) => i === 1 && nth === 1);
    expect(order).toHaveLength(8);
    const at = order.flatMap((x, k) => (x === 1 ? [k] : []));
    expect(at).toHaveLength(3);
    expect(at[1]! - at[0]!).toBe(4);
    expect(all[1]!.due).toBe("2027-01-03");
  });
  it("never asks the same fact twice in a row while another can go between", () => {
    for (const n of [2, 4, 6]) {
      const { order } = play(n, (i, nth) => i === n - 1 && nth < 3);
      expect(order.every((x, k) => k === 0 || x !== order[k - 1])).toBe(true);
    }
  });
  it("always ends: a fact missed four times waits for another day", () => {
    const { order, all } = play(6, () => true);
    expect(order).toHaveLength(24);
    expect(all.every((s) => s.parked && s.due === "2027-01-03")).toBe(true);
    expect(roundOver(all)).toBe(true);
  });
  it("has nothing to ask without facts", () => {
    expect(nextInRound([])).toBeNull();
    expect(factsLeft([])).toBe(0);
  });
  it("the sort before the lesson doesn't count as asked", () => {
    expect(factOver({ ...newFactState(), sort: "right" })).toBe(false);
  });
});

describe("missed facts on later days", () => {
  const due = (on: string): FactState => ({ ...newFactState(), due: on });
  it("comes back after 1, 3 and 7 days, then not again", () => {
    let s = due("2027-01-03");
    expect(dueNow([s], "2027-01-02")).toEqual([]);
    expect(dueNow([s], "2027-01-03")).toEqual([0]);
    s = answerDue(s, true, "2027-01-03");
    expect(s.due).toBe("2027-01-06");
    s = answerDue(s, true, "2027-01-06");
    expect(s.due).toBe("2027-01-13");
    expect(answerDue(s, true, "2027-01-13").due).toBeNull();
  });
  it("a miss is asked once more the same day, and starts again from the next day", () => {
    const today = "2027-01-06";
    let all = [{ ...due("2027-01-05"), box: 1 }, due("2027-01-06")];
    all = [answerDue(all[0]!, false, today), all[1]!];
    expect(dueNow(all, today)).toEqual([1, 0]);
    all = [answerDue(all[0]!, true, today), all[1]!];
    expect(all[0]).toMatchObject({ box: 0, due: "2027-01-07" });
    expect(dueNow(all, today)).toEqual([1]);
  });
  it("brings back six a day at most, the longest waiting first, misses included", () => {
    let all = Array.from({ length: 9 }, (_, i) => due(`2027-01-0${9 - i}`));
    const today = "2027-01-10";
    expect(dueNow(all, today)).toEqual([8, 7, 6, 5, 4, 3]);
    let asked = 0;
    for (let i = dueNow(all, today)[0]; i !== undefined; i = dueNow(all, today)[0]) {
      const k = i;
      all = all.map((s, j) => (j === k ? answerDue(s, false, today) : s));
      if (++asked > 50) break;
    }
    expect(asked).toBe(12);
  });
});

describe("the questions written", () => {
  it("refuses a missing question, a long answer and a question with its answer in it", () => {
    const ok = { question: "What holds the layers of graphite?", answer: "weak forces" };
    expect(recallProblems([ok, { question: "Which form of carbon is hardest?", answer: "diamond" }])).toEqual([]);
    expect(recallProblems([ok])).toHaveLength(1);
    expect(recallProblems([ok, { question: "Which?", answer: "x".repeat(200) }])).toHaveLength(1);
    expect(recallProblems([ok, { question: "Is diamond the hardest?", answer: "diamond" }])).toHaveLength(1);
  });
});

describe("in one sitting (Fast + Learner Track, owner 2027-01-02)", () => {
  const missed = (sameDay: boolean) => {
    let all = fresh(1);
    for (const ok of [false, true, true]) all = answerInRound(all, 0, ok, DAY, sameDay);
    return all;
  };
  it("brings a miss back the same day instead of the next", () => {
    expect(dueNow(missed(true), DAY)).toEqual([0]);
    expect(dueNow(missed(false), DAY)).toEqual([]);
    expect(dueNow(missed(false), DAY, { everything: true })).toEqual([0]);
  });
  it("has no daily limit", () => {
    const many = Array.from({ length: 12 }, () => missed(true)[0]!);
    expect(dueNow(many, DAY)).toHaveLength(6);
    expect(dueNow(many, DAY, { quick: true })).toHaveLength(12);
  });
});
