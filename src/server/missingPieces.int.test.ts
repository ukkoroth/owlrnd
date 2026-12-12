import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, learnerActor, makeParent, makeSelfLearner, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { latestText, subjects } from "../../tests/mailpit";
import { db } from "./db";
import { consentRequests, exams, jobs, missingPieces, questions, topics } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { getPaper, saveAnswer, startExam, submitExam } from "./exams";
import { markExamJob } from "./marking";
import { answerPieceCheck, checkTopicNow, examGate, getPieceView, missingPiecesJob, nextPieceQuestion, pieceGatesFor, renderPieceFoundEmail, trackPiece, unlockPiece } from "./missingPieces";

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };
const WEAK = "Resistors in parallel";

/** Takes the track's ready exam: `right(topic)` decides each answer; wrong ones repeat the same mistake. */
async function takeExam(studentId: string, examId: string, right: (topic: string) => boolean) {
  await startExam(studentId, examId);
  const paper = (await getPaper(studentId, examId))!;
  for (const q of paper.questions) {
    const [full] = await db.select({ q: questions, t: topics }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, q.id));
    const ok = right(full!.t.name);
    if (q.type === "multiple_choice") await saveAnswer(studentId, examId, q.id, { chosenOption: ok ? full!.q.correctOption : 3, text: null });
    else await saveAnswer(studentId, examId, q.id, { chosenOption: null, text: ok ? full!.q.expectedAnswer : "principle axis" });
  }
  await submitExam(studentId, examId);
}

/** Exams in a row: take, mark, run the missing-piece job, write the next. Returns each exam's job result. */
async function runExams(studentId: string, trackId: string, count: number, right: (topic: string) => boolean) {
  const results = [];
  for (let i = 0; i < count; i++) {
    const [exam] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
    if (!exam) break;
    await takeExam(studentId, exam.id, right);
    await markExamJob({ examId: exam.id });
    results.push({ number: exam.number, examId: exam.id, ...(await missingPiecesJob({ examId: exam.id })) });
    await writeExamJob({ trackId }, ctx);
  }
  return results;
}
const pieces = (trackId: string) => db.select().from(missingPieces).where(eq(missingPieces.trackId, trackId));
type Kid = { id: string; type: "self_managed" | "parent_managed"; parentId: string | null };
/** Answers all four checks right (the fake lesson's right option is always the first). */
async function passLesson(kid: Kid, pieceId: string) {
  for (let i = 0; i < 4; i++) await answerPieceCheck(learnerActor(kid), pieceId, i, 0);
}
/** A parent-managed child with an open missing piece after exam 5. */
async function childWithPiece() {
  const parent = await makeParent();
  const child = await makeStudent(parent.id, { timeZone: "UTC" });
  const { trackId } = await makeTrackWithExam(parent.id, child.id);
  await runExams(child.id, trackId, 5, (t) => t !== WEAK);
  const [piece] = await pieces(trackId);
  const [next] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
  return { parent, child, trackId, piece: piece!, next: next! };
}


