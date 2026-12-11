import { describe, expect, it } from "vitest";
import {
  examLabel,
  mockPlan,
  nextStep,
  offersTestPrep,
  practicePlan,
  rankTopics,
  readiness,
  testPrepButtonLabel,
  testPrepGoing,
  testPrepOnToday,
  testPrepPlan,
  testPrepStatus,
  topicProgress,
  type HistoryAnswer,
  type PrepAnswer,
  type RoundState,
  type TestPrepState,
} from "./testPrep";

const opts = {
  questions: 10,
  retries: 2,
  maxPerTopic: 4,
  harderShare: 0.1,
  recencyDecay: 0.85,
  clearStreak: 2,
  weakWindow: 5,
  perTopic: 2,
  round: { min: 4, max: 10 },
  stuckAfter: 2,
  mock: { questions: 10 },
  sheet: { minPoints: 3, maxPoints: 8, missesRead: 24 },
};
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

describe("test prep: clearing topics (owner, 2026-12-10)", () => {
  const p = (topicKey: string, round: number, correct: boolean, easier = false): PrepAnswer => ({ topicKey, round, correct, easier, prompt: `${topicKey} r${round}`, type: "short" });
  const before = [a("T1", 1, false), a("T2", 1, true), a("T3", 1, true)];
  const of = (prep: PrepAnswer[], key: string) => topicProgress(topics(3), before, prep, opts).find((t) => t.key === key)!;

  it("counts a topic as weak only when missed in its last 5 answers before test prep (owner, 2026-12-10)", () => {
    // Chemical reactions, the real pattern: Direct combination missed often early, then right for 30 answers.
    const seq = (key: string, s: string) => [...s].map((c, i) => a(key, i + 1, c === "✓"));
    const before = [
      ...seq("T1", "✗✓✗✗✓✗✓✗✗✗✓✗✓✓✓✓✓✓✓✓✓✓✓✓✓✓✓✓✓✓✓"), // Direct combination: cleared
      ...seq("T2", "✓✓✗✓✗✓✗✓✗✓✓✗✓✓✓✓✗✓✓✓✓✓✗✓✓"), // Reactivity series: last 5 ✓✓✗✓✓, weak
      ...seq("T3", "✓✓✓✓✗"), // missed on the latest answer: weak
      ...seq("T4", "✗✓✓✓✓✓"), // the miss is 6 answers back: not weak
    ];
    expect(topicProgress(topics(4), before, [], opts).map((t) => t.weak)).toEqual([false, true, true, false]);
  });

  it("needs every recently missed topic, or one never answered, to be right 2 times in a row", () => {
    expect(of([], "T1")).toMatchObject({ weak: true, streak: 0, cleared: false });
    expect(of([], "T2")).toMatchObject({ weak: false });
    expect(topicProgress(topics(4), before, [], opts)[3]).toMatchObject({ key: "T4", weak: true }); // never answered
    expect(of([p("T1", 1, true)], "T1").cleared).toBe(false);
    expect(of([p("T1", 1, true), p("T1", 2, true)], "T1").cleared).toBe(true);
  });

  it("starts again after a miss, in a mock test too", () => {
    expect(of([p("T1", 1, true), p("T1", 1, false), p("T1", 2, true)], "T1")).toMatchObject({ streak: 1, cleared: false });
    expect(of([p("T1", 1, true), p("T1", 2, true), p("T1", 3, false)], "T1").cleared).toBe(false);
  });

  it("makes a clean topic weak once it is missed in test prep", () => {
    expect(of([p("T2", 1, false)], "T2")).toMatchObject({ weak: true, cleared: false });
  });

  it("doesn't count easier questions towards clearing", () => {
    expect(of([p("T1", 1, true, true), p("T1", 1, true)], "T1")).toMatchObject({ streak: 1, cleared: false });
    expect(of([p("T1", 1, true, true), p("T1", 1, true), p("T1", 2, true)], "T1").cleared).toBe(true);
  });

  it("calls a topic stuck when it was missed in 2 rounds in a row", () => {
    expect(of([p("T1", 1, false)], "T1").stuck).toBe(false);
    expect(of([p("T1", 1, false), p("T1", 2, true), p("T1", 2, false)], "T1").stuck).toBe(true);
    expect(of([p("T1", 1, false), p("T1", 2, true), p("T1", 2, true)], "T1").stuck).toBe(false);
  });
});

