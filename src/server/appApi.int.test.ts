import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, makeParent, makeSelfLearner, makeStudent, uniqueEmail } from "../../tests/db-helpers";
import { latestCode } from "../../tests/mailpit";
import type { CardSession, ChapterPage, CodeSent, Home, Me, Paper, Result, SubjectPage } from "@/domain/appApi";
import { handleApp } from "./appApi";
import { createSession } from "./auth/sessions";
import { markChapterExamJob } from "./chapters";
import { db } from "./db";
import { chapterExams, jobs, students } from "./db/schema";

// The mobile app's API against real Postgres and Mailpit, with the fake AI.
beforeAll(() => {
  process.env.EMAIL_TRANSPORT = "smtp";
  process.env.OWLRND_FAKE_AI = "1";
});
const signedUp: string[] = [];
afterAll(async () => {
  for (const email of signedUp) await db.delete(students).where(eq(students.email, email));
  await cleanup();
});

async function call<T = Record<string, unknown>>(method: string, path: string, body: Record<string, unknown> = {}, token: string | null = null) {
  const res = await handleApp({ method, path: path.split("/"), body, token, ip: null, userAgent: "test" });
  return { status: res.status, body: res.body as T & { error?: string; code?: string; fields?: Record<string, string> } };
}
const CHAPTER = "cbse-8-science-2";

async function learner(over: Partial<typeof students.$inferInsert> = {}) {
  const s = await makeSelfLearner(over);
  const token = await createSession({ studentId: s.id }, null);
  await call("PUT", "me/profile", { board: "cbse", classLevel: 8 }, token);
  return { s, token };
}
/** The paper as stored, with its answers, which the app never sees. */
const stored = async (examId: string) => (await db.select().from(chapterExams).where(eq(chapterExams.id, examId)))[0]!;
/** Pretend the exam was started a while ago, so the rushed-paper guard is satisfied. */
const age = (examId: string) => db.update(chapterExams).set({ startedAt: new Date(Date.now() - 20 * 60_000) }).where(eq(chapterExams.id, examId));
async function rightAnswers(examId: string) {
  return Object.fromEntries((await stored(examId)).paper.map((q) => [q.id, q.type === "short" ? { chosenOption: null, text: q.answer } : { chosenOption: q.correctOption, text: null }]));
}

