import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIn } from "@/domain/tracks";
import { cleanup, makeParent, makeStudent, makeTrackWithExam } from "../../tests/db-helpers";
import { latestText, subjects } from "../../tests/mailpit";
import { db } from "./db";
import { dailyEmails, exams, jobs, parents, questions, topics } from "./db/schema";
import { buildDailyEmail, queueDueEmails, readStopToken, sendDailyEmailJob, stopDailyEmail, stopToken } from "./dailyEmail";
import { writeExamJob } from "./examWriter";
import { getPaper, saveAnswer, startExam, submitExam } from "./exams";
import { markExamJob } from "./marking";

// Runs against the docker Postgres (npm run db:up) and Mailpit. The daily email to parents (owner, 2026-12-17).

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
const recipients: string[] = [];
afterAll(async () => {
  if (recipients.length) await db.delete(dailyEmails).where(inArray(dailyEmails.recipientId, recipients));
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals", "send_daily_email"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };

/** Takes and marks the track's ready exam, answering every question right or wrong, then writes the next one. */
async function takeExam(studentId: string, trackId: string, right: boolean) {
  const [exam] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
  await startExam(studentId, exam!.id);
  const paper = (await getPaper(studentId, exam!.id))!;
  for (const q of paper.questions) {
    const [full] = await db.select({ q: questions, t: topics }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, q.id));
    if (q.type === "multiple_choice") await saveAnswer(studentId, exam!.id, q.id, { chosenOption: right ? full!.q.correctOption : (full!.q.correctOption! + 1) % 4, text: null });
    else await saveAnswer(studentId, exam!.id, q.id, { chosenOption: null, text: right ? full!.q.expectedAnswer : "no idea" });
  }
  await submitExam(studentId, exam!.id);
  await markExamJob({ examId: exam!.id });
  await writeExamJob({ trackId }, ctx);
}

async function family() {
  const parent = await makeParent({ name: "Atticus Finch", timeZone: "UTC" });
  recipients.push(parent.id);
  const scout = await makeStudent(parent.id, { name: "Scout", timeZone: "UTC" });
  const jem = await makeStudent(parent.id, { name: "Jem", timeZone: "UTC" });
  const { trackId } = await makeTrackWithExam(parent.id, scout.id);
  await makeTrackWithExam(parent.id, jem.id);
  return { parent, scout, jem, trackId };
}

const rowFor = (id: string, day: string) => db.select().from(dailyEmails).where(and(eq(dailyEmails.recipientId, id), eq(dailyEmails.day, day)));

describe("daily email", () => {
  it("gathers the day per child and per track, with the stage and what comes next", async () => {
    const { parent, scout, trackId } = await family();
    await takeExam(scout.id, trackId, true);
    await takeExam(scout.id, trackId, false);
    const day = todayIn("UTC");
    const built = (await buildDailyEmail("parent", parent.id, day))!;
    expect(built.to).toBe(parent.email);
    const [s, j] = built.model.children;
    expect(s!.name).toBe("Scout");
    expect(s!.tracks).toHaveLength(1);
    const t = s!.tracks[0]!;
    expect(t.exams.map((e) => e.label)).toEqual(["1", "2"]);
    expect(t.exams.every((e) => e.score !== null)).toBe(true);
    expect(["building_up", "end_game"]).toContain(t.stage); // the fake track has 3 topics
    expect(t.next?.name).toBeTruthy();
    expect(t.goal?.total).toBeGreaterThan(0);
    expect(s!.upNext[0]).toMatch(/exam 3 is ready$/);
    expect(s!.tracksUrl).toContain(`/students/${scout.id}/tracks`);
    // Jem didn't practise: a quiet line, with the exam waiting.
    expect(j!.tracks).toHaveLength(0);
    expect(j!.upNext[0]).toMatch(/exam 1 is ready$/);
    expect(built.model.firstEmail).toBe(true);
  });

  it("sends once, then never again for the same day", async () => {
    const { parent, scout, trackId } = await family();
    await takeExam(scout.id, trackId, true);
    const day = todayIn("UTC");
    await db.insert(dailyEmails).values({ recipientKind: "parent", recipientId: parent.id, day });
    await sendDailyEmailJob({ kind: "parent", id: parent.id, day }, ctx);
    const [row] = await rowFor(parent.id, day);
    expect(row!.status).toBe("sent");
    expect((await subjects(parent.email)).filter((s) => s.startsWith("Yesterday on owlrnd"))).toEqual(["Yesterday on owlrnd: Scout did 1 exam · Jem had a quiet day"]);
    expect(await latestText(parent.email)).toContain("Stop these daily emails");
    await sendDailyEmailJob({ kind: "parent", id: parent.id, day }, ctx);
    expect((await subjects(parent.email)).filter((s) => s.startsWith("Yesterday on owlrnd"))).toHaveLength(1);
  });

  it("skips a day nobody practised", async () => {
    const { parent } = await family();
    const day = todayIn("UTC");
    await db.insert(dailyEmails).values({ recipientKind: "parent", recipientId: parent.id, day });
    await sendDailyEmailJob({ kind: "parent", id: parent.id, day }, ctx);
    expect((await rowFor(parent.id, day))[0]!.status).toBe("skipped_empty");
  });

  it("stops with the signed link, and refuses a forged one", async () => {
    const { parent } = await family();
    const token = stopToken("parent", parent.id);
    expect(readStopToken(token)).toEqual({ kind: "parent", id: parent.id });
    expect(await stopDailyEmail(token.slice(0, -2) + "xx")).toBe(false);
    expect(await stopDailyEmail(`parent.${parent.id}`)).toBe(false);
    expect(await stopDailyEmail(token)).toBe(true);
    const [p] = await db.select().from(parents).where(eq(parents.id, parent.id));
    expect(p!.dailyEmail).toBe(false);
    expect(await buildDailyEmail("parent", parent.id, todayIn("UTC"))).toBeNull();
  });

  it("queues a parent once their morning comes, once per day", async () => {
    // A fixed-offset zone where it is now between 07:00 and 11:59.
    const hourUtc = new Date().getUTCHours();
    const ahead = ((9 - hourUtc + 24) % 24) - (((9 - hourUtc + 24) % 24) > 12 ? 24 : 0); // local 09:00, offset -11..+12
    const zone = ahead === 0 ? "UTC" : `Etc/GMT${ahead > 0 ? "-" : "+"}${Math.abs(ahead)}`;
    const { parent } = await family();
    await db.update(parents).set({ timeZone: zone }).where(eq(parents.id, parent.id));
    process.env.DAILY_EMAIL_ONLY_TO = parent.email;
    try {
      expect(await queueDueEmails()).toBe(1);
      expect(await queueDueEmails()).toBe(0);
    } finally {
      delete process.env.DAILY_EMAIL_ONLY_TO;
    }
    const [row] = await db.select().from(dailyEmails).where(eq(dailyEmails.recipientId, parent.id));
    const yesterday = new Date(`${todayIn(zone)}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    expect(row!.day).toBe(yesterday.toISOString().slice(0, 10));
    const queued = await db.select().from(jobs).where(and(eq(jobs.type, "send_daily_email"), eq(jobs.status, "queued")));
    expect(queued.some((j) => (j.payload as { id: string }).id === parent.id)).toBe(true);
  });
});
