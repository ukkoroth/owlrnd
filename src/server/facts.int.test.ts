import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, learnerActor, makeParent, makeStudent, makeTrackWithExam } from "../../tests/db-helpers";
import { db } from "./db";
import { exams, jobs, trackFacts, tracks } from "./db/schema";
import { factForExam, factPicturesJob, flagFact, queueFacts, writeFactsJob } from "./facts";

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals", "write_facts", "fact_pictures"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };

async function trackWithFacts() {
  const parent = await makeParent();
  const learner = await makeStudent(parent.id, { timeZone: "UTC" });
  const { trackId, examId } = await makeTrackWithExam(parent.id, learner.id);
  await db.update(tracks).set({ name: "Physics (facts)" }).where(eq(tracks.id, trackId));
  return { parent, learner, trackId, examId };
}

describe("facts from history before an exam (owner, 2026-12-11)", () => {
  it("are queued only after a marked exam, written once, and never for a sample track", async () => {
    const { trackId, examId } = await trackWithFacts();
    await queueFacts(trackId);
    expect(await db.select().from(jobs).where(and(eq(jobs.type, "write_facts")))).not.toContainEqual(expect.objectContaining({ payload: { trackId } }));
    await db.update(exams).set({ status: "marked" }).where(eq(exams.id, examId));
    await queueFacts(trackId);
    const queued = (await db.select().from(jobs).where(eq(jobs.type, "write_facts"))).filter((j) => (j.payload as { trackId: string }).trackId === trackId);
    expect(queued).toHaveLength(1);

    await writeFactsJob({ trackId }, ctx);
    const facts = await db.select().from(trackFacts).where(eq(trackFacts.trackId, trackId));
    expect(facts.length).toBeGreaterThan(0);
    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    expect(t!.factsWrittenAt).not.toBeNull();
    await writeFactsJob({ trackId }, ctx);
    expect(await db.select().from(trackFacts).where(eq(trackFacts.trackId, trackId))).toHaveLength(facts.length);

    await db.update(tracks).set({ sampleKey: "solar_system", factsWrittenAt: null }).where(eq(tracks.id, trackId));
    await db.delete(jobs).where(eq(jobs.type, "write_facts"));
    await queueFacts(trackId);
    expect(await db.select().from(jobs).where(eq(jobs.type, "write_facts"))).toHaveLength(0);
  });

  it("show while every 3rd exam is marked, the same one on reload, once a day, and never after being flagged", async () => {
    const { learner, trackId, examId } = await trackWithFacts();
    await writeFactsJob({ trackId }, ctx);
    await factPicturesJob({ trackId }, ctx);
    const day = new Date("2026-12-11T10:00:00Z");
    const handIn = (id: string, at: Date) => db.update(exams).set({ status: "marking", submittedAt: at }).where(eq(exams.id, id));
    await handIn(examId, day);
    expect(await factForExam(learner.id, examId, day)).toBeNull(); // exam 1

    // Exam 3: not before it is handed in (owner, 2026-12-12); then while it is marked, and still once marked.
    await db.update(exams).set({ number: 3, status: "ready", submittedAt: null }).where(eq(exams.id, examId));
    expect(await factForExam(learner.id, examId, day)).toBeNull();
    await handIn(examId, day);
    const fact = await factForExam(learner.id, examId, day);
    expect(fact).not.toBeNull();
    await db.update(exams).set({ status: "marked" }).where(eq(exams.id, examId));
    expect((await factForExam(learner.id, examId, day))!.id).toBe(fact!.id);

    // Another exam 6 the same day: no second fact. The next day: a different one, but not for a paper handed in long ago.
    const [other] = await db.insert(exams).values({ trackId, studentId: learner.id, number: 6, status: "ready" }).returning();
    await handIn(other!.id, new Date("2026-12-11T18:00:00Z"));
    expect(await factForExam(learner.id, other!.id, new Date("2026-12-11T18:00:00Z"))).toBeNull();
    expect(await factForExam(learner.id, other!.id, new Date("2026-12-12T09:00:00Z"))).toBeNull();
    await handIn(other!.id, new Date("2026-12-12T09:00:00Z"));
    const next = await factForExam(learner.id, other!.id, new Date("2026-12-12T09:01:00Z"));
    expect(next!.id).not.toBe(fact!.id);

    // Flagged: hidden for good, and no other fact takes its place.
    expect(await flagFact(learnerActor(learner), next!.id)).toBe(true);
    expect(await factForExam(learner.id, other!.id, new Date("2026-12-12T09:05:00Z"))).toBeNull();
    // Not for anyone else's learner.
    const stranger = await makeStudent((await makeParent()).id);
    expect(await flagFact(learnerActor(stranger), fact!.id)).toBe(false);
    // Never on a paper still being written.
    await db.update(exams).set({ status: "in_progress", submittedAt: null }).where(eq(exams.id, other!.id));
    expect(await factForExam(learner.id, other!.id, new Date("2026-12-14T09:00:00Z"))).toBeNull();
  });
});
