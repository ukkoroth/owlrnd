import { describe, expect, it } from "vitest";
import {
  currentStage,
  dayWindow,
  examStage,
  firstLastLine,
  nextStage,
  renderDailyEmail,
  scoreStrip,
  startOfDayIn,
  subjectLine,
  worthSending,
  type StageInput,
  type StageTopic,
  type TrackDay,
} from "./dailyEmail";
import { sampleDailyEmail } from "./dailyEmailSample";
import type { TestPrepState } from "./testPrep";

describe("days in a time zone", () => {
  it("starts the day at local midnight", () => {
    expect(startOfDayIn("2026-12-16", "Asia/Kolkata").toISOString()).toBe("2026-12-15T18:30:00.000Z");
    expect(startOfDayIn("2026-12-16", "UTC").toISOString()).toBe("2026-12-16T00:00:00.000Z");
    expect(startOfDayIn("2026-12-16", "America/New_York").toISOString()).toBe("2026-12-16T05:00:00.000Z");
  });

  it("handles the days clocks change: 23 and 25 hours long", () => {
    const spring = dayWindow("2026-03-29", "Europe/London");
    expect(spring.start.toISOString()).toBe("2026-03-29T00:00:00.000Z");
    expect((spring.end.getTime() - spring.start.getTime()) / 3_600_000).toBe(23);
    const autumn = dayWindow("2026-10-25", "Europe/London");
    expect(autumn.start.toISOString()).toBe("2026-10-24T23:00:00.000Z");
    expect((autumn.end.getTime() - autumn.start.getTime()) / 3_600_000).toBe(25);
  });

  it("counts an exam at 23:59 local on that day, not the next", () => {
    const { start, end } = dayWindow("2026-12-16", "Asia/Kolkata");
    const late = new Date("2026-12-16T18:29:00Z"); // 23:59 in Kolkata
    expect(late >= start && late < end).toBe(true);
    const next = new Date("2026-12-16T18:31:00Z"); // 00:01 the next day
    expect(next < end).toBe(false);
  });
});

const topic = (strength: StageTopic["strength"], mastered = false, revisionOnly = false): StageTopic => ({ name: "t", strength, mastered, revisionOnly });
const strongs = (n: number) => Array.from({ length: n }, () => topic("strong"));
const weaks = (n: number) => Array.from({ length: n }, () => topic("needs_work"));
const input = (over: Partial<StageInput> = {}): StageInput => ({
  status: "active",
  coverage: "all_strong",
  topics: [...strongs(5), ...weaks(3)],
  goalProgress: 0,
  goalRunLength: 3,
  goalThreshold: 8,
  testPrep: null,
  ...over,
});
const prep = (over: Partial<TestPrepState> = {}): TestPrepState => ({ prepId: "p", step: "practice", round: 2, kind: "practice", cleared: 1, weak: 3, ready: null, hold: null, closed: false, ...over });

