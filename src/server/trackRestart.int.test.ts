import { afterAll, describe, expect, it, vi } from "vitest";
import { asc, eq } from "drizzle-orm";
import { cleanup, learnerActor, makeParent, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { activityPage } from "./activity";
import { db } from "./db";
import { attachments, exams, flashcards, jobs, topics, trackMessages, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import * as files from "./files";
import { archivedTracks, getStudentTracks } from "./exams";
import { deleteFilesJob } from "./jobs/files";
import { restartTrack } from "./trackRestart";
import { deleteTrack, restoreTrack } from "./trackUpdates";
import { createSampleTrack } from "./tracks";

afterAll(cleanup);
const track = async (id: string) => (await db.select().from(tracks).where(eq(tracks.id, id)))[0]!;
const topicsOf = (id: string) => db.select().from(topics).where(eq(topics.trackId, id)).orderBy(asc(topics.position));
const examsOf = (id: string) => db.select().from(exams).where(eq(exams.trackId, id));
const jobsOf = async (id: string) => (await db.select().from(jobs)).filter((j) => (j.payload as { trackId?: string }).trackId === id).map((j) => j.type);

async function family() {
  const p = await makeParent();
  const s = await makeStudent(p.id);
  const made = await makeTrackWithExam(p.id, s.id);
  return { me: parentActor(p.id), s, ...made };
}

describe("Restart (rules §2)", () => {
  it("starts again at exam 1 and keeps the old exams on the archived track", async () => {
    const { me, s, trackId } = await family();
    await db.update(exams).set({ status: "marked", score: 4, startedAt: new Date(), submittedAt: new Date(), markedAt: new Date() }).where(eq(exams.trackId, trackId));
    await db.insert(exams).values({ studentId: s.id, trackId, number: 2, status: "ready" });
    await db.update(tracks).set({ goalProgress: 2, planSeenAt: new Date() }).where(eq(tracks.id, trackId));
    const [firstTopic] = await topicsOf(trackId);
    await db.insert(flashcards).values({ trackId, topicId: firstTopic!.id, front: "V = ?", answer: "IR", explanation: "Ohm's law", box: 3 });
    const before = await track(trackId);

    const id = (await restartTrack(me, trackId, "fast"))!;
    const now = await track(id);
    expect(now).toMatchObject({ name: before.name, status: "active", trackType: "fast", goalThreshold: before.goalThreshold, goalRunLength: before.goalRunLength, goalCoverage: before.goalCoverage, colorIndex: before.colorIndex, goalProgress: 0, goalReachedAt: null, learnState: null, planSeenAt: null, nextExam: "writing" });
    expect((await topicsOf(id)).map((t) => t.name)).toEqual((await topicsOf(trackId)).map((t) => t.name));
    expect(await db.select().from(flashcards).where(eq(flashcards.trackId, id))).toMatchObject([{ front: "V = ?", box: 3, topicId: (await topicsOf(id))[0]!.id }]);
    expect((await db.select().from(trackMessages).where(eq(trackMessages.trackId, id))).length).toBe((await db.select().from(trackMessages).where(eq(trackMessages.trackId, trackId))).length);

    // The old one: archived with its marked exam; the waiting one is gone.
    expect(await track(trackId)).toMatchObject({ status: "archived", archivedFrom: "active" });
    expect(await examsOf(trackId)).toMatchObject([{ number: 1, status: "marked", score: 4 }]);

    expect(await archivedTracks(me, s.id)).toMatchObject([{ id: trackId, examsTaken: 1 }]);

    expect(await jobsOf(id)).toContain("write_exam");
    await writeExamJob({ trackId: id }, { attempt: 1, isLastAttempt: true });
    expect(await examsOf(id)).toMatchObject([{ number: 1, status: "ready" }]);
    const [card] = await getStudentTracks(s.id);
    expect(card).toMatchObject({ id, examsTaken: 0 });
    expect(card!.topics.every((t) => t.strength === "not_tested")).toBe(true);
    expect(card!.extras.expected).toBeNull();

    const line = (await activityPage(me))!.lines[0]!;
    expect(line.title).toBe("Track restarted as Fast Track");
    expect(JSON.stringify(line)).toContain("1, kept under Archived tracks");
    // The old one can still be restored beside it.
    expect(await restoreTrack(me, trackId)).toBe(true);
  });

  it("starts with lessons when a type with lessons is picked, also from a paused or finished track", async () => {
    for (const [status, type] of [["paused", "learner"], ["goal_reached", "fast_learner"]] as const) {
      const { me, trackId } = await family();
      await db.update(tracks).set({ status, goalReachedAt: status === "goal_reached" ? new Date() : null }).where(eq(tracks.id, trackId));
      const id = (await restartTrack(me, trackId, type))!;
      expect(await track(id)).toMatchObject({ status: "active", trackType: type, learnState: "learning", learnPart: 1, goalReachedAt: null });
      expect((await topicsOf(id)).every((t) => t.learnPart !== null)).toBe(true);
      expect(await track(trackId)).toMatchObject({ status: "archived", archivedFrom: status });
    }
  });

  it("is only for whoever controls the track, and once at a time", async () => {
    const { me, s, trackId } = await family();
    const other = await makeParent();
    expect(await restartTrack(parentActor(other.id), trackId, "fast")).toBeNull();
    expect(await restartTrack(learnerActor(s), trackId, "fast")).toBeNull();
    const both = await Promise.all([restartTrack(me, trackId, "fast"), restartTrack(me, trackId, "fast")]);
    expect(both.filter(Boolean)).toHaveLength(1);
    expect(await db.select().from(tracks).where(eq(tracks.studentId, s.id))).toHaveLength(2);
  });

  it("keeps a shared file until both tracks are deleted", async () => {
    const { me, trackId } = await family();
    const [m] = await db.select().from(trackMessages).where(eq(trackMessages.trackId, trackId));
    const key = `track-material/restart-${trackId}`;
    await db.insert(attachments).values({ ownerType: "track_message", trackMessageId: m!.id, fileKey: key, mediaType: "image/jpeg", originalName: "page.jpg" });
    const id = (await restartTrack(me, trackId, "fast"))!;
    const removed = vi.fn(async () => {});
    const store = vi.spyOn(files, "fileStore").mockReturnValue({ ...files.fileStore(), delete: removed });
    try {
      await deleteTrack(me, trackId);
      await deleteFilesJob({ keys: [key] });
      expect(removed).not.toHaveBeenCalled();
      await deleteTrack(me, id);
      await deleteFilesJob({ keys: [key] });
      expect(removed).toHaveBeenCalledWith([key]);
    } finally {
      store.mockRestore();
    }
  });

  it("restarts a sample track with exams only", async () => {
    const p = await makeParent();
    const s = await makeStudent(p.id);
    const made = await createSampleTrack(parentActor(p.id), s.id);
    const id = (await restartTrack(parentActor(p.id), (made as { trackId: string }).trackId, "learner"))!;
    expect(await track(id)).toMatchObject({ trackType: "fast", learnState: null });
    await writeExamJob({ trackId: id }, { attempt: 1, isLastAttempt: true });
    expect(await examsOf(id)).toHaveLength(1);
  });
});