describe("test prep: practice rounds", () => {
  const p = (topicKey: string, round: number, correct: boolean): PrepAnswer => ({ topicKey, round, correct, easier: false, prompt: `${topicKey} r${round}`, type: "short" });
  const miss = (key: string) => ({ prompt: `last miss on ${key}`, type: "multiple_choice" as const });

  it("asks 2 on each topic not cleared, starting with a new wording of its latest miss, and tops up with cleared ones", () => {
    const before = [a("T1", 1, false), a("T2", 1, false), a("T3", 1, true)];
    const progress = topicProgress(topics(3), before, [p("T2", 1, true), p("T2", 1, true)], opts);
    const plan = practicePlan(progress, miss, opts);
    expect(plan).toHaveLength(4);
    expect(count(plan, "T1")).toBe(3); // 2, then the top-up goes round the open topics after the cleared one
    expect(count(plan, "T2")).toBe(1); // cleared: one question to keep it fresh
    expect(count(plan, "T3")).toBe(0); // never missed
    expect(plan.filter((s) => s.retryOf)).toEqual([{ topicKey: "T1", type: "multiple_choice", retryOf: "last miss on T1" }]);
  });

  it("takes at most 10 questions, hardest topics first", () => {
    const progress = topicProgress(topics(7), [], [], opts); // nothing answered yet: all weak
    const plan = practicePlan(progress, () => null, opts);
    expect(plan).toHaveLength(10);
    expect(new Set(plan.map((s) => s.topicKey))).toEqual(new Set(["T1", "T2", "T3", "T4", "T5"]));
  });

  it("explains a stuck topic first, with a question a level easier", () => {
    const before = [a("T1", 1, false), a("T2", 1, true)];
    const progress = topicProgress(topics(2), before, [p("T1", 1, false), p("T1", 2, false)], opts);
    const plan = practicePlan(progress, miss, opts);
    const t1 = plan.filter((s) => s.topicKey === "T1");
    expect(t1[0]).toEqual({ topicKey: "T1", type: "multiple_choice", easier: true, explain: true });
    expect(t1[1]).toMatchObject({ retryOf: "last miss on T1" });
    expect(t1.filter((s) => s.easier)).toHaveLength(1);
  });

  it("has no practice round when every weak topic is cleared", () => {
    const progress = topicProgress(topics(1), [a("T1", 1, false)], [p("T1", 1, true), p("T1", 2, true)], opts);
    expect(practicePlan(progress, miss, opts)).toEqual([]);
  });

  it("replays Agni's Hydrogen test prep: 2 of the 3 topics stuck, nothing cleared, a practice round with notes next", () => {
    // T1 Bosch process, T2 Physical properties, T3 reducing agent (each missed once before), T4 never missed.
    const before = [a("T1", 3, false), a("T1", 4, true), a("T2", 2, false), a("T2", 5, true), a("T3", 6, false), a("T3", 7, true), a("T4", 1, true)];
    const r = (round: number, list: [string, boolean][]) => list.map(([k, ok]) => p(k, round, ok));
    const prep = [
      ...r(1, [["T3", true], ["T3", true], ["T1", true], ["T1", false], ["T4", true], ["T3", false], ["T3", false], ["T1", false], ["T1", true], ["T2", false]]),
      ...r(2, [["T1", true], ["T3", false], ["T3", true], ["T1", false], ["T2", true]]),
      ...r(3, [["T3", false], ["T1", false], ["T3", false], ["T1", true]]),
    ];
    const progress = topicProgress(topics(4), before, prep, opts);
    expect(progress.filter((t) => t.weak).map((t) => t.key)).toEqual(["T1", "T2", "T3"]);
    expect(progress.filter((t) => t.cleared)).toEqual([]);
    expect(progress.filter((t) => t.stuck).map((t) => t.key)).toEqual(["T1", "T3"]);
    const rounds: RoundState[] = [1, 2, 3].map((round) => ({ round, kind: "practice", status: "marked", missed: 1, score: 5, markedAt: null }));
    expect(nextStep(rounds, progress)).toBe("practice");
    const plan = practicePlan(progress, miss, opts);
    expect(plan).toHaveLength(6);
    expect(plan.filter((s) => s.explain).map((s) => s.topicKey).sort()).toEqual(["T1", "T3"]);
  });
});

