import { describe as group, expect, it } from "vitest";
import { describe, groupOf, matters } from "./activityLog";

const parent = { kind: "parent", studentName: "Scout" } as const;
const learner = { kind: "learner" } as const;

group("the Activity page's words (rules §10a)", () => {
  it("says what happened, to whom, on which track and by whom", () => {
    expect(describe({ kind: "track_created", doneBy: "parent", data: { track: "Physics: Light" } }, parent)).toMatchObject({ title: "Track created", line: "Scout · Physics: Light · by you" });
    expect(describe({ kind: "type_changed", doneBy: "learner", data: { track: "Physics: Light", from: "fast", to: "learner" } }, parent).line).toBe("Scout · Physics: Light · by Scout");
    expect(describe({ kind: "track_paused", doneBy: "learner", data: { track: "Physics: Light" } }, learner).line).toBe("Physics: Light · by you");
  });
  it("keeps a removed student's name", () => {
    expect(describe({ kind: "student_removed", doneBy: "parent", data: { student: "Jem" } }, { kind: "parent", studentName: null }).line).toBe("Jem · by you");
  });
  it("gives a goal's scores, and what to do only while the track is still stopped", () => {
    const e = { kind: "goal_reached", doneBy: null, data: { track: "Carbon", goal: { threshold: 8, runLength: 3, coverage: "all_strong" }, scores: [8, 9, 9] } } as const;
    const labels = (stopped: boolean) => describe({ ...e, data: { ...e.data, scores: [...e.data.scores] } }, parent, { stopped, minutes: null }).details;
    expect(labels(true)).toContainEqual(["Last exams", "8, 9 and 9 out of 10"]);
    expect(labels(true).map((d) => d[0])).toContain("Now");
    expect(labels(false).map((d) => d[0])).not.toContain("Now");
  });
  it("shows a raised mark with the score before and after, and counts only those that changed", () => {
    const data = { track: "Maths", exam: 4, question: 6, before: 7, score: 8, raised: true };
    expect(describe({ kind: "mark_checked", doneBy: "learner", data }, parent)).toMatchObject({ title: "Mark changed after a second check", line: "Scout · Maths · exam 4, question 6 · 7 is now 8 / 10 · by Scout" });
    expect(matters("mark_checked", data)).toBe(true);
    expect(matters("mark_checked", { ...data, raised: false })).toBe(false);
    expect(matters("exam_marked", {})).toBe(false);
    expect(groupOf("mark_checked")).toBe("exams");
  });
});