describe("track stages", () => {
  it("names each exam's stage from its flags", () => {
    expect(examStage({ endGame: false, testPrepRound: null, testPrepKind: null })).toBe("building_up");
    expect(examStage({ endGame: true, testPrepRound: null, testPrepKind: null })).toBe("end_game");
    expect(examStage({ endGame: false, testPrepRound: 2, testPrepKind: "practice" })).toBe("test_prep");
    expect(examStage({ endGame: false, testPrepRound: 5, testPrepKind: "mock" })).toBe("mock_test");
  });

  it("is in the end-game once every topic is done and the run has begun", () => {
    expect(currentStage(input({ topics: strongs(8), goalProgress: 1 }))).toBe("last_exams");
    expect(currentStage(input({ topics: strongs(8), goalProgress: 0 }))).toBe("building_up");
    expect(currentStage(input({ topics: [...strongs(7), ...weaks(1)], goalProgress: 2 }))).toBe("end_game"); // a topic left: Level up
    expect(currentStage(input({ coverage: "all_mastered", topics: strongs(8), goalProgress: 2 }))).toBe("building_up");
    expect(nextStage(input({ topics: strongs(8) }), "building_up", "Scout", true)).toEqual({ name: "End-game", needs: "when an exam scores 8 or more." });
    expect(nextStage(input({ topics: [...strongs(7), ...weaks(1)], goalProgress: 1 }), "end_game", "Scout", true)).toEqual({ name: "End-game", needs: "when the last topic is strong." });
    expect(nextStage(input({ topics: strongs(8), goalProgress: 2 }), "last_exams", "Scout", true)?.name).toBe("Goal reached");
  });

  it("is building up until only a few topics are left, then Level up", () => {
    expect(currentStage(input())).toBe("building_up"); // 3 of 8 left; the end-game allows 2
    expect(currentStage(input({ topics: [...strongs(6), ...weaks(2)] }))).toBe("end_game");
  });

  it("on a mastery track counts only mastered topics as done", () => {
    const topics = [...Array.from({ length: 6 }, () => topic("strong", true)), topic("strong", false), topic("strong", false), topic("needs_work")];
    expect(currentStage(input({ coverage: "all_mastered", topics }))).toBe("building_up"); // 3 not mastered
    expect(currentStage(input({ coverage: "all_strong", topics }))).toBe("end_game"); // only 1 not strong
  });

  it("follows the goal and test prep", () => {
    expect(currentStage(input({ status: "goal_reached" }))).toBe("goal_reached");
    expect(currentStage(input({ status: "goal_reached", testPrep: prep() }))).toBe("test_prep");
    expect(currentStage(input({ status: "goal_reached", testPrep: prep({ step: "mock", kind: "mock" }) }))).toBe("mock_test");
    expect(currentStage(input({ status: "goal_reached", testPrep: prep({ step: "mock", kind: "mock", ready: { score: 9, at: new Date() } }) }))).toBe("ready");
    expect(currentStage(input({ status: "goal_reached", testPrep: prep({ step: "full_marks", kind: "mock" }) }))).toBe("completed");
    expect(currentStage(input({ status: "goal_reached", testPrep: prep({ closed: true }) }))).toBe("completed");
    expect(currentStage(input({ status: "paused" }))).toBe("paused");
  });

  it("says what the next stage needs", () => {
    expect(nextStage(input(), "building_up", "Scout", true)).toEqual({ name: "Level up", needs: "when 1 more topic is strong (6 of 8)." });
    expect(nextStage(input({ topics: [...strongs(4), ...weaks(5)] }), "building_up", "Jem", true)?.needs).toBe("when 3 more topics are strong (7 of 9).");
    expect(nextStage(input({ topics: [...strongs(6), ...weaks(2)], goalProgress: 1 }), "end_game", "Scout", true)?.needs).toBe("when the last 2 topics are strong.");
    expect(nextStage(input({ topics: strongs(8), goalProgress: 2 }), "building_up", "Scout", true)).toEqual({ name: "Goal reached", needs: "when 1 more exam scores 8 or more in a row." });
    expect(nextStage(input(), "goal_reached", "Scout", true)?.needs).toContain("you add topics");
    expect(nextStage(input(), "goal_reached", "Scout", false)?.needs).not.toContain("you add topics");
    expect(nextStage(input({ testPrep: prep() }), "test_prep", "Scout", true)).toEqual({ name: "Mock test", needs: "when 2 more topics are cleared." });
    expect(nextStage(input(), "mock_test", "Scout", true)).toEqual({ name: "Ready for the test", needs: "at 8 or more on a mock test." });
    expect(nextStage(input(), "ready", "Scout", true)?.name).toBe("Completed");
    expect(nextStage(input(), "completed", "Scout", true)).toBeNull();
    expect(nextStage(input(), "paused", "Scout", true)).toBeNull();
  });

  it("says mastered on a mastery track", () => {
    const topics = [...Array.from({ length: 5 }, () => topic("strong", true)), ...weaks(3)];
    expect(nextStage(input({ coverage: "all_mastered", topics }), "building_up", "Scout", true)?.needs).toBe("when 1 more topic is mastered (6 of 8).");
  });
});

describe("the email", () => {
  const model = sampleDailyEmail();

  it("is sent only after a day with practice", () => {
    expect(worthSending(model)).toBe(true);
    expect(worthSending({ ...model, children: model.children.map((c) => ({ ...c, tracks: [] })) })).toBe(false);
  });

  it("sums up each child in the subject", () => {
    expect(subjectLine(model)).toBe("Yesterday on owlrnd: Scout did 26 exams and reached a goal · Jem had a quiet day");
    const one = { ...model, children: [model.children[1]!, { ...model.children[1]!, name: "Ann" }, { ...model.children[1]!, name: "Bo" }, model.children[0]!] };
    expect(subjectLine(one)).toBe("Yesterday on owlrnd: 1 of 4 children practised");
  });

  it("compares the first and last 3 exams only on a busy track", () => {
    const t = model.children[0]!.tracks[0]!;
    expect(firstLastLine(t)).toBe("First 3 exams averaged 5.7, last 3 averaged 8.7.");
    expect(firstLastLine({ ...t, exams: t.exams.slice(0, 5) } as TrackDay)).toBeNull();
  });

  it("wraps the score strip in rows of 10 with a stage bar under each run", () => {
    const html = scoreStrip(model.children[0]!.tracks[0]!.exams);
    expect(html.match(/<table/g)).toHaveLength(2);
    expect(html.indexOf("Building up")).toBeLessThan(html.indexOf("Level up"));
    // The bar row comes after the score cells.
    expect(html.lastIndexOf(">9<")).toBeLessThan(html.lastIndexOf("Level up"));
  });

  it("escapes names typed by people", () => {
    const bad = { ...model, children: [{ ...model.children[0]!, name: "<b>Scout</b>" }] };
    const { html } = renderDailyEmail(bad);
    expect(html).not.toContain("<b>Scout</b>");
    expect(html).toContain("&lt;b&gt;Scout&lt;/b&gt;");
  });

  it("has a plain-text part with the same facts and the stop link", () => {
    const { text, html } = renderDailyEmail(model);
    expect(text).toContain("Now: Goal reached -> Next: Test prep or new topics");
    expect(text).toContain("Needs work: Role of chlorophyll: wrong in 7 of 12 exams");
    expect(text).toContain("No practice yesterday. Algebra exam 3 is ready.");
    expect(text).toContain(model.stopUrl);
    expect(html).toContain("Stop these daily emails");
    expect(html).toContain("See Scout's tracks");
  });

  it("leaves out links and settings for a parent without an account", () => {
    const consent = { ...model, settingsUrl: null, children: model.children.map((c) => ({ ...c, tracksUrl: null })) };
    const { html } = renderDailyEmail(consent);
    expect(html).not.toContain("tracks</a>");
    expect(html).not.toContain("Email settings");
  });
});