describe("the missing piece: found, emailed, cleared (owner, 2026-12-02)", () => {
  it("emails the parent once when a repeated mistake is found, with an example answer, and again when the topic turns strong", async () => {
    const parent = await makeParent({ name: "Atticus Finch" });
    const child = await makeStudent(parent.id, { name: "Scout", timeZone: "UTC" });
    const { trackId } = await makeTrackWithExam(parent.id, child.id);

    // Warm-up: nothing is checked before exam 5, however often the topic is missed.
    const early = await runExams(child.id, trackId, 4, (t) => t !== WEAK);
    expect(early.every((r) => !r.checked)).toBe(true);
    expect(await pieces(trackId)).toHaveLength(0);

    const [fifth] = await runExams(child.id, trackId, 1, (t) => t !== WEAK);
    expect(fifth).toMatchObject({ number: 5, checked: true, found: true });
    const [piece] = await pieces(trackId);
    expect(piece).toMatchObject({ status: "active", examNumber: 5 });
    expect(piece!.parentEmailedAt).not.toBeNull();
    expect(piece!.evidence.length).toBeGreaterThanOrEqual(2);

    const subs = await subjects(parent.email);
    expect(subs.filter((s) => s.includes("missing piece"))).toEqual(["Scout has one missing piece in Physics: Ohm's law"]);
    const text = await latestText(parent.email);
    expect(text).toContain("Hi Atticus,");
    expect(text).toContain(`one topic in Physics: Ohm's law: ${WEAK}`);
    expect(text).toMatch(/Scout wrote "(principle axis|An unrelated statement)"/);
    expect(text).toContain(`/students/${child.id}/tracks/${trackId}`);

    // The lesson is written; the next exam waits for its four check questions.
    expect(piece!.lesson?.checks).toHaveLength(4);
    expect(text).toContain("The exam opens once all four are right.");
    await passLesson(child, piece!.id);

    // Running the job again for the same exam sends nothing new; no second piece opens while one is open.
    await missingPiecesJob({ examId: fifth!.examId });
    await runExams(child.id, trackId, 1, (t) => t !== WEAK);
    expect((await subjects(parent.email)).filter((s) => s.includes("missing piece"))).toHaveLength(1);
    expect((await pieces(trackId)).filter((p) => p.status === "active")).toHaveLength(1);

    // All right from now on: once the topic is strong the piece clears and the parent hears so.
    const later = await runExams(child.id, trackId, 4, () => true);
    const [after] = await pieces(trackId);
    expect(after).toMatchObject({ status: "cleared" });
    expect(after!.clearedExamNumber).toBeGreaterThan(6);
    expect(after!.clearedEmailedAt).not.toBeNull();
    expect(later.length).toBeGreaterThan(0);
    expect((await subjects(parent.email))[0]).toBe("Scout found the missing piece in Physics: Ohm's law");
    expect(await latestText(parent.email)).toContain(`Good news: ${WEAK} in Physics: Ohm's law is now strong.`);
  }, 60_000);

  it("records a check with no shared mistake, and waits 3 exams before checking that topic again", async () => {
    const parent = await makeParent();
    const child = await makeStudent(parent.id, { timeZone: "UTC" });
    const { trackId } = await makeTrackWithExam(parent.id, child.id);
    // Wrong in a different way each time (blank multiple choice, a new wrong short answer): nothing repeated to find.
    let n = 0;
    const blankWeak = async (count: number) => {
      const out = [];
      for (let i = 0; i < count; i++) {
        const [exam] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
        await startExam(child.id, exam!.id);
        const paper = (await getPaper(child.id, exam!.id))!;
        for (const q of paper.questions) {
          const [full] = await db.select({ q: questions, t: topics }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, q.id));
          const weak = full!.t.name === WEAK;
          if (q.type === "multiple_choice") { if (!weak) await saveAnswer(child.id, exam!.id, q.id, { chosenOption: full!.q.correctOption, text: null }); }
          else await saveAnswer(child.id, exam!.id, q.id, { chosenOption: null, text: weak ? `wrong ${n++}` : full!.q.expectedAnswer });
        }
        await submitExam(child.id, exam!.id);
        await markExamJob({ examId: exam!.id });
        out.push({ number: exam!.number, ...(await missingPiecesJob({ examId: exam!.id })) });
        await writeExamJob({ trackId }, ctx);
      }
      return out;
    };
    const runs = await blankWeak(8);
    const checks = runs.filter((r) => r.checked);
    expect(checks.every((r) => "found" in r && r.found === false)).toBe(true);
    // Checked after exam 5 (end of the warm-up), then not again until 3 exams later.
    expect(checks.map((r) => r.number)).toEqual([5, 8]);
    const rows = await pieces(trackId);
    // Unordered select: sorted here (the row order is the database's).
    expect(rows.map((r) => [r.status, r.examNumber]).sort((a, b) => Number(a[1]) - Number(b[1]))).toEqual([["none_found", 5], ["none_found", 8]]);
    expect((await subjects(parent.email)).some((s) => s.includes("missing piece"))).toBe(false);
  }, 60_000);

  it("emails nobody for a self-managed adult, but still records the piece", async () => {
    const learner = await makeSelfLearner({ timeZone: "UTC" });
    const { trackId } = await makeTrackWithExam(learnerActor(learner), learner.id);
    await runExams(learner.id, trackId, 5, (t) => t !== WEAK);
    const [piece] = await pieces(trackId);
    expect(piece).toMatchObject({ status: "active" });
    expect((await subjects(learner.email!)).some((s) => s.includes("missing piece"))).toBe(false);
  }, 60_000);

  it("emails the parent of an under-18 learner who asked to follow progress, without quoting answers", async () => {
    const learner = await makeSelfLearner({ timeZone: "UTC", dateOfBirth: "2011-06-01" });
    const parentEmail = `consent-${randomUUID().slice(0, 8)}@test.owlrnd`;
    await db.insert(consentRequests).values({
      studentId: learner.id,
      parentName: "Maudie Atkinson",
      parentEmail,
      tokenHash: randomUUID(),
      linkExpiresAt: new Date(Date.now() + 86_400_000),
      status: "agreed",
      progressView: true,
      answeredAt: new Date(),
    });
    const { trackId } = await makeTrackWithExam(learnerActor(learner), learner.id);
    await runExams(learner.id, trackId, 5, (t) => t !== WEAK);
    expect(await pieces(trackId)).toHaveLength(1);
    const text = await latestText(parentEmail);
    expect(text).toContain("Hi Maudie,");
    expect(text).toContain("The mistake:");
    expect(text).not.toContain(" wrote ");
    expect(text).not.toContain("/tracks/");
    expect(text).toContain("you asked to follow Test Learner's progress");
  }, 60_000);
});

