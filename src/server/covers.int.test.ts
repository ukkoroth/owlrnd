import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, makeParent, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { sampleCovers, solarSystemCover } from "@/content/covers/samples";
import { drawCoverJob, queueCover } from "./covers";
import { db } from "./db";
import { jobs, tracks } from "./db/schema";
import { getPaper, getStudentTracks } from "./exams";
import { archiveTrack, restoreTrack } from "./trackUpdates";
import { createSampleTrack } from "./tracks";

// A drawing per track (owner, 2027-01-02; rules §9i). The fake AI hands out the drawings made by hand.
beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(sql`${jobs.type} in ('write_exam', 'write_pool', 'write_flashcards', 'draw_visuals', 'draw_cover')`);
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };
const waiting = async (trackId: string) => (await db.select().from(jobs).where(and(eq(jobs.type, "draw_cover"), eq(jobs.status, "queued")))).filter((j) => (j.payload as { trackId: string }).trackId === trackId).length;
const trackOf = async (id: string) => (await db.select().from(tracks).where(eq(tracks.id, id)))[0]!;

async function freshTrack() {
  const parent = await makeParent();
  const student = await makeStudent(parent.id);
  return { parent, student, ...(await makeTrackWithExam(parent.id, student.id)) };
}

describe("a track's drawing", () => {
  it("is asked for once when the track is created, and is on its card and paper once drawn", async () => {
    const { student, trackId, examId } = await freshTrack();
    expect(await waiting(trackId)).toBe(1);
    await queueCover(trackId);
    expect(await waiting(trackId)).toBe(1);
    expect((await getStudentTracks(student.id))[0]!.cover).toBeNull();
    await drawCoverJob({ trackId }, ctx);
    const cover = (await getStudentTracks(student.id))[0]!.cover;
    expect(sampleCovers.map((s) => s.cover)).toContainEqual(cover);
    expect((await getPaper(student.id, examId))!.cover).toEqual(cover);
    await db.delete(jobs).where(eq(jobs.type, "draw_cover"));
    await queueCover(trackId);
    expect(await waiting(trackId)).toBe(0);
  });
  it("is given up on when none can be drawn: the symbol stays and nothing is asked again", async () => {
    const { trackId } = await freshTrack();
    await db.update(tracks).set({ name: "Maths: no drawing" }).where(eq(tracks.id, trackId));
    await drawCoverJob({ trackId }, ctx);
    expect(await trackOf(trackId)).toMatchObject({ cover: null, coverDrawnAt: expect.any(Date) });
  });
  it("waits while a track is archived, and is asked for when it is restored", async () => {
    const { parent, trackId } = await freshTrack();
    await archiveTrack(parentActor(parent.id), trackId);
    await drawCoverJob({ trackId }, ctx);
    expect((await trackOf(trackId)).coverDrawnAt).toBeNull();
    await db.delete(jobs).where(eq(jobs.type, "draw_cover"));
    await restoreTrack(parentActor(parent.id), trackId);
    expect(await waiting(trackId)).toBe(1);
  });
  it("comes with the sample track, without the AI", async () => {
    const parent = await makeParent();
    const student = await makeStudent(parent.id);
    const made = await createSampleTrack(parentActor(parent.id), student.id);
    expect(made.ok && (await trackOf(made.trackId)).cover).toEqual(solarSystemCover);
  });
});
