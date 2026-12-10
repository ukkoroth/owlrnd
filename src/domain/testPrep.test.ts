import { describe, expect, it } from "vitest";
import { examLabel, followUpPlan, testPrepButtonLabel, testPrepStatus, type TestPrepState, nextStep, offersTestPrep, rankTopics, testPrepPlan, type HistoryAnswer } from "./testPrep";

const opts = { questions: 10, retries: 2, maxPerTopic: 4, harderShare: 0.1, recencyDecay: 0.85, maxRounds: 3, followUp: { min: 4, max: 6 }, sheet: { minPoints: 3, maxPoints: 8, missesRead: 24 } };
const topics = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `T${i + 1}`, name: `Topic ${i + 1}` }));
const a = (topicKey: string, exam: number, correct: boolean, prompt = `${topicKey} q${exam}`, type: HistoryAnswer["type"] = "short"): HistoryAnswer => ({ topicKey, exam, correct, prompt, type });
const count = (plan: { topicKey: string }[], key: string) => plan.filter((s) => s.topicKey === key).length;

describe("test prep: ranking over the whole history", () => {
  it("puts the most missed topics first, and an old miss still counts", () => {
    const history = [a("T1", 1, false), a("T1", 2, true), a("T1", 9, true), a("T2", 1, true), a("T2", 9, true), a("T3", 8, false), a("T3", 9, false)];
    const ranks = rankTopics(topics(3), history, opts);
    expect(ranks.map((r) => r.key)).toEqual(["T3", "T1", "T2"]);
    expect(ranks.find((r) => r.key === "T1")!.missed).toBe(1);
    expect(ranks.find((r) => r.key === "T2")!.share).toBe(0);
  });

  it("weighs recent misses more than old ones", () => {
    const history = [a("T1", 1, false), a("T1", 10, true), a("T2", 1, true), a("T2", 10, false)];
    expect(rankTopics(topics(2), history, opts).map((r) => r.key)).toEqual(["T2", "T1"]);
  });

  it("counts a topic never answered as half missed", () => {
    const ranks = rankTopics(topics(2), [a("T1", 1, true)], opts);
    expect(ranks[0]).toMatchObject({ key: "T2", answered: 0, share: 0.5 });
  });
});

describe("test prep: round 1", () => {
  it("gives most questions to hard topics, at least one harder question to a clean topic, and two retries", () => {
    const history = [a("T1", 1, false, "Find the HCF of 12 and 18"), a("T1", 2, false, "HCF of 8 and 20"), a("T2", 3, false, "Factorise x^2-9", "multiple_choice"), a("T3", 1, false), a("T4", 1, true), a("T5", 1, true)];
    const plan = testPrepPlan(rankTopics(topics(5), history, opts), history, opts);
    expect(plan).toHaveLength(10);
    expect(count(plan, "T1") + count(plan, "T2") + count(plan, "T3")).toBe(9);
    expect(count(plan, "T1")).toBeGreaterThanOrEqual(count(plan, "T3"));
    expect(plan.filter((s) => s.harder)).toHaveLength(1);
    expect(plan.find((s) => s.harder)!.topicKey).toMatch(/T4|T5/);
    expect(plan.filter((s) => s.retryOf).map((s) => s.retryOf).sort()).toEqual(["Factorise x^2-9", "HCF of 8 and 20"]);
    expect(plan.find((s) => s.retryOf === "Factorise x^2-9")!.type).toBe("multiple_choice");
  });

  it("puts multiple choice first", () => {
    const history = [a("T1", 1, false), a("T2", 1, false), a("T3", 1, true)];
    const plan = testPrepPlan(rankTopics(topics(3), history, opts), history, opts);
    const firstShort = plan.findIndex((s) => s.type === "short");
    expect(plan.slice(firstShort).every((s) => s.type === "short")).toBe(true);
  });

  it("asks at most 4 on one topic, and gives the rest to harder questions on the other topics", () => {
    const history = [a("T1", 1, false), a("T1", 2, false), a("T2", 1, true), a("T3", 1, true)];
    const plan = testPrepPlan(rankTopics(topics(3), history, opts), history, opts);
    expect(plan).toHaveLength(10);
    expect(count(plan, "T1")).toBe(4);
    expect(plan.filter((s) => s.harder)).toHaveLength(6);
    expect(count(plan, "T2")).toBe(3);
  });

  it("lets the cap give way when every topic was missed", () => {
    const history = [a("T1", 1, false), a("T2", 1, false)];
    const plan = testPrepPlan(rankTopics(topics(2), history, opts), history, opts);
    expect(count(plan, "T1") + count(plan, "T2")).toBe(10);
  });

  it("spreads harder questions over every topic when nothing was ever missed", () => {
    const history = [a("T1", 1, true), a("T2", 1, true), a("T3", 1, true)];
    const plan = testPrepPlan(rankTopics(topics(3), history, opts), history, opts);
    expect(plan).toHaveLength(10);
    expect(plan.every((s) => s.harder && !s.retryOf)).toBe(true);
    expect(new Set(plan.map((s) => s.topicKey)).size).toBe(3);
  });

  it("has no harder questions when every topic was missed at some point", () => {
    const history = [a("T1", 1, false), a("T2", 1, false)];
    const plan = testPrepPlan(rankTopics(topics(2), history, opts), history, opts);
    expect(plan.some((s) => s.harder)).toBe(false);
    expect(plan).toHaveLength(10);
  });
});

