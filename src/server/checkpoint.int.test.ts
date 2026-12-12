import { and, asc, eq, inArray } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import sharp from "sharp";
import { rules } from "@/config/rules";
import { scoreOutOf10 } from "@/domain/scoring";
import { cleanup, makeParent, makeStudent, makeTrackWithExam } from "../../tests/db-helpers";
import { db } from "./db";
import { answerFiles, examQuestions, exams, jobs, marks, pointsEvents, questions, topicResults, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { addAnswerPhoto, getPaper, getStudentTracks, removeAnswerPhoto, rushCheck, saveAnswer, startExam, submitExam } from "./exams";
import { fileKeysForStudent } from "./jobs/files";
import { markExamJob } from "./marking";
import { getMarkedPaper } from "./results";

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
  process.env.OWLRND_RUSH_GUARD = "off";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "mark_exam", "missing_pieces", "write_flashcards", "write_facts", "draw_visuals", "write_pool"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };

/** Answers every ordinary question right. */
async function takeRight(studentId: string, examId: string) {
  await startExam(studentId, examId);
  const paper = (await getPaper(studentId, examId))!;
  for (const q of paper.questions) {
    const [full] = await db.select().from(questions).where(eq(questions.id, q.id));
    if (q.type === "multiple_choice") await saveAnswer(studentId, examId, q.id, { chosenOption: full!.correctOption, text: null });
    else if (q.type === "short") await saveAnswer(studentId, examId, q.id, { chosenOption: null, text: full!.expectedAnswer });
  }
  return paper;
}

async function nextExam(trackId: string) {
  await writeExamJob({ trackId }, ctx);
  const [exam] = await db.select().from(exams).where(eq(exams.trackId, trackId)).orderBy(asc(exams.createdAt)).then((r) => r.slice(-1));
  return exam!;
}

