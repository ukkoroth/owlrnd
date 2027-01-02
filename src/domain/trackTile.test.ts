import { describe, expect, it } from "vitest";
import { trackTile, type TilePlace, type TileTrack } from "./trackTile";

const NOW = new Date("2027-01-02T10:00:00Z");
const base: TileTrack = {
  status: "active",
  sample: false,
  failed: false,
  preparing: false,
  hold: null,
  examsTaken: 6,
  testDate: null,
  goalProgress: 0,
  goalRunLength: 3,
  goalThreshold: 8,
  goalCoverage: "all_strong",
  goalReachedAt: null,
  firstExamAt: new Date("2026-12-28T10:00:00Z"),
  topics: [{ strength: "strong", revisionOnly: false }, { strength: "needs_work", revisionOnly: false }, { strength: "not_tested", revisionOnly: false }],
  exam: { number: 7, status: "ready", questionCount: 10, written: 0, endGame: false, checkpoint: false },
  piece: null,
  learn: null,
  extras: { type: "fast", expected: null, minutesLeft: 30, examToday: false, doneToday: false },
  testPrepReady: null,
  testPrepPaper: null,
  testPrepWriting: null,
  testPrepNext: null,
  testPrepState: null,
};
const tile = (over: Partial<TileTrack>, place: TilePlace = "exams", selfManaged = false) => trackTile({ ...base, ...over }, { place, selfManaged, studentName: "Scout", timeZone: "UTC" }, NOW);
const prep = (over: object = {}) => ({ prepId: "p", round: 2, kind: "practice", step: "round", weak: 5, cleared: 3, closed: false, ready: null, ...over }) as unknown as TileTrack["testPrepState"];

describe("a track's card (rules §9j)", () => {
  it("says what comes next, and a parent's card has no button", () => {
    expect(tile({})).toMatchObject({ status: "Active · day 6", tag: null, next: "10 questions, about 10 min", action: { do: "exam", kind: "normal", label: "Start exam 7" } });
    expect(tile({}, "tracks").next).toBe("exam 7 is ready");
    expect(tile({}, "parent").action).toBeNull();
    expect(tile({ firstExamAt: null }).status).toBe("New");
  });
  it("names each stage in one tag", () => {
    const e = base.exam!;
    expect(tile({ exam: null, preparing: true })).toMatchObject({ tag: { text: "Preparing" }, next: "exam 7, ready in a minute", waiting: true, action: null });
    expect(tile({ exam: { ...e, checkpoint: true, questionCount: 3, written: 3 } })).toMatchObject({ tag: { text: "Checkpoint" } });
    expect(tile({ exam: { ...e, endGame: true, questionCount: 6 } })).toMatchObject({ tag: { text: "Level up" }, next: "6 questions on 2 topics left" });
    expect(tile({ piece: { note: "the slip" } })).toMatchObject({ tag: { text: "Lesson first" }, note: "the slip", action: { do: "piece" } });
    expect(tile({ piece: { note: "the slip" } }, "parent")).toMatchObject({ note: null, next: "a short lesson, then exam 7" });
    expect(tile({ status: "paused" })).toMatchObject({ status: "Day 6", tag: { text: "Paused" }, action: null });
  });
  it("calls the last exams before the goal the end-game: every topic done and a good exam in the run", () => {
    const strong = [{ strength: "strong" as const, revisionOnly: false, mastered: true }, { strength: "needs_work" as const, revisionOnly: true }];
    expect(tile({ topics: strong, goalProgress: 1 })).toMatchObject({ tag: { text: "End-game" }, next: "8 or more makes it 2 of 3", run: { good: 1, needed: 3 }, action: { kind: "end_game", label: "Start end-game" } });
    expect(tile({ topics: strong, goalProgress: 2 }, "parent")).toMatchObject({ tag: { text: "End-game" }, next: "exam 7, 8 or more reaches the goal" });
    // No good exam yet, a topic left, strong but not mastered on a mastery track, or a checkpoint: not the end-game.
    expect(tile({ topics: strong, goalProgress: 2, exam: null, preparing: true }).run).toEqual({ good: 2, needed: 3 });
    expect(tile({ topics: strong, goalProgress: 0 }).run).toBeNull();
    expect(tile({ topics: strong, goalProgress: 0 }).action).toMatchObject({ label: "Start exam 7" });
    expect(tile({ goalProgress: 2 }).action).toMatchObject({ label: "Start exam 7" });
    expect(tile({ topics: [{ strength: "strong", revisionOnly: false, mastered: false }], goalCoverage: "all_mastered", goalProgress: 2 }).tag).toBeNull();
    expect(tile({ topics: strong, goalProgress: 2, exam: { ...base.exam!, checkpoint: true, questionCount: 2, written: 2 } })).toMatchObject({ tag: { text: "Checkpoint" }, action: { kind: "checkpoint", label: "Start checkpoint" } });
  });
  it("keeps the next exam startable, but quiet, once the day is done", () => {
    expect(tile({ extras: { ...base.extras, type: "fast_learner", doneToday: true } })).toMatchObject({ tag: { text: "✓ Done for today" }, next: "exam 7 tomorrow", action: { do: "exam", label: "Start exam 7 now", quiet: true } });
  });
  it("lets only whoever holds the account try a failed exam again", () => {
    const failed = { failed: true, exam: null };
    expect(tile(failed, "exams", true).action).toMatchObject({ do: "retry_exam" });
    expect(tile(failed)).toMatchObject({ action: null, next: "exam 7 couldn't be written, your parent can try again" });
  });
  it("offers test prep on a completed track; the parent is told to add topics", () => {
    const done = { status: "goal_reached" as const, exam: null, goalReachedAt: new Date("2027-01-01T10:00:00Z") };
    expect(tile(done)).toMatchObject({ status: "Goal reached on 1 Jan", tag: { text: "✓ Completed" }, next: "test prep, when you like", action: { do: "prep_page" } });
    expect(tile(done, "parent")).toMatchObject({ next: "add topics to continue", action: null });
  });
  it("shows the weak topics cleared in test prep, and the stamp once ready", () => {
    const done = { status: "goal_reached" as const, exam: null, goalReachedAt: NOW };
    const paper = { round: 2, kind: "practice" as const, status: "ready", questionCount: 6 };
    expect(tile({ ...done, testPrepState: prep(), testPrepPaper: paper })).toMatchObject({ tag: { text: "Test prep" }, cleared: { cleared: 3, weak: 5 }, next: "6 questions on weak topics", action: { do: "prep_paper", kind: "round", label: "Start round 2" } });
    expect(tile({ ...done, testPrepState: prep(), testPrepPaper: paper }, "parent").next).toBe("Scout takes round 2 of test prep");
    const next = { round: 4, kind: "practice" as const, notCleared: 1, failed: false };
    expect(tile({ ...done, testPrepState: prep(), testPrepReady: { score: 9 }, testPrepNext: next })).toMatchObject({ status: "Goal reached", stamp: 9, cleared: null, tag: { text: "✓ Ready" }, next: "round 4, for full marks" });
    expect(tile({ ...done, testPrepState: prep({ step: "full_marks" }), testPrepReady: { score: 10 } }).action).toMatchObject({ do: "prep_done" });
  });
});
