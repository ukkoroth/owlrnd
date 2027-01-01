import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayIn } from "@/domain/tracks";
import { cleanup, learnerActor, makeParent, makeSelfLearner, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { buildDailyEmail } from "./dailyEmail";
import { db } from "./db";
import { exams, jobs, questions, topicLessons, topics, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { getPaper, getStudentTracks, saveAnswer, startExam, submitExam } from "./exams";
import { answerLessonCheck, getLearnChoice, getLearnView, learnGate, learnInfoFor, startLearnFirst, taughtInClass, unlockLearnExam, writeLessonsJob } from "./learnFirst";
import { learnVisitsOf, moveLearnVisit, startLearnVisit } from "./learnTime";
import { markExamJob } from "./marking";
import { getResult } from "./results";
import { createTrackFromDraft, listTracks, sendChatTurn } from "./tracks";

// Learn first (owner, 2026-12-30). Runs against the docker Postgres with the fake AI.

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "write_lessons", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };
type Kid = { id: string; type: "self_managed" | "parent_managed"; parentId: string | null };

const trackRow = async (id: string) => (await db.select().from(tracks).where(eq(tracks.id, id)))[0]!;
const jobsOf = (type: string, trackId: string) => db.select().from(jobs).where(and(eq(jobs.type, type), eq(jobs.status, "queued"), sql`${jobs.payload}->>'trackId' = ${trackId}`)).orderBy(asc(jobs.createdAt));
const readyExam = async (trackId: string) => (await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready"))))[0];

/** Runs the track's queued lesson and exam jobs until none is left, as the worker would. */
async function runWriting(trackId: string) {
  for (let i = 0; i < 12; i++) {
    const [lessonJob] = await jobsOf("write_lessons", trackId);
    const [examJob] = lessonJob ? [] : await jobsOf("write_exam", trackId);
    const job = lessonJob ?? examJob;
    if (!job) return;
    await db.delete(jobs).where(eq(jobs.id, job.id));
    await (lessonJob ? writeLessonsJob : writeExamJob)(job.payload, ctx);
  }
  throw new Error("the writing never settled");
}
/** Four topics: parts of 2 and 2. */
async function newTrack(learnFirst = true) {
  const parent = await makeParent({ timeZone: "UTC" });
  const child = await makeStudent(parent.id, { name: "Scout", timeZone: "UTC" });
  const actor = parentActor(parent.id);
  await sendChatTurn(actor, child.id, "Chemistry chapter 4: covalent bonds, carbon chains, saturated compounds and functional groups.", []);
  await sendChatTurn(actor, child.id, "Looks good.", []);
  const res = await createTrackFromDraft(actor, child.id, { learnFirst });
  if (!res.ok) throw new Error(res.error);
  await runWriting(res.trackId);
  return { parent, child: child as Kid, trackId: res.trackId };
}
/** Does the current part's lessons, every check right. */
async function learnPart(kid: Kid, trackId: string) {
  const view = (await getLearnView(learnerActor(kid), trackId))!;
  for (const l of view.lessons) for (const slot of [0, 1]) await answerLessonCheck(learnerActor(kid), l.id, slot, 0);
}
/** Takes, hands in and marks the ready exam with `right` answers right, then runs the writing that follows. */
async function takeExam(kid: Kid, trackId: string, right: number) {
  const exam = (await readyExam(trackId))!;
  expect(await startExam(kid.id, exam.id)).not.toBe(false);
  const paper = (await getPaper(kid.id, exam.id))!;
  for (const [i, q] of paper.questions.entries()) {
    const [full] = await db.select().from(questions).where(eq(questions.id, q.id));
    const ok = i < right;
    if (q.type === "multiple_choice") await saveAnswer(kid.id, exam.id, q.id, { chosenOption: ok ? full!.correctOption : (full!.correctOption! + 1) % 4, text: null });
    else await saveAnswer(kid.id, exam.id, q.id, { chosenOption: null, text: ok ? full!.expectedAnswer : "no" });
  }
  await submitExam(kid.id, exam.id);
  await markExamJob({ examId: exam.id });
  await runWriting(trackId);
  return exam;
}

describe("Learn first", () => {
  it("teaches part by part, holds each exam until its lessons are done, ends at basics done, and goes normal once taught", async () => {
    const { parent, child, trackId } = await newTrack();
    const me = learnerActor(child);

    // Part 1: its two lessons and its exam are written; the exam waits.
    let info = (await learnInfoFor([trackId])).get(trackId)!;
    expect(info).toMatchObject({ state: "learning", step: "lessons", part: 1, parts: 2, topicsTotal: 4, started: false });
    const exam1 = (await readyExam(trackId))!;
    expect(exam1.learnPart).toBe(1);
    expect(await learnGate(child.id, exam1.id)).toBe(trackId);
    expect(await startExam(child.id, exam1.id)).toBe(false);
    const [card] = await getStudentTracks(child.id);
    expect(card).toMatchObject({ exam: null, preparing: false });
    // Only what has been taught is asked, all of it easier, and no checkpoint.
    const asked = await db.selectDistinct({ part: topics.learnPart }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(and(eq(questions.trackId, trackId), sql`${questions.id} in (select question_id from exam_questions where exam_id = ${exam1.id})`));
    expect(asked).toEqual([{ part: 1 }]);
    expect(exam1).toMatchObject({ checkpoint: false, endGame: false });

    // One lesson done is not enough; the last one opens the exam and asks for part 2's lessons ahead.
    const view = (await getLearnView(me, trackId))!;
    for (const slot of [0, 1]) await answerLessonCheck(me, view.lessons[0]!.id, slot, 0);
    expect(await learnGate(child.id, exam1.id)).toBe(trackId);
    await answerLessonCheck(me, view.lessons[1]!.id, 0, 1); // missed
    const missed = (await answerLessonCheck(me, view.lessons[1]!.id, 0, 2))!; // missed again: moves on
    expect(missed.simpler).toBeTruthy();
    await answerLessonCheck(me, view.lessons[1]!.id, 1, 0);
    expect(await learnGate(child.id, exam1.id)).toBeNull();
    const ahead = await jobsOf("write_lessons", trackId);
    expect(ahead.map((j) => j.payload)).toEqual([{ trackId, part: 2, ahead: true }]);
    await runWriting(trackId);
    expect(await db.select().from(topicLessons).where(eq(topicLessons.trackId, trackId))).toHaveLength(4);

    // The exam opens part 2, whatever its score. It never moves the normal goal.
    await takeExam(child, trackId, 10);
    info = (await learnInfoFor([trackId])).get(trackId)!;
    expect(info).toMatchObject({ part: 2, step: "lessons", goodExams: 1, topicsRight: 2 });
    expect((await trackRow(trackId)).goalProgress).toBe(0);

    // A low score doesn't count; after the last part more easier exams come, with no lessons before them.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 0);
    info = (await learnInfoFor([trackId])).get(trackId)!;
    expect(info).toMatchObject({ state: "learning", step: "exam", practising: true, goodExams: 1 });
    await takeExam(child, trackId, 10);
    expect(await trackRow(trackId)).toMatchObject({ learnState: "basics_done", nextExam: "none", status: "active", goalProgress: 0 });
    expect(await readyExam(trackId)).toBeUndefined();
    const [listed] = (await listTracks(parentActor(parent.id), child.id))!;
    expect(listed!.learn).toMatchObject({ step: "basics_done", goodExams: 2, topicsRight: 4 });

    // The day's email says so, with the lessons done.
    const mail = (await buildDailyEmail("parent", parent.id, todayIn("UTC")))!;
    const day = mail.model.children[0]!.tracks[0]!;
    expect(day.stage).toBe("basics_done");
    expect(day.learned).toHaveLength(4);

    // Taught in class: ordinary exams, and the normal goal starts from nothing.
    expect(await taughtInClass(me, trackId)).toBe(true);
    await runWriting(trackId);
    const normal = (await readyExam(trackId))!;
    expect(normal.learnPart).toBeNull();
    expect(await learnGate(child.id, normal.id)).toBeNull();
    expect((await learnInfoFor([trackId])).size).toBe(0);
    // Exam 4 is a checkpoint, which never counts (rules §9f); exam 5 does.
    await takeExam(child, trackId, 10);
    expect((await trackRow(trackId)).goalProgress).toBe(0);
    await takeExam(child, trackId, 10);
    expect((await trackRow(trackId)).goalProgress).toBe(1);
    // The lessons can still be read.
    expect((await getLearnView(me, trackId, 1))!.lessons).toHaveLength(2);
  });

  it("keeps the time on lessons, with idle gaps capped, for the learner only (owner, 2027-01-01)", async () => {
    const { parent, child, trackId } = await newTrack();
    const me = learnerActor(child);
    const at = (min: number) => new Date(Date.UTC(2027, 0, 1, 8, min));
    const visit = (await startLearnVisit(me, trackId, at(0)))!;
    await moveLearnVisit(me, trackId, visit, at(3));
    await moveLearnVisit(me, trackId, visit, at(5));
    await moveLearnVisit(me, trackId, visit, at(4)); // late to arrive: adds nothing
    await moveLearnVisit(me, trackId, visit, at(55)); // left open: 15 of the 50 minutes
    expect(await learnVisitsOf(child.id)).toEqual([{ lastAt: at(55), ms: 20 * 60_000 }]);

    const other = await makeStudent(parent.id);
    expect(await startLearnVisit(learnerActor(other), trackId)).toBeNull();
    await moveLearnVisit(learnerActor(other), trackId, visit, at(58));
    expect((await learnVisitsOf(child.id))[0]!.ms).toBe(20 * 60_000);
    // Opened and left at once: nothing to show.
    await startLearnVisit(me, trackId, at(59));
    expect(await learnVisitsOf(child.id)).toHaveLength(1);
  });

  it("starts on a track that has had exams: the waiting exam is replaced, the scores stay", async () => {
    const parent = await makeParent();
    const child = await makeStudent(parent.id);
    const { trackId, examId } = await makeTrackWithExam(parent.id, child.id);
    await db.delete(jobs).where(sql`${jobs.payload}->>'trackId' = ${trackId}`);
    await takeExam(child, trackId, 2);
    expect((await readyExam(trackId))!.learnPart).toBeNull();

    // The child may ask for it, once.
    expect(await startLearnFirst(learnerActor(child), trackId)).toBe(true);
    expect(await startLearnFirst(learnerActor(child), trackId)).toBe(false);
    await runWriting(trackId);
    const next = (await readyExam(trackId))!;
    expect(next).toMatchObject({ learnPart: 1, number: 2 });
    const all = await db.select().from(exams).where(eq(exams.trackId, trackId)).orderBy(asc(exams.number));
    expect(all.map((e) => [e.id === examId, e.status])).toEqual([[true, "marked"], [false, "ready"]]);
  });

  it("can be turned on again after Taught in class now, and goes on where it stopped", async () => {
    const { parent, child, trackId } = await newTrack();
    const me = learnerActor(child);
    const again = async () => {
      expect(await taughtInClass(me, trackId)).toBe(true);
      await runWriting(trackId);
      expect((await readyExam(trackId))!.learnPart).toBeNull();
      expect((await getStudentTracks(child.id))[0]).toMatchObject({ canLearnFirst: true });
      expect(await startLearnFirst(me, trackId)).toBe(true);
      expect((await getStudentTracks(child.id))[0]!.canLearnFirst).toBe(false);
      await runWriting(trackId);
    };
    // Clicked back and forth: part 1's lessons wait again, with one done as before.
    for (const slot of [0, 1]) await answerLessonCheck(me, (await getLearnView(me, trackId))!.lessons[0]!.id, slot, 0);
    await again();
    await again();
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", part: 1, topics: [{ done: true }, { done: false }] });
    expect((await readyExam(trackId))!.learnPart).toBe(1);

    // From part 2: the part and the good exam are kept.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 10);
    await again();
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", part: 2, goodExams: 1, topicsRight: 2 });

    // After basics done it waits for class again, with no exam.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 10);
    expect((await trackRow(trackId)).learnState).toBe("basics_done");
    expect(await taughtInClass(parentActor(parent.id), trackId)).toBe(true);
    await runWriting(trackId);
    expect(await startLearnFirst(parentActor(parent.id), trackId)).toBe(true);
    await runWriting(trackId);
    expect(await trackRow(trackId)).toMatchObject({ learnState: "basics_done", nextExam: "none" });
    expect(await readyExam(trackId)).toBeUndefined();

    // A topic added while it was normal is taught next.
    expect(await taughtInClass(me, trackId)).toBe(true);
    await runWriting(trackId);
    await db.insert(topics).values({ trackId, name: "Extra topic", position: 99 });
    expect(await startLearnFirst(me, trackId)).toBe(true);
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", part: 3, parts: 3 });
  });

  it("teaches the weakest topics after 3 normal exams, goes back to normal by itself, and can teach the next ones", async () => {
    const { parent, child, trackId } = await newTrack(false);
    const me = learnerActor(child);
    expect((await getLearnChoice(me, trackId))!).toMatchObject({ kind: "whole", begun: false });
    for (let i = 0; i < 3; i++) await takeExam(child, trackId, 0);
    const goal = (await trackRow(trackId)).goalProgress;
    const choice = (await getLearnChoice(parentActor(parent.id), trackId))!;
    expect(choice).toMatchObject({ kind: "weak", more: 1, whole: true });
    expect(choice.topics).toHaveLength(3);

    // Its lessons come from the wrong answers; the exam waits for them and asks only these topics.
    expect(await startLearnFirst(me, trackId)).toBe(true);
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ weak: true, step: "lessons", part: 1, parts: 1, topicsTotal: 3, goodExams: 0 });
    const view = (await getLearnView(me, trackId))!;
    expect(view).toMatchObject({ weak: true, live: true });
    expect([...view.lessons.map((l) => l.topicName)].sort()).toEqual([...choice.topics].sort());
    expect(view.lessons[0]!.lesson.explain[0]).toContain("4 slips");
    const exam = (await readyExam(trackId))!;
    expect(exam).toMatchObject({ learnPart: 1, learnRound: 1, checkpoint: false });
    expect(await learnGate(child.id, exam.id)).toBe(trackId);
    const asked = await db.selectDistinct({ name: topics.name }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(sql`${questions.id} in (select question_id from exam_questions where exam_id = ${exam.id})`);
    expect(asked.map((a) => a.name).sort()).toEqual([...choice.topics].sort());

    // Stopped by hand and pressed again: on where it was, with the same topics.
    expect(await taughtInClass(me, trackId)).toBe(true);
    await runWriting(trackId);
    expect((await readyExam(trackId))!.learnPart).toBeNull();
    expect(await getLearnChoice(me, trackId)).toMatchObject({ kind: "resume" });
    expect(await startLearnFirst(me, trackId)).toBe(true);
    await runWriting(trackId);
    expect(await db.select().from(topicLessons).where(eq(topicLessons.trackId, trackId))).toHaveLength(3);

    // Two good exams end the round; a normal exam follows, and the normal goal hasn't moved.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 10);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ practising: true, goodExams: 1, step: "exam" });
    const last = await takeExam(child, trackId, 10);
    expect(await trackRow(trackId)).toMatchObject({ learnState: "taught", learnFocus: null, learnStoppedAt: null, learnRound: 1, goalProgress: goal, status: "active" });
    expect((await readyExam(trackId))!).toMatchObject({ learnPart: null, learnRound: 0 });
    const result = (await getResult(child.id, last.id))!;
    expect(result.roundDone).toBe(true);
    expect(result.nextFocus).toContain("Normal exams are back");
    const mail = (await buildDailyEmail("parent", parent.id, todayIn("UTC")))!;
    expect(JSON.stringify(mail.model)).toContain("lessons on weak topics");

    // The next round starts with the topic not taught yet, and has lessons of its own.
    const next = (await getLearnChoice(me, trackId))!;
    expect(next.kind).toBe("weak");
    expect(choice.topics).not.toContain(next.topics[0]);
    expect(await startLearnFirst(me, trackId)).toBe(true);
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ weak: true, goodExams: 0, topicsRight: 0, step: "lessons" });
    expect((await getLearnView(me, trackId))!.shelf.map((s) => [s.label, s.here])).toEqual([["Weak topics 1", false], ["Weak topics 2", true]]);
    expect((await getLearnView(me, trackId, undefined, 1))!).toMatchObject({ live: false });
  });

  it("teaches the whole chapter instead when asked, and a parent can open a round's exam without the lessons", async () => {
    const { parent, child, trackId } = await newTrack(false);
    for (let i = 0; i < 3; i++) await takeExam(child, trackId, 0);
    expect(await startLearnFirst(learnerActor(child), trackId, true)).toBe(true);
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ weak: false, part: 1, parts: 2, step: "lessons" });

    // Stopped, then a normal exam: weak topics are picked now, and the chapter's place is kept.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 10);
    expect((await trackRow(trackId)).learnPart).toBe(2);
    await taughtInClass(learnerActor(child), trackId);
    await runWriting(trackId);
    await takeExam(child, trackId, 0);
    expect(await startLearnFirst(parentActor(parent.id), trackId)).toBe(true);
    await runWriting(trackId);
    const exam = (await readyExam(trackId))!;
    expect(exam.learnRound).toBe(1);
    expect(await unlockLearnExam(parentActor(parent.id), trackId)).toBe(true);
    expect(await learnGate(child.id, exam.id)).toBeNull();
    await db.update(tracks).set({ learnState: "taught", learnFocus: null }).where(eq(tracks.id, trackId));
    expect(await getLearnChoice(learnerActor(child), trackId)).toMatchObject({ kind: "weak", whole: true, begun: true });
    expect(await startLearnFirst(learnerActor(child), trackId, true)).toBe(true);
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ weak: false, part: 2, goodExams: 1 });
  });

  it("lets an exam already started finish first, then teaches", async () => {
    const parent = await makeParent();
    const child = await makeStudent(parent.id);
    const { trackId, examId } = await makeTrackWithExam(parent.id, child.id);
    await startExam(child.id, examId);
    expect(await startLearnFirst(parentActor(parent.id), trackId)).toBe(true);
    await runWriting(trackId);
    expect((await getStudentTracks(child.id))[0]!.exam!.id).toBe(examId);
    await submitExam(child.id, examId);
    await markExamJob({ examId });
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", part: 1 });
  });

  it("only a parent opens an exam without the lessons; other people's tracks stay shut", async () => {
    const { parent, child, trackId } = await newTrack();
    const exam = (await readyExam(trackId))!;
    const other = await makeSelfLearner();
    for (const act of [unlockLearnExam, taughtInClass, startLearnFirst]) expect(await act(learnerActor(other), trackId)).toBe(false);
    const view = (await getLearnView(learnerActor(child), trackId))!;
    expect(await answerLessonCheck(learnerActor(other), view.lessons[0]!.id, 0, 0)).toBeNull();
    expect(await getLearnView(learnerActor(other), trackId)).toBeNull();

    expect(await unlockLearnExam(learnerActor(child), trackId)).toBe(false);
    expect(await learnGate(child.id, exam.id)).toBe(trackId);
    expect(await unlockLearnExam(parentActor(parent.id), trackId)).toBe(true);
    expect(await learnGate(child.id, exam.id)).toBeNull();
    expect(await startExam(child.id, exam.id)).not.toBe(false);
  });

  it("two writers at once leave one exam, and lessons are asked for once", async () => {
    const { parent, child, trackId } = await newTrack(false);
    expect(await startLearnFirst(parentActor(parent.id), trackId)).toBe(true);
    await Promise.all([writeExamJob({ trackId }, ctx), Promise.resolve()]);
    await writeExamJob({ trackId }, ctx);
    expect(await jobsOf("write_lessons", trackId)).toHaveLength(1);
    await runWriting(trackId);
    await db.delete(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
    await Promise.all([writeExamJob({ trackId }, ctx), writeExamJob({ trackId }, ctx)]);
    expect(await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")))).toHaveLength(1);
    expect((await learnInfoFor([trackId])).get(trackId)!.step).toBe("lessons");
    expect(child.id).toBeTruthy();
  });
});
