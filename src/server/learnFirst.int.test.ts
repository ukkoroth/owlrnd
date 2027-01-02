import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { switchMessage } from "@/domain/trackSwitch";
import type { TrackType } from "@/domain/trackType";
import { todayIn } from "@/domain/tracks";
import { cleanup, learnerActor, makeParent, makeSelfLearner, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { buildDailyEmail } from "./dailyEmail";
import { db } from "./db";
import { examQuestions, exams, jobs, questions, topicLessons, topics, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { getPaper, getStudentTracks, saveAnswer, startExam, submitExam } from "./exams";
import { answerLessonCheck, getLearnChoice, getLearnView, getSwitchView, planSeen, switchTrackType, learnGate, learnInfoFor, startLearnFirst, taughtInClass, unlockLearnExam, writeLessonsJob } from "./learnFirst";
import { answerRecall, writeRecallJob, type RecallMode } from "./learnRecall";
import { learnVisitsOf, moveLearnVisit, startLearnVisit } from "./learnTime";
import { markExamJob } from "./marking";
import { getResult } from "./results";
import { getPlanTrack } from "./trackExtras";
import { createTrackFromDraft, listTracks, sendChatTurn } from "./tracks";

// Learn first (owner, 2026-12-30). Runs against the docker Postgres with the fake AI.

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "write_lessons", "write_recall", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals"]));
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
async function newTrack(trackType: TrackType = "learner") {
  const parent = await makeParent({ timeZone: "UTC" });
  const child = await makeStudent(parent.id, { name: "Scout", timeZone: "UTC" });
  const actor = parentActor(parent.id);
  await sendChatTurn(actor, child.id, "Chemistry chapter 4: covalent bonds, carbon chains, saturated compounds and functional groups.", []);
  await sendChatTurn(actor, child.id, "Looks good.", []);
  const res = await createTrackFromDraft(actor, child.id, { trackType });
  if (!res.ok) throw new Error(res.error);
  await runWriting(res.trackId);
  return { parent, child: child as Kid, trackId: res.trackId };
}
/** Does the current part's lessons and answers from memory, all right. */
async function learnPart(kid: Kid, trackId: string) {
  const view = (await getLearnView(learnerActor(kid), trackId))!;
  for (const l of view.lessons) for (const slot of [0, 1]) await answerLessonCheck(learnerActor(kid), l.id, slot, 0);
  await recall(kid, trackId);
}
/** The round after the lessons, every answer right. */
async function recall(kid: Kid, trackId: string) {
  let next = (await getLearnView(learnerActor(kid), trackId))!.recall?.next;
  while (next) {
    const r = await answerRecall(learnerActor(kid), trackId, "round", next.lessonId, next.index, `answer ${next.index + 1}`);
    if (!r.ok) throw new Error("recall answer refused");
    next = r.view!.next;
  }
}
/** Puts the track's marked exams a day back, as if the next one is taken tomorrow. */
const nextDay = (trackId: string) => db.update(exams).set({ submittedAt: sql`${exams.submittedAt} - interval '1 day'` }).where(and(eq(exams.trackId, trackId), eq(exams.status, "marked")));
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
    // Then the answers from memory (owner, 2027-01-02).
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", recallLeft: 4 });
    expect(await learnGate(child.id, exam1.id)).toBe(trackId);
    await recall(child, trackId);
    expect(await learnGate(child.id, exam1.id)).toBeNull();
    const ahead = await jobsOf("write_lessons", trackId);
    expect(ahead.map((j) => j.payload)).toEqual([{ trackId, part: 2, ahead: true }]);
    await runWriting(trackId);
    expect(await db.select().from(topicLessons).where(eq(topicLessons.trackId, trackId))).toHaveLength(4);

    // The exam opens part 2, whatever its score. It never moves the normal goal.
    await takeExam(child, trackId, 10);
    info = (await learnInfoFor([trackId])).get(trackId)!;
    expect(info).toMatchObject({ part: 2, step: "lessons", goodExams: 0, topicsRight: 2 });
    expect((await trackRow(trackId)).goalProgress).toBe(0);

    // A low score doesn't count; after the last part come bridge exams, with no lessons before them.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 0);
    info = (await learnInfoFor([trackId])).get(trackId)!;
    expect(info).toMatchObject({ state: "learning", step: "exam", practising: true, goodExams: 0 });
    expect(await readyExam(trackId)).toMatchObject({ learnBridge: true });
    // Two good ones on one day count once; the day after, the basics are done.
    await takeExam(child, trackId, 10);
    await takeExam(child, trackId, 10);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ goodExams: 1, goodToday: true });
    await nextDay(trackId);
    // Six of the seven typed answers wrong: the multiple choice alone isn't enough.
    await takeExam(child, trackId, 4);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ goodExams: 1, goodToday: false });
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
    // The first two are gentler, never a checkpoint, and count as normal exams do (owner, 2027-01-02).
    const levels = async (examId: string) => (await db.select({ d: questions.difficulty }).from(questions).where(sql`${questions.id} in (select question_id from exam_questions where exam_id = ${examId})`)).map((x) => x.d);
    for (const n of [1, 2]) {
      const gentle = (await readyExam(trackId))!;
      expect(gentle).toMatchObject({ learnPart: null, learnBridge: false, checkpoint: false, endGame: false });
      expect((await levels(gentle.id)).every((d) => d === 2)).toBe(true);
      await takeExam(child, trackId, 10);
      expect((await trackRow(trackId)).goalProgress).toBe(n);
    }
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
      expect((await getStudentTracks(child.id))[0]).toMatchObject({ extras: { type: "fast", switchable: true } });
      expect(await startLearnFirst(me, trackId)).toBe(true);
      expect((await getStudentTracks(child.id))[0]!.extras).toMatchObject({ type: "learner", switchable: true }); // its lessons are there already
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
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", part: 2, goodExams: 0, topicsRight: 2 });

    // After basics done it waits for class again, with no exam.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 10);
    await takeExam(child, trackId, 10);
    await nextDay(trackId);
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
    const { parent, child, trackId } = await newTrack("fast");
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
    expect(exam).toMatchObject({ learnPart: 1, learnRound: 1, learnBridge: true, checkpoint: false });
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
    const mail = (await buildDailyEmail("parent", parent.id, todayIn("UTC")))!;
    expect(JSON.stringify(mail.model)).toContain("lessons on weak topics");
    await nextDay(trackId);
    const last = await takeExam(child, trackId, 10);
    expect(await trackRow(trackId)).toMatchObject({ learnState: "taught", learnFocus: null, learnStoppedAt: null, learnRound: 1, goalProgress: goal, status: "active" });
    const back = (await readyExam(trackId))!;
    expect(back).toMatchObject({ learnPart: null, learnRound: 0 });
    // The first normal exam after a round is mostly on its topics.
    const mix = await db.select({ name: topics.name }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(sql`${questions.id} in (select question_id from exam_questions where exam_id = ${back.id})`);
    expect(mix.filter((m) => choice.topics.includes(m.name)).length).toBeGreaterThanOrEqual(6);
    const result = (await getResult(child.id, last.id))!;
    expect(result.roundDone).toBe(true);
    expect(result.nextFocus).toContain("Fast Track exams go on by themselves");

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
    const { parent, child, trackId } = await newTrack("fast");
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
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ weak: false, part: 2, goodExams: 0 });
  });

  it("answers from memory: the sort, a miss that comes back, and again the next day (owner, 2027-01-02)", async () => {
    const { parent, child, trackId } = await newTrack();
    const me = learnerActor(child);
    const say = (mode: RecallMode, q: { lessonId: string; index: number }, text: string) => answerRecall(me, trackId, mode, q.lessonId, q.index, text);
    const view = (await getLearnView(me, trackId))!;
    // Before the lessons: the question without its answer, asked once.
    expect(view.lessons[0]!.sort).toEqual({ question: "Recall 1 on Covalent bonds?", result: null });
    expect(JSON.stringify(view)).not.toContain("answer 1");
    const first = { lessonId: view.lessons[0]!.id, index: 0 };
    expect(await say("sort", first, "answer 1")).toMatchObject({ ok: true, correct: true });
    expect(await say("sort", first, "answer 1")).toMatchObject({ ok: false, stale: true });
    expect(await say("sort", { lessonId: view.lessons[1]!.id, index: 0 }, "")).toMatchObject({ ok: true, correct: false });
    expect((await getLearnView(me, trackId))!.lessons.map((l) => l.sort!.result)).toEqual(["right", "missed"]);
    // The round waits for the lessons.
    expect((await say("round", first, "answer 1")).ok).toBe(false);
    for (const l of view.lessons) for (const slot of [0, 1]) await answerLessonCheck(me, l.id, slot, 0);

    let now = (await getLearnView(me, trackId))!.recall!;
    expect(now).toMatchObject({ left: 4, total: 4 });
    const other = await makeSelfLearner();
    expect(await answerRecall(learnerActor(other), trackId, "round", now.next!.lessonId, now.next!.index, "answer 1")).toEqual({ ok: false, stale: false });
    const missed = now.next!;
    expect(await say("round", missed, "")).toMatchObject({ ok: true, correct: false, answer: "answer 1" });
    await recall(child, trackId);
    now = (await getLearnView(me, trackId))!.recall!;
    expect(now).toMatchObject({ left: 0, next: null });
    expect(await learnGate(child.id, (await readyExam(trackId))!.id)).toBeNull();

    // Nothing more today; tomorrow the one missed comes back, on Today and at the start of the lessons.
    expect((await getStudentTracks(child.id))[0]!.extras.recallDue).toBe(0);
    const [row] = await db.select().from(topicLessons).where(eq(topicLessons.id, missed.lessonId));
    await db.update(topicLessons).set({ recallState: row!.recallState!.map((s) => (s.due ? { ...s, due: todayIn("UTC") } : s)) }).where(eq(topicLessons.id, row!.id));
    expect((await getStudentTracks(child.id))[0]!.extras.recallDue).toBe(1);
    const due = (await getLearnView(me, trackId))!.due;
    expect(due).toMatchObject({ left: 1, next: { lessonId: missed.lessonId, index: missed.index } });
    expect(await answerRecall(parentActor(parent.id), trackId, "due", missed.lessonId, missed.index, "answer 1")).toEqual({ ok: false, stale: false });
    expect(await say("due", missed, "answer 1")).toMatchObject({ ok: true, correct: true, view: { left: 0 } });
    expect((await getStudentTracks(child.id))[0]!.extras.recallDue).toBe(0);
  });

  it("writes the questions for lessons from before them when they are opened, and never once they are read", async () => {
    const { child, trackId } = await newTrack();
    const me = learnerActor(child);
    await db.update(topicLessons).set({ recall: null, recallState: null }).where(eq(topicLessons.trackId, trackId));
    await getLearnView(me, trackId);
    const view = (await getLearnView(me, trackId))!;
    expect(view).toMatchObject({ recall: null, recallWriting: true });
    const [job, ...more] = await jobsOf("write_recall", trackId);
    expect(more).toEqual([]);
    await db.delete(jobs).where(eq(jobs.id, job!.id));
    await writeRecallJob(job!.payload, ctx);
    expect((await getLearnView(me, trackId))!).toMatchObject({ recallWriting: false, recall: { left: 4 } });

    await db.update(topicLessons).set({ recall: null }).where(eq(topicLessons.trackId, trackId));
    for (const l of view.lessons) for (const slot of [0, 1]) await answerLessonCheck(me, l.id, slot, 0);
    expect(await learnGate(child.id, (await readyExam(trackId))!.id)).toBeNull();
    await getLearnView(me, trackId);
    expect(await jobsOf("write_recall", trackId)).toEqual([]);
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
    const { parent, child, trackId } = await newTrack("fast");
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

describe("track types (owner, 2027-01-02)", () => {
  const card = async (kid: Kid) => (await getStudentTracks(kid.id))[0]!;

  it("Fast + Learner Track: short part exams, misses at the next part, then Fast Track exams by themselves to the same goal", async () => {
    const { child, trackId } = await newTrack("fast_learner");
    const me = learnerActor(child);
    expect(await trackRow(trackId)).toMatchObject({ trackType: "fast_learner", learnState: "learning" });
    const exam1 = (await readyExam(trackId))!;
    expect(await db.select().from(examQuestions).where(eq(examQuestions.examId, exam1.id))).toHaveLength(6);
    expect((await card(child)).extras).toMatchObject({ type: "fast_learner", planFirst: true, switchable: true, expected: null, parts: [{ part: 1, score: null }, { part: 2, score: null }] });

    // One answer from memory missed in part 1: nothing while that part is on, back as part 2 opens, the same day.
    const view = (await getLearnView(me, trackId))!;
    for (const l of view.lessons) for (const slot of [0, 1]) await answerLessonCheck(me, l.id, slot, 0);
    const miss = (await getLearnView(me, trackId))!.recall!.next!;
    await answerRecall(me, trackId, "round", miss.lessonId, miss.index, "");
    await recall(child, trackId);
    expect((await card(child)).extras.recallDue).toBe(0);
    await takeExam(child, trackId, 6);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ part: 2, quick: true, step: "lessons" });
    expect((await getLearnView(me, trackId))!.due).toMatchObject({ left: 1, next: { lessonId: miss.lessonId } });
    expect((await card(child)).extras).toMatchObject({ planFirst: false, parts: [{ score: { right: 6, of: 6 } }, { score: null }] });
    expect((await card(child)).extras.expected).toMatchObject({ change: null });

    // After the last part, whatever its score: no basics done, no second day, no button.
    await learnPart(child, trackId);
    await takeExam(child, trackId, 1);
    expect(await trackRow(trackId)).toMatchObject({ trackType: "fast_learner", learnState: "taught", learnFocus: null });
    const first = (await readyExam(trackId))!;
    expect(first).toMatchObject({ number: 3, learnPart: null, checkpoint: false });
    // At full level at once: the gentler exams are for a Learner Track (owner, 2027-01-02).
    const levels = await db.select({ d: questions.difficulty }).from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, first.id));
    expect(levels.some((x) => x.d >= 3)).toBe(true);
    expect((await card(child)).learn).toBeNull();
    await takeExam(child, trackId, 10);
    expect((await trackRow(trackId)).goalProgress).toBe(1);

    // On the day of the test everything missed can be gone over.
    await db.update(tracks).set({ testDate: todayIn("UTC") }).where(eq(tracks.id, trackId));
    expect((await card(child)).extras).toMatchObject({ examToday: true, recallDue: 1 });
  });

  it("says what a switch does, refuses it during an exam or while something is prepared, and keeps the scores", async () => {
    const { parent, child, trackId } = await newTrack("learner");
    const me = learnerActor(child);
    const view = await getSwitchView(me, trackId, "fast");
    expect(switchMessage(view!).text).toContain("The lessons stop and exams start now");
    expect(await getSwitchView(me, trackId, "learner")).toBeNull(); // its own type
    const stranger = await makeSelfLearner();
    expect(await getSwitchView(learnerActor(stranger), trackId, "fast")).toBeNull();
    expect(await switchTrackType(learnerActor(stranger), trackId, "fast")).toBe(false);

    // To the quick pace: the same lessons, a shorter exam behind them.
    expect(await switchTrackType(me, trackId, "fast_learner")).toBe(true);
    expect(await getSwitchView(me, trackId, "fast")).not.toBeNull(); // the lessons can be opened, though the exam is being written
    await runWriting(trackId);
    expect(await db.select().from(examQuestions).where(eq(examQuestions.examId, (await readyExam(trackId))!.id))).toHaveLength(6);

    // The parent may switch too. Nothing while the next exam is written.
    expect(await switchTrackType(parentActor(parent.id), trackId, "fast")).toBe(true);
    expect(await trackRow(trackId)).toMatchObject({ trackType: "fast", learnState: "taught" });
    expect(await getSwitchView(me, trackId, "learner")).toBeNull();
    expect(await switchTrackType(me, trackId, "learner")).toBe(false);
    await runWriting(trackId);

    // An exam started is finished first.
    const exam = (await readyExam(trackId))!;
    await startExam(child.id, exam.id);
    const blocked = switchMessage((await getSwitchView(me, trackId, "learner"))!);
    expect(blocked).toMatchObject({ confirm: false, text: `Finish exam ${exam.number} first. Then you can switch track.` });
    expect(await switchTrackType(me, trackId, "learner")).toBe(false);
    await db.update(exams).set({ status: "ready", startedAt: null }).where(eq(exams.id, exam.id));
    expect(await switchTrackType(me, trackId, "learner")).toBe(true);
    await runWriting(trackId);
    expect((await learnInfoFor([trackId])).get(trackId)).toMatchObject({ step: "lessons", part: 1, quick: false });
  });

  it("names the weakest topics after 3 exams, and a round on them ends on a Fast Track", async () => {
    const { child, trackId } = await newTrack("fast");
    const me = learnerActor(child);
    for (let i = 0; i < 3; i++) await takeExam(child, trackId, 0);
    const message = switchMessage((await getSwitchView(me, trackId, "learner"))!);
    expect(message).toMatchObject({ text: "Lessons on your 3 weakest topics first:", whole: true, confirm: true });
    expect(message.topics).toHaveLength(3);
    expect(await switchTrackType(me, trackId, "fast_learner")).toBe(true);
    await runWriting(trackId);
    await learnPart(child, trackId);
    await takeExam(child, trackId, 0);
    // One exam on them, then Fast Track's.
    expect(await trackRow(trackId)).toMatchObject({ trackType: "fast_learner", learnState: "taught", learnFocus: null });
  });

  it("shows Your plan until Start is pressed, once", async () => {
    const { parent, child, trackId } = await newTrack("fast");
    const me = learnerActor(child);
    const plan = (await getPlanTrack(me, trackId))!;
    expect(plan).toMatchObject({ planFirst: true, lessons: false, exam: (await readyExam(trackId))!.id });
    expect(plan.topics).toHaveLength(4);
    expect(await getPlanTrack(parentActor(parent.id), trackId)).toBeNull(); // the learner's screen
    expect(await planSeen(parentActor(parent.id), trackId)).toBe(false);
    expect((await card(child)).extras.planFirst).toBe(true);
    expect(await planSeen(me, trackId)).toBe(true);
    expect((await card(child)).extras.planFirst).toBe(false);
    // Nor does switching bring it back.
    expect(await switchTrackType(me, trackId, "learner")).toBe(true);
    await runWriting(trackId);
    expect((await card(child)).extras.planFirst).toBe(false);
  });

  it("Learner Track: done for today after a good exam, and the next one can still be taken", async () => {
    const { child, trackId } = await newTrack("learner");
    for (let i = 0; i < 2; i++) {
      await learnPart(child, trackId);
      await takeExam(child, trackId, 10);
    }
    expect((await card(child)).extras.doneToday).toBe(false);
    await takeExam(child, trackId, 10);
    const t = await card(child);
    expect(t.extras.doneToday).toBe(true);
    expect(t.exam).not.toBeNull();
    await nextDay(trackId);
    expect((await card(child)).extras.doneToday).toBe(false);
  });
});