describe("checkpoints (owner, 2026-12-12)", () => {
  it("every 4th exam has written answers, marked point by point with photos, giving topic results", async () => {
    const parent = await makeParent();
    const student = await makeStudent(parent.id, { name: "Scout", timeZone: "UTC" });
    const { trackId, examId } = await makeTrackWithExam(parent.id, student.id, "Physics chapter 12: Ohm's law, resistors in series, resistors in parallel and electrical power.");

    // Faster mastery (owner, 2026-12-12) can finish a small track by exam 3: keep it going to reach the checkpoint.
    await db.update(tracks).set({ goalRunLength: 10 }).where(eq(tracks.id, trackId));
    // Exams 1–3: ordinary papers, all right.
    let id = examId;
    for (let n = 1; n <= 3; n++) {
      const [e] = await db.select().from(exams).where(eq(exams.id, id));
      expect(e!.checkpoint).toBe(false);
      await takeRight(student.id, id);
      await submitExam(student.id, id);
      await markExamJob({ examId: id });
      id = (await nextExam(trackId)).id;
    }

    // Exam 4: a checkpoint, two written answers and nothing else (owner, 2026-12-12).
    const [cp] = await db.select().from(exams).where(eq(exams.id, id));
    expect(cp!.number).toBe(4);
    expect(cp!.checkpoint).toBe(true);
    const card = (await getStudentTracks(student.id)).find((t) => t.id === trackId)!;
    expect([card.exam!.checkpoint, card.exam!.questionCount, card.exam!.written]).toEqual([true, 2, 2]);
    const paper = await takeRight(student.id, id);
    expect(paper.checkpoint).toBe(true);
    expect(paper.questions.map((q) => q.type)).toEqual(["long", "long"]);
    const [w1, w2] = paper.questions.filter((q) => q.type === "long");
    expect(w1!.marks).toBe(3);

    // Photos: only on written questions, at most 3, removable.
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#fff" } }).png().toBuffer();
    // Not on another exam's question.
    const [other] = await db.select({ id: examQuestions.questionId }).from(examQuestions).where(eq(examQuestions.examId, examId));
    expect(await addAnswerPhoto(student.id, id, other!.id, { name: "a.png", type: "image/png", data: png })).toEqual({ error: "not_found" });
    expect(await addAnswerPhoto(student.id, id, w2!.id, { name: "notes.txt", type: "text/plain", data: Buffer.from("hello") })).toEqual({ error: "not_a_photo" });
    const added = [];
    for (let i = 0; i < 3; i++) added.push(await addAnswerPhoto(student.id, id, w2!.id, { name: `p${i}.png`, type: "image/png", data: png }));
    expect(await addAnswerPhoto(student.id, id, w2!.id, { name: "p4.png", type: "image/png", data: png })).toEqual({ error: "too_many" });
    expect(await removeAnswerPhoto(student.id, id, (added[2] as { id: string }).id)).toBe(true);
    expect((await getPaper(student.id, id))!.questions.find((q) => q.id === w2!.id)!.photos).toHaveLength(2);
    expect((await db.transaction((tx) => fileKeysForStudent(tx, student.id))).filter((k) => k.startsWith("answers/"))).toHaveLength(2);

    // Written answer 1 typed (two of three points), 2 only on photos (all points): long text is kept.
    expect(await saveAnswer(student.id, id, w1!.id, { chosenOption: null, text: `${"x".repeat(400)} point 1 and point 2` })).toBe(true);
    expect((await getPaper(student.id, id))!.answers[w1!.id]!.text!.length).toBeGreaterThan(300);
    expect(await rushCheck(student.id, id)).toBeNull();
    const [before] = await db.select({ p: tracks.goalProgress }).from(tracks).where(eq(tracks.id, trackId));
    await submitExam(student.id, id);
    await markExamJob({ examId: id });

    // Left out of the goal run, and no improvement points either way (owner, 2026-12-12).
    const [afterCp] = await db.select({ p: tracks.goalProgress }).from(tracks).where(eq(tracks.id, trackId));
    expect(afterCp!.p).toBe(before!.p);
    expect((await db.select().from(pointsEvents).where(eq(pointsEvents.examId, id))).map((e) => e.kind)).not.toContain("improvement");

    const [marked] = await db.select().from(exams).where(eq(exams.id, id));
    // Written answers only (owner, 2026-12-12): 2 + 3 of 6 marks.
    expect(marked!.score).toBe(scoreOutOf10(5, 6));
    const ms = await db.select().from(marks).where(eq(marks.examId, id));
    const m1 = ms.find((m) => m.questionId === w1!.id)!;
    const m2 = ms.find((m) => m.questionId === w2!.id)!;
    expect([m1.marksAwarded, m1.verdict, m1.points]).toEqual([2, "missed", [true, true, false]]);
    expect([m2.marksAwarded, m2.verdict, m2.readFromPhoto]).toEqual([3, "correct", "Working read from 2 photos."]);

    // One topic result per topic a written answer covers; written answers count as "explain".
    const [q1] = await db.select().from(questions).where(eq(questions.id, w1!.id));
    expect(q1!.angle).toBe("explain");
    const tr = await db.select().from(topicResults).where(and(eq(topicResults.examId, id), eq(topicResults.questionId, w1!.id)));
    expect(tr.map((r) => [r.topicId, r.correct]).sort()).toEqual(
      [
        [q1!.markingPoints![0]!.topicId, false], // points 1 and 3: point 3 missed
        [q1!.markingPoints![1]!.topicId, true],
      ].sort(),
    );

    // The marked paper shows each point with its topic, and the photos.
    const mp = (await getMarkedPaper(student.id, id))!;
    const mw2 = mp.questions.find((q) => q.id === w2!.id)!;
    expect(mw2.points!.every((p) => p.met && p.topic)).toBe(true);
    expect(mw2.photos).toHaveLength(2);

    // Written answers never go into the question pool or onto a later paper.
    const n5 = await nextExam(trackId);
    const later = await db.select({ type: questions.type }).from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, n5.id));
    expect(n5.checkpoint).toBe(false);
    expect(later.some((q) => q.type === "long")).toBe(false);
    expect(await db.select().from(answerFiles).where(eq(answerFiles.examId, id))).toHaveLength(2);
  });
});