describe("the email text", () => {
  const to = { email: "a@b.c", name: "Atticus Finch", withAnswers: true, trackUrl: "https://owlrnd.com/x", because: "you manage Scout's owlrnd account" };
  const base = { learner: "Scout", track: "Physics: Light", topic: "Spherical mirror terms", mistake: "Calls the distance P to C the principal axis.", idea: "The line is the principal axis; the length P to C is R.", askParent: "What's the difference?" };
  const example = { exam: 15, question: "What is the 16 cm from P to C called?", given: "principle axis", expected: "radius of curvature" };

  it("quotes one example only when answers may be shown", () => {
    expect(renderPieceFoundEmail({ ...base, to, example }).text).toContain('Scout wrote "principle axis". The answer is "radius of curvature".');
    expect(renderPieceFoundEmail({ ...base, to: { ...to, withAnswers: false }, example }).text).not.toContain("principle axis");
  });

  it("leaves out the track link when the parent has no owlrnd account", () => {
    expect(renderPieceFoundEmail({ ...base, to: { ...to, trackUrl: null }, example: null }).text).not.toContain("See the track");
  });
});

describe("the learner's lesson and the waiting exam (owner, 2026-12-02)", () => {
  it("holds the next exam until all four checks are right; a miss brings a new question; the answers stay on the server", async () => {
    const { child, trackId, piece, next } = await childWithPiece();
    const me = learnerActor(child);
    expect(piece.scene).not.toBeNull(); // the key idea's picture
    expect(await examGate(child.id, next.id)).toBe(piece.id);
    expect(await startExam(child.id, next.id)).toBe(false);
    expect((await pieceGatesFor(child.id, [trackId])).get(trackId)?.pieceId).toBe(piece.id);

    const view = (await getPieceView(me, piece.id))!;
    expect(view.slots).toHaveLength(4);
    expect(view.exam).toEqual({ id: next.id, number: next.number });
    expect(JSON.stringify(view)).not.toMatch(/"answer"|"why"/); // nothing that gives the answer away
    expect(view.evidence[0]?.fix).toBeTruthy();

    // A miss: the reason and the right option come back; the same question can't be answered again.
    const miss = (await answerPieceCheck(me, piece.id, 0, 2))!;
    expect(miss.slot).toMatchObject({ done: false, misses: 1, result: { chose: 2, rightIndex: 0 } });
    const again = (await answerPieceCheck(me, piece.id, 0, 0))!;
    expect(again.slot.done).toBe(false);
    const fresh = (await nextPieceQuestion(me, piece.id, 0))!;
    expect(fresh.slot.question).not.toBe(miss.slot.question);
    expect(fresh.slot.result).toBeNull();

    for (const i of [0, 1, 2]) expect((await answerPieceCheck(me, piece.id, i, 0))!.passed).toBe(false);
    expect(await startExam(child.id, next.id)).toBe(false);
    expect((await answerPieceCheck(me, piece.id, 3, 0))!.passed).toBe(true);
    expect(await examGate(child.id, next.id)).toBeNull();
    expect(await startExam(child.id, next.id)).toBe(true);
    expect((await getPieceView(me, piece.id))!.passed).toBe(true);
  }, 60_000);

  it("lets the parent open the exam without the check, but not the child, and keeps other learners out", async () => {
    const { parent, child, piece, next } = await childWithPiece();
    const other = await makeSelfLearner();
    expect(await getPieceView(learnerActor(other), piece.id)).toBeNull();
    expect(await answerPieceCheck(learnerActor(other), piece.id, 0, 0)).toBeNull();
    expect(await unlockPiece(learnerActor(child), piece.id)).toBe(false);
    expect(await unlockPiece(parentActor((await makeParent()).id), piece.id)).toBe(false);
    expect((await trackPiece(piece.trackId))?.waiting).toBe(true);

    expect(await unlockPiece(parentActor(parent.id), piece.id)).toBe(true);
    expect((await trackPiece(piece.trackId))?.waiting).toBe(false);
    expect(await startExam(child.id, next.id)).toBe(true);
  }, 60_000);
});