describe("test prep: mock tests and ready", () => {
  const round = (n: number, kind: RoundState["kind"], missed: number, score = 10 - missed, status: RoundState["status"] = "marked"): RoundState => ({ round: n, kind, status, missed, score, markedAt: new Date(`2026-12-1${n}T10:00:00Z`) });
  const cleared = topicProgress(topics(1), [a("T1", 1, false)], [{ topicKey: "T1", round: 1, correct: true, easier: false, prompt: "x", type: "short" }, { topicKey: "T1", round: 2, correct: true, easier: false, prompt: "y", type: "short" }], opts);
  const open = topicProgress(topics(1), [a("T1", 1, false)], [], opts);

  it("covers every topic, hardest first, at the normal level", () => {
    const ranks = rankTopics(topics(12), [a("T12", 1, false)], opts);
    const plan = mockPlan(ranks, opts);
    expect(plan).toHaveLength(10);
    expect(plan.some((s) => s.topicKey === "T12")).toBe(true);
    expect(plan.some((s) => s.harder || s.easier || s.retryOf)).toBe(false);
    expect(mockPlan(rankTopics(topics(3), [], opts), opts).map((s) => s.topicKey).sort()).toEqual(["T1", "T1", "T1", "T1", "T2", "T2", "T2", "T3", "T3", "T3"]);
  });

  it("has no round limit: practice while a topic is open, then a mock test, until full marks", () => {
    expect(nextStep([], open)).toBe("first_round");
    expect(nextStep([round(1, "practice", 2, 8, "in_progress")], open)).toBe("wait");
    const many = Array.from({ length: 12 }, (_, i) => round(i + 1, "practice", 1));
    expect(nextStep(many, open)).toBe("practice");
    expect(nextStep([round(1, "practice", 0)], cleared)).toBe("mock");
    expect(nextStep([round(1, "practice", 0), round(2, "mock", 1)], open)).toBe("practice"); // the mock's miss reopened a topic
    expect(nextStep([round(1, "practice", 0), round(2, "mock", 1), round(3, "practice", 0)], cleared)).toBe("mock");
    expect(nextStep([round(1, "practice", 0), round(2, "mock", 0)], cleared)).toBe("full_marks");
  });

  it("is ready once the latest mock test reaches the goal, with that mark", () => {
    expect(readiness([round(1, "practice", 0)], 8)).toBeNull();
    expect(readiness([round(1, "mock", 3)], 8)).toBeNull();
    expect(readiness([round(1, "mock", 2), round(2, "practice", 0)], 8)).toMatchObject({ score: 8 });
    expect(readiness([round(1, "mock", 1), round(2, "practice", 0), round(3, "mock", 4)], 8)).toBeNull(); // the latest one counts
    expect(readiness([round(1, "mock", 0)], 8)).toMatchObject({ score: 10 });
  });
});

describe("test prep: labels and availability", () => {
  it("names a test prep paper by its round", () => {
    expect(examLabel({ number: 7, testPrepRound: null })).toBe("Exam 7");
    expect(examLabel({ number: 38, testPrepRound: 2 })).toBe("Test prep · round 2");
    expect(examLabel({ number: 41, testPrepRound: 5, testPrepKind: "mock" })).toBe("Test prep · round 5 · mock test");
  });
  it("is offered on finished tracks only", () => {
    expect(["active", "paused", "goal_reached", "archived"].filter(offersTestPrep)).toEqual(["goal_reached"]);
  });
});

describe("test prep status on a finished track (owner, 2026-12-10)", () => {
  const at = (step: TestPrepState["step"], round = 2, more: Partial<TestPrepState> = {}): TestPrepState => ({ prepId: "p", step, round, kind: "practice", cleared: 1, weak: 3, ready: null, hold: null, closed: false, ...more });
  it("marked as completed at any stage: no longer under way (owner, 2026-12-11)", () => {
    expect(testPrepStatus(at("practice", 3, { closed: true }))).toBe("Test prep · stopped at round 3");
    expect(testPrepStatus(at("practice", 9, { closed: true, ready: { score: 8, at: new Date() } }))).toBe("Test prep · stopped at 8/10");
    expect(testPrepStatus(at("full_marks", 9, { kind: "mock", closed: true }))).toBe("Test prep · completed");
    expect(testPrepGoing(at("practice", 3, { closed: true }))).toBe(false);
    expect(testPrepButtonLabel(at("take", 3, { closed: true }))).toBe("Test prep");
    expect(testPrepOnToday(at("take", 3, { closed: true }))).toBe(false);
    expect(testPrepOnToday(at("full_marks", 3, { kind: "mock" }))).toBe(true);
  });
  it("says where it stands and continues until a mock test gets full marks", () => {
    expect(testPrepStatus(at("take"))).toBe("Test prep · round 2 to take");
    expect(testPrepStatus(at("take", 5, { kind: "mock" }))).toBe("Test prep · mock test to take");
    expect(testPrepStatus(at("writing"))).toBe("Test prep · round 2 being prepared");
    expect(testPrepStatus(at("writing", 2, { hold: "allowance" }))).toBe("Test prep · round 2 on hold");
    expect(testPrepStatus(at("marking"))).toBe("Test prep · round 2 being marked");
    expect(testPrepStatus(at("practice"))).toBe("Test prep · 1 of 3 topics cleared");
    expect(testPrepStatus(at("mock", 4, { kind: "mock" }))).toBe("Test prep · mock test to start");
    expect(testPrepStatus(at("mock", 6, { kind: "mock", ready: { score: 9, at: new Date() } }))).toBe("Test prep · mock test again, for full marks");
    expect(testPrepStatus(at("full_marks"))).toBeNull();
    expect(testPrepStatus(null)).toBeNull();
    expect(testPrepButtonLabel(at("take"))).toBe("Continue test prep");
    expect(testPrepButtonLabel(at("practice"))).toBe("Continue test prep");
    expect(testPrepButtonLabel(at("full_marks"))).toBe("Test prep");
    expect(testPrepButtonLabel(null)).toBe("Test prep");
  });
});