describe("signing in (rules §1)", () => {
  it("signs a new learner up with an emailed code, then in again with a new one", async () => {
    const email = uniqueEmail("app");
    signedUp.push(email);
    expect(await call("POST", "auth/start", { identifier: email })).toMatchObject({ status: 404, body: { code: "new_email" } });
    const details = { name: "Asha", email, day: "3", month: "4", year: "2000", timeZone: "Asia/Kolkata" };
    expect((await call("POST", "auth/sign-up", details)).body.fields).toHaveProperty("agree");
    const from = new Date(Date.now() - 50);
    const up = await call<CodeSent>("POST", "auth/sign-up", { ...details, agree: true });
    expect(up.status).toBe(200);
    const code = await latestCode(email, { after: from });
    const wrong = await call("POST", "auth/verify", { step: up.body.step, code: code === "111111" ? "222222" : "111111" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toContain("2 tries left");
    const first = await call<{ token: string }>("POST", "auth/verify", { step: up.body.step, code });
    expect((await call<Me>("GET", "me", {}, first.body.token)).body).toMatchObject({ name: "Asha", classLevel: null, classes: [8], consent: { state: "not_needed" } });
    expect((await call("POST", "auth/verify", { step: up.body.step, code })).status).toBe(400);

    await call("POST", "auth/sign-out", {}, first.body.token);
    expect(await call("GET", "me", {}, first.body.token)).toMatchObject({ status: 401, body: { code: "signed_out" } });

    const again = new Date(Date.now() - 50);
    const back = await call<CodeSent>("POST", "auth/start", { identifier: email.toUpperCase() });
    expect(back.body.toParent).toBe(false);
    const second = await call<{ token: string }>("POST", "auth/verify", { step: back.body.step, code: await latestCode(email, { after: again }) });
    expect((await call("GET", "me", {}, second.body.token)).status).toBe(200);
  });

  it("sends a child's code to the parent, and turns a parent's own email away", async () => {
    const parent = await makeParent();
    const child = await makeStudent(parent.id);
    const from = new Date(Date.now() - 50);
    const sent = await call<CodeSent>("POST", "auth/start", { identifier: child.username! });
    expect(sent.body.toParent).toBe(true);
    const res = await call<{ token: string }>("POST", "auth/verify", { step: sent.body.step, code: await latestCode(parent.email, { after: from }) });
    expect(res.status).toBe(200);
    expect((await call("POST", "auth/start", { identifier: parent.email })).status).toBe(400);
    // The parent controls the account, so the child can't delete it (editions §2.3).
    expect((await call("DELETE", "me", {}, res.body.token)).status).toBe(403);
  });

  it("asks for a parent under 13, and refuses a made-up sign-in step", async () => {
    const year = String(new Date().getFullYear() - 11);
    expect(await call("POST", "auth/sign-up", { name: "Ravi", email: uniqueEmail(), day: "1", month: "1", year, timeZone: "UTC", agree: true })).toMatchObject({ status: 403, body: { code: "too_young" } });
    expect((await call("POST", "auth/verify", { step: "x.y", code: "123456" })).status).toBe(400);
  });
});

describe("an exam from the bank", () => {
  it("runs from Home to the result, and the next exam follows", async () => {
    const { token } = await learner();
    const home = await call<Home>("GET", "home", {}, token);
    expect(home.body.subjects.map((s) => s.chapters)).toEqual([3, 3, 3]);
    const page = await call<ChapterPage>("GET", `chapters/${CHAPTER}`, {}, token);
    expect(page.body).toMatchObject({ status: "not_started", next: { number: 1, questions: 10, state: "new" } });

    const [a, b] = await Promise.all([call<Paper>("POST", `chapters/${CHAPTER}/exams`, {}, token), call<Paper>("POST", `chapters/${CHAPTER}/exams`, {}, token)]);
    expect(a.body.id).toBe(b.body.id);
    const id = a.body.id;
    // Nothing on the paper gives an answer away.
    for (const q of a.body.questions) expect(Object.keys(q).sort()).toEqual(["assertionReason", "id", "options", "prompt", "type"]);
    expect((await call("GET", `exams/${id}/result`, {}, token)).status).toBe(404);

    const answers = await rightAnswers(id);
    const [firstId] = Object.keys(answers);
    await call("PUT", `exams/${id}/answers`, { answers: { [firstId!]: answers[firstId!], nonsense: { chosenOption: 1 } } }, token);
    expect(Object.keys((await call<Paper>("GET", `exams/${id}`, {}, token)).body.answers)).toEqual([firstId]);

    expect((await call("POST", `exams/${id}/submit`, {}, token)).body).toMatchObject({ ok: false }); // too few answers
    expect((await call("POST", `exams/${id}/submit`, { answers }, token)).body).toMatchObject({ ok: false }); // too fast
    await age(id);
    expect((await call("POST", `exams/${id}/submit`, { answers }, token)).body).toEqual({ ok: true, status: "marked" });
    expect((await call("PUT", `exams/${id}/answers`, { answers: {} }, token)).status).toBe(409);

    const result = await call<Result>("GET", `exams/${id}/result`, {}, token);
    expect(result.body).toMatchObject({ status: "marked", score: 10, headline: "Your first exam on this chapter", next: { number: 2 } });
    expect((await call<SubjectPage>("GET", "subjects/science", {}, token)).body.chapters[1]).toMatchObject({ status: "in_progress", exams: 1, last: { number: 1, score: 10 } });
    // One right answer isn't "needs work", and isn't strong yet either.
    const statuses = new Set((await call<ChapterPage>("GET", `chapters/${CHAPTER}`, {}, token)).body.topics.map((t) => t.status));
    expect([...statuses]).toEqual(["on_track"]);
    expect((await call<Home>("GET", "home", {}, token)).body).toMatchObject({ streak: 1, activity: { total: 1 } });
    expect((await call<Paper>("POST", `chapters/${CHAPTER}/exams`, {}, token)).body.number).toBe(2);
  });

  it("leaves other wording to the AI, marks once, and keeps the reason", async () => {
    const { token } = await learner();
    const id = (await call<Paper>("POST", `chapters/${CHAPTER}/exams`, {}, token)).body.id;
    const answers = await rightAnswers(id);
    const short = (await stored(id)).paper.find((q) => q.type === "short")!;
    answers[short.id] = { chosenOption: null, text: "no idea at all" };
    await age(id);
    expect((await call("POST", `exams/${id}/submit`, { answers }, token)).body).toEqual({ ok: true, status: "marking" });
    expect((await call<Result>("GET", `exams/${id}/result`, {}, token)).body).toMatchObject({ status: "marking", questions: [] });
    const queued = (await db.select().from(jobs).where(eq(jobs.type, "mark_chapter_exam"))).filter((j) => (j.payload as { examId: string }).examId === id);
    expect(queued).toHaveLength(1);
    await Promise.all([markChapterExamJob({ examId: id }), markChapterExamJob({ examId: id })]);
    for (const j of queued) await db.delete(jobs).where(eq(jobs.id, j.id));
    const result = (await call<Result>("GET", `exams/${id}/result`, {}, token)).body;
    expect(result.score).toBe(9);
    const missed = result.questions.find((q) => q.id === short.id)!;
    expect(missed.correct).toBe(false);
    expect(missed.note).toBeTruthy();
    // The miss comes back first among the flashcards.
    expect((await call<CardSession>("GET", `chapters/${CHAPTER}/cards`, {}, token)).body.cards[0]).toMatchObject({ id: `q:${short.id}`, fromMiss: true });
  });

  it("belongs to one learner only", async () => {
    const [one, two] = [await learner(), await learner()];
    const id = (await call<Paper>("POST", `chapters/${CHAPTER}/exams`, {}, one.token)).body.id;
    for (const [m, p] of [["GET", `exams/${id}`], ["POST", `exams/${id}/submit`], ["GET", `exams/${id}/result`]] as const) expect((await call(m, p, {}, two.token)).status).toBe(404);
    expect((await call("PUT", `exams/${id}/answers`, { answers: {} }, two.token)).status).toBe(409);
    expect((await call("GET", `exams/${id}`)).status).toBe(401);
  });
});

describe("flashcards, consent and starting again", () => {
  it("spaces cards out: ten a session, none of them back the same day", async () => {
    const { token } = await learner();
    const first = (await call<CardSession>("GET", `chapters/${CHAPTER}/cards`, {}, token)).body.cards;
    expect(first).toHaveLength(10);
    expect(new Set(first.map((k) => k.topic)).size).toBeGreaterThan(5);
    for (const [i, k] of first.entries()) await call("POST", `chapters/${CHAPTER}/cards`, { cardId: k.id, result: i % 2 ? "got_it" : "not_yet" }, token);
    const second = (await call<CardSession>("GET", `chapters/${CHAPTER}/cards`, {}, token)).body.cards.map((k) => k.id);
    expect(second.filter((x) => first.some((k) => k.id === x))).toEqual([]);
    expect((await call("POST", `chapters/${CHAPTER}/cards`, { cardId: "made-up", result: "got_it" }, token)).status).toBe(404);
  });

  it("lets a 14-year-old practise while a parent is asked, and pauses after 30 days without an answer", async () => {
    const dateOfBirth = `${new Date().getFullYear() - 15}-12-31`;
    const { s, token } = await learner({ dateOfBirth });
    expect((await call<Me>("GET", "me", {}, token)).body.consent).toMatchObject({ state: "pending", asked: false });
    expect((await call("POST", "me/consent", { parentName: "Meera", parentEmail: s.email! }, token)).body.fields).toHaveProperty("parentEmail");
    expect((await call<Me>("POST", "me/consent", { parentName: "Meera", parentEmail: uniqueEmail("mum") }, token)).body.consent.asked).toBe(true);
    expect((await call("POST", `chapters/${CHAPTER}/exams`, {}, token)).status).toBe(200);
    const { consentRequests } = await import("./db/schema");
    await db.update(consentRequests).set({ createdAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(consentRequests.studentId, s.id));
    expect(await call("POST", `chapters/${CHAPTER}/exams`, {}, token)).toMatchObject({ status: 403, body: { code: "practice_paused" } });
    expect((await call("GET", "home", {}, token)).status).toBe(200);
  });

  it("clears a board on request, and deletes a self-managed account", async () => {
    const { s, token } = await learner();
    await call("POST", `chapters/${CHAPTER}/exams`, {}, token);
    expect((await call("POST", "me/reset", { board: "cbse" }, token)).status).toBe(200);
    expect((await call<ChapterPage>("GET", `chapters/${CHAPTER}`, {}, token)).body.status).toBe("not_started");
    expect((await call("PUT", "me/profile", { board: "cbse", classLevel: 9 }, token)).status).toBe(400);
    expect((await call("DELETE", "me", {}, token)).status).toBe(200);
    expect(await db.select().from(students).where(eq(students.id, s.id))).toEqual([]);
  });
});