describe("reading past blanks, and the owner's check-now command (owner, 2026-12-02)", () => {
  /** Exams where the weak topic is left blank (the rest right). */
  async function blankExams(studentId: string, trackId: string, count: number) {
    for (let i = 0; i < count; i++) {
      const [exam] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
      await startExam(studentId, exam!.id);
      for (const q of (await getPaper(studentId, exam!.id))!.questions) {
        const [full] = await db.select({ q: questions, t: topics }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, q.id));
        if (full!.t.name === WEAK) continue;
        await saveAnswer(studentId, exam!.id, q.id, q.type === "multiple_choice" ? { chosenOption: full!.q.correctOption, text: null } : { chosenOption: null, text: full!.q.expectedAnswer });
      }
      await submitExam(studentId, exam!.id);
      await markExamJob({ examId: exam!.id });
      await missingPiecesJob({ examId: exam!.id });
      await writeExamJob({ trackId }, ctx);
    }
  }

  it("finds the mistake in what the learner last wrote, even when the recent answers are blank", async () => {
    const parent = await makeParent();
    const child = await makeStudent(parent.id, { timeZone: "UTC" });
    const { trackId } = await makeTrackWithExam(parent.id, child.id);
    await runExams(child.id, trackId, 3, (t) => t !== WEAK); // the same wrong answers, exams 1–3
    await blankExams(child.id, trackId, 3); // then nothing, exams 4–6
    const [piece] = await pieces(trackId);
    expect(piece).toMatchObject({ status: "active", examNumber: 5 });
    expect(piece!.evidence.every((e) => e.exam <= 3 && e.given)).toBe(true);
  }, 60_000);

  it("checks a chosen topic at once, before the warm-up, and refuses while a piece is open", async () => {
    const parent = await makeParent();
    const child = await makeStudent(parent.id, { timeZone: "UTC" });
    const { trackId } = await makeTrackWithExam(parent.id, child.id);
    await runExams(child.id, trackId, 2, (t) => t !== WEAK);
    expect(await pieces(trackId)).toHaveLength(0); // the job waits for exam 5
    expect(await checkTopicNow(trackId, "no such topic")).toMatchObject({ error: expect.stringContaining("no topic") });

    const res = await checkTopicNow(trackId, WEAK.toLowerCase());
    expect(res).toMatchObject({ checked: true, found: true });
    const [piece] = await pieces(trackId);
    expect(piece).toMatchObject({ status: "active", examNumber: 2 });
    expect(piece!.lesson).not.toBeNull();
    const [next] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
    expect(await examGate(child.id, next!.id)).toBe(piece!.id);
    expect((await subjects(parent.email))[0]).toContain("has one missing piece");
    expect(await checkTopicNow(trackId, WEAK)).toEqual({ error: "the track already has an open missing piece" });
  }, 60_000);
});
