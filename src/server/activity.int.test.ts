import { afterAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { cleanup, learnerActor, makeParent, makeSelfLearner, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { activityCount, activityPage, activitySeen, record, writingFailed, type ActivityCursor, type ActivityPage } from "./activity";
import { db } from "./db";
import { activityEvents, tracks } from "./db/schema";
import { removeStudent, updateStudentDetails } from "./students";
import { archiveTrack, deleteTrack, restoreTrack } from "./trackUpdates";
import { setTrackPaused } from "./tracks";

afterAll(cleanup);
const titles = async (actor: Parameters<typeof activityPage>[0], filter = {}) => (await activityPage(actor, filter))!.lines.map((l) => l.title);

describe("the Activity page (rules §10a)", () => {
  it("records what is done to a track, newest first, and keeps the lines when the track is deleted", async () => {
    const p = await makeParent();
    const s = await makeStudent(p.id);
    const me = parentActor(p.id);
    const { trackId } = await makeTrackWithExam(p.id, s.id);
    await setTrackPaused(me, trackId, true);
    await setTrackPaused(me, trackId, false);
    await archiveTrack(me, trackId);
    await restoreTrack(me, trackId);
    await archiveTrack(me, trackId);
    const name = (await db.select().from(tracks).where(eq(tracks.id, trackId)))[0]!.name!;
    await deleteTrack(me, trackId);
    expect(await titles(me)).toEqual(["Track deleted", "Track archived", "Track restored", "Track archived", "Track resumed", "Track paused", "Track created"]);
    const first = (await activityPage(me))!.lines[0]!;
    expect(first).toMatchObject({ day: "Today", line: `${s.name} · ${name} · by you`, links: [], isNew: false });
  });

  it("shows nobody another family's lines, and a parent's child none at all", async () => {
    const [a, b] = [await makeParent(), await makeParent()];
    const child = await makeStudent(a.id);
    const learner = await makeSelfLearner();
    await record({ kind: "goal_reached", student: child, data: { track: "A's" } });
    await record({ kind: "goal_reached", student: learner, data: { track: "Own" } });
    expect(await titles(parentActor(a.id))).toEqual(["Goal reached"]);
    expect(await titles(parentActor(b.id))).toEqual([]);
    expect(await titles(parentActor(b.id), { studentId: child.id })).toEqual([]);
    expect((await activityPage(learnerActor(learner)))!.lines.map((l) => l.line)).toEqual(["Own"]);
    expect(await activityPage(learnerActor(child))).toBeNull();
    expect(await activityCount(learnerActor(child))).toBe(0);
  });

  it("counts only what matters, until the page is opened", async () => {
    const p = await makeParent();
    const s = await makeStudent(p.id);
    const me = parentActor(p.id);
    const { trackId } = await makeTrackWithExam(p.id, s.id);
    expect(await activityCount(me)).toBe(0);
    await record({ kind: "mark_checked", student: s, data: { exam: 1, before: 6, score: 6, raised: false } });
    await record({ kind: "mark_checked", student: s, data: { exam: 1, before: 6, score: 7, raised: true } });
    await writingFailed(trackId);
    expect(await activityCount(me)).toBe(2);
    expect((await activityPage(me, {}, { since: p.activitySeenAt }))!.lines.map((l) => l.isNew)).toEqual([true, true, false, false]);
    // A time in the future can't hide what hasn't happened yet.
    await activitySeen(me, new Date(Date.now() + 86_400_000));
    expect(await activityCount(me)).toBe(0);
    await new Promise((r) => setTimeout(r, 5));
    await record({ kind: "goal_reached", student: s });
    expect(await activityCount(me)).toBe(1);
  });

  it("filters, and shows earlier lines without missing or repeating one", async () => {
    const p = await makeParent();
    const s = await makeStudent(p.id);
    const me = parentActor(p.id);
    const at = new Date();
    // All at the same moment: only their order of writing tells them apart.
    await db.insert(activityEvents).values(Array.from({ length: 65 }, (_, i) => ({ parentId: p.id, studentId: s.id, kind: "exam_marked" as const, data: { exam: i + 1, score: 5 }, at })));
    await record({ kind: "goal_reached", student: s });
    const seen: string[] = [];
    let before: ActivityCursor | null = null;
    do {
      const page: ActivityPage = (await activityPage(me, { group: "exams" }, { before }))!;
      seen.push(...page.lines.map((l) => l.title));
      before = page.next;
    } while (before);
    expect(seen).toEqual(Array.from({ length: 65 }, (_, i) => `Exam ${65 - i} marked: 5 / 10`));
    expect(await titles(me, { group: "goals" })).toEqual(["Goal reached"]);
  });

  it("records a student's changed details with before and after, and who was removed", async () => {
    const p = await makeParent();
    const s = await makeStudent(p.id);
    const me = parentActor(p.id);
    await updateStudentDetails(me, s.id, { name: "Jem", className: "9", username: s.username! });
    const edited = (await activityPage(me))!.lines[0]!;
    expect(edited).toMatchObject({ title: "Student's details changed", details: [["Name", `${s.name} is now Jem`], ["Class", "Class 10 is now Class 9"]] });
    await removeStudent(me, s.id);
    expect((await activityPage(me))!.lines.map((l) => [l.title, l.line])).toEqual([["Student removed", "Jem · by you"]]);
  });
});