describe("test prep: later rounds", () => {
  const ranks = rankTopics(topics(3), [a("T1", 1, false), a("T2", 1, false), a("T3", 1, true)], opts);

  it("rewords each miss, and tops up to 4 on the same topics", () => {
    const plan = followUpPlan([{ topicKey: "T2", type: "short", prompt: "p1" }], ranks, opts);
    expect(plan).toHaveLength(4);
    expect(plan.every((s) => s.topicKey === "T2")).toBe(true);
    expect(plan.filter((s) => s.retryOf)).toEqual([{ topicKey: "T2", type: "short", retryOf: "p1" }]);
  });

  it("asks at most 6, hardest topics first", () => {
    const missed = Array.from({ length: 8 }, (_, i) => ({ topicKey: i < 4 ? "T2" : "T1", type: "short" as const, prompt: `p${i}` }));
    const plan = followUpPlan(missed, ranks, opts);
    expect(plan).toHaveLength(6);
    expect(count(plan, "T1")).toBe(4);
  });

  it("has no round when nothing was missed", () => {
    expect(followUpPlan([], ranks, opts)).toEqual([]);
  });

  it("says what comes next", () => {
    expect(nextStep([], opts)).toBe("first_round");
    expect(nextStep([{ round: 1, status: "in_progress", missed: 0 }], opts)).toBe("wait");
    expect(nextStep([{ round: 1, status: "marked", missed: 3 }], opts)).toBe("next_round");
    expect(nextStep([{ round: 1, status: "marked", missed: 3 }, { round: 2, status: "marked", missed: 0 }], opts)).toBe("ready");
    expect(nextStep([1, 2, 3].map((round) => ({ round, status: "marked" as const, missed: 1 })), opts)).toBe("all_rounds");
  });
});

describe("test prep: labels and availability", () => {
  it("names a test prep paper by its round", () => {
    expect(examLabel({ number: 7, testPrepRound: null })).toBe("Exam 7");
    expect(examLabel({ number: 38, testPrepRound: 2 })).toBe("Test prep · round 2");
  });
  it("is offered on finished tracks only", () => {
    expect(["active", "paused", "goal_reached", "archived"].filter(offersTestPrep)).toEqual(["goal_reached"]);
  });
});

describe("test prep status on a finished track (owner, 2026-12-10)", () => {
  const at = (step: TestPrepState["step"], round = 2, hold: TestPrepState["hold"] = null): TestPrepState => ({ step, round, day: "2026-12-10", hold });
  it("says where it stands and continues while it is under way", () => {
    expect(testPrepStatus(at("take"))).toBe("Test prep · round 2 to take");
    expect(testPrepStatus(at("writing"))).toBe("Test prep · round 2 being prepared");
    expect(testPrepStatus(at("writing", 2, "allowance"))).toBe("Test prep · round 2 on hold");
    expect(testPrepStatus(at("marking"))).toBe("Test prep · round 2 being marked");
    expect(testPrepStatus(at("next_round", 1))).toBe("Test prep · round 2 to start");
    expect(testPrepStatus(at("all_rounds", 3))).toBe("Test prep · all 3 rounds taken");
    expect(testPrepStatus(at("ready"))).toBeNull();
    expect(testPrepStatus(null)).toBeNull();
    expect(testPrepButtonLabel(at("take"))).toBe("Continue test prep");
    expect(testPrepButtonLabel(at("next_round"))).toBe("Continue test prep");
    expect(testPrepButtonLabel(at("ready"))).toBe("Test prep");
    expect(testPrepButtonLabel(null)).toBe("Test prep");
  });
});
