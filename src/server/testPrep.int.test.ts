import { and, eq, inArray, isNull } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, learnerActor, makeParent, makeSelfLearner, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { db } from "./db";
import { exams, jobs, pointsEvents, questions, testPreps, topics, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { getPaper, getStudentTracks, saveAnswer, startExam, submitExam } from "./exams";
import { markExamJob } from "./marking";
import { examGate } from "./missingPieces";
import { getResult, recentScores } from "./results";
import { closeTestPrep, getTestPrepView, reopenTestPrep, startNextRound, startTestPrep, testPrepReady, writeTestPrepJob, writeTestSheetJob } from "./testPrep";
import { examHistory } from "./trackUpdates";

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals", "write_test_prep", "write_test_sheet"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };
const WEAK = "Resistors in parallel";

/** Takes a ready exam: `right(topic)` decides each answer. */
async function takeExam(studentId: string, examId: string, right: (topic: string) => boolean) {
  expect(await startExam(studentId, examId)).toBe(true);
  const paper = (await getPaper(studentId, examId))!;
  for (const q of paper.questions) {
    const [full] = await db.select({ q: questions, t: topics }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, q.id));
    const ok = right(full!.t.name);
    if (q.type === "multiple_choice") await saveAnswer(studentId, examId, q.id, { chosenOption: ok ? full!.q.correctOption : (full!.q.correctOption! + 1) % 4, text: null });
    else await saveAnswer(studentId, examId, q.id, { chosenOption: null, text: ok ? full!.q.expectedAnswer : "no idea" });
  }
  await submitExam(studentId, examId);
  await markExamJob({ examId });
}

/** A track with a few marked exams (the weak topic missed in the first two), then finished. */
async function finishedTrack(kind: "child" | "self" = "child") {
  const parent = kind === "child" ? await makeParent() : null;
  const learner = parent ? await makeStudent(parent.id, { timeZone: "UTC" }) : await makeSelfLearner({ timeZone: "UTC" });
  const { trackId } = await makeTrackWithExam(parent ? parent.id : learnerActor(learner), learner.id);
  for (let i = 0; i < 3; i++) {
    const [exam] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
    await takeExam(learner.id, exam!.id, (t) => i >= 2 || t !== WEAK);
    await writeExamJob({ trackId }, ctx);
  }
  // Finish the track by hand: the goal itself is tested elsewhere. A minute ago, so a database clock a little behind
  // this one never makes the new prep look older than the goal.
  await db.delete(exams).where(and(eq(exams.trackId, trackId), inArray(exams.status, ["ready", "in_progress"])));
  await db.update(tracks).set({ status: "goal_reached", goalReachedAt: new Date(Date.now() - 60_000), goalProgress: 3, nextExam: "none" }).where(eq(tracks.id, trackId));
  return { parent, learner, trackId };
}

const topicOf = async (questionId: string) =>
  (await db.select({ name: topics.name }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, questionId)))[0]!.name;

describe("test prep on a finished track (owner, 2026-12-10)", () => {
  it("starts only when pressed, aims round 1 at the hardest topic, and never changes the goal", async () => {
    const { learner, trackId } = await finishedTrack();
    const actor = learnerActor(learner);

    // Nothing exists until Test prep is pressed.
    expect((await getTestPrepView(actor, trackId))!.prep).toBeNull();
    const id = (await startTestPrep(actor, trackId))!;
    expect(id).toBeTruthy();
    // Today shows round 1 on its way with the other exams.
    expect((await getStudentTracks(learner.id)).find((t) => t.id === trackId)!.testPrepWriting).toEqual({ round: 1, kind: "practice", hold: null });
    // Pressing again opens the same one.
    expect(await startTestPrep(actor, trackId)).toBe(id);
    const queued = await db.select().from(jobs).where(inArray(jobs.type, ["write_test_prep", "write_test_sheet"]));
    expect(queued.filter((j) => (j.payload as { testPrepId: string }).testPrepId === id).map((j) => j.type).sort()).toEqual(["write_test_prep", "write_test_sheet"]);

    await writeTestPrepJob({ testPrepId: id, round: 1, kind: "practice" }, ctx);
    const [round1] = await db.select().from(exams).where(eq(exams.testPrepId, id));
    expect(round1).toMatchObject({ status: "ready", testPrepRound: 1 });
    const paper = (await getPaper(learner.id, round1!.id))!;
    expect(paper.questions).toHaveLength(10);
    const names = await Promise.all(paper.questions.map((q) => topicOf(q.id)));
    // The one topic ever missed gets the most it can (4), the rest are harder questions on the others.
    expect(names.filter((n) => n === WEAK)).toHaveLength(4);

    // It isn't the track's next exam, and no missing piece holds it.
    const card = (await getStudentTracks(learner.id)).find((t) => t.id === trackId)!;
    expect(card.exam).toBeNull();
    // Today shows it as a paper to take instead (owner, 2026-12-10).
    expect(card.testPrepPaper).toMatchObject({ id: round1!.id, round: 1, status: "ready", questionCount: 10 });
    expect(card.testPrepWriting).toBeNull();
    expect(card.testPrepState).toMatchObject({ step: "take", round: 1 });
    expect(await examGate(learner.id, round1!.id)).toBeNull();

    const before = (await db.select().from(tracks).where(eq(tracks.id, trackId)))[0]!;
    await takeExam(learner.id, round1!.id, (t) => t !== WEAK);
    const after = (await db.select().from(tracks).where(eq(tracks.id, trackId)))[0]!;
    expect(after).toMatchObject({ status: "goal_reached", goalProgress: before.goalProgress, nextExam: "none" });
    expect((await db.select().from(exams).where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), eq(exams.status, "ready")))).length).toBe(0);
    const missingPieceJobs = await db.select().from(jobs).where(eq(jobs.type, "missing_pieces"));
    expect(missingPieceJobs.some((j) => (j.payload as { examId: string }).examId === round1!.id)).toBe(false);
    const points = await db.select().from(pointsEvents).where(eq(pointsEvents.examId, round1!.id));
    expect(points.some((p) => p.kind === "improvement")).toBe(false);
    expect(points.some((p) => p.kind === "finish")).toBe(true);

    // The card's score bars and the result page leave it out of the track's exams.
    expect((await recentScores([trackId])).get(trackId)).toHaveLength(3);
    const result = (await getResult(learner.id, round1!.id))!;
    expect(result.testPrep).toEqual({ id, round: 1, kind: "practice" });
    expect(result.nextFocus).toBeNull();
  });

  it("practises until every weak topic is cleared, explains a stuck one, then mock tests until full marks (owner, 2026-12-10)", async () => {
    const { learner, trackId } = await finishedTrack();
    const actor = learnerActor(learner);
    const id = (await startTestPrep(actor, trackId))!;
    await writeTestPrepJob({ testPrepId: id, round: 1, kind: "practice" }, ctx);
    const paperOf = async (round: number) => {
      const [e] = await db.select().from(exams).where(and(eq(exams.testPrepId, id), eq(exams.testPrepRound, round)));
      return e!;
    };
    /** Asks for the next round and writes it. */
    const nextRound = async (round: number, kind: "practice" | "mock") => {
      expect(await startNextRound(actor, id)).toBe(true);
      expect(await startNextRound(actor, id)).toBe(false); // already asked for
      expect((await getStudentTracks(learner.id)).find((t) => t.id === trackId)!.testPrepWriting).toMatchObject({ round, kind });
      await writeTestPrepJob({ testPrepId: id, round, kind }, ctx);
      const e = await paperOf(round);
      expect(e).toMatchObject({ status: "ready", testPrepKind: kind });
      return e;
    };
    const stateOf = async () => (await getStudentTracks(learner.id)).find((t) => t.id === trackId)!.testPrepState;
    const nextOf = async () => (await getStudentTracks(learner.id)).find((t) => t.id === trackId)!.testPrepNext;

    // Round 1: the weak topic missed again, everything else right.
    await takeExam(learner.id, (await paperOf(1)).id, (t) => t !== WEAK);
    let view = (await getTestPrepView(actor, trackId))!;
    expect(view.prep!.step).toBe("practice");
    expect(view.prep!.topics).toEqual([{ name: WEAK, streak: 0, cleared: false, stuck: false }]);
    expect(await stateOf()).toMatchObject({ step: "practice", cleared: 0, weak: 1, ready: null });
    // Between rounds, Today offers the next one to ask for (owner, 2026-12-11).
    expect(await nextOf()).toEqual({ prepId: id, round: 2, kind: "practice", notCleared: 1, failed: false });
    expect((await testPrepReady([trackId])).size).toBe(0);
    // Pressing Test prep again, even on another day, opens the same one.
    expect(await startTestPrep(actor, trackId, new Date(Date.now() + 3 * 86_400_000))).toBe(id);

    // Round 2: only the topic not cleared, starting with a new wording of its miss. Missed again: now it's stuck.
    const round2 = await nextRound(2, "practice");
    let paper = (await getPaper(learner.id, round2.id))!;
    expect(paper.questions).toHaveLength(4);
    expect(new Set(await Promise.all(paper.questions.map((q) => topicOf(q.id))))).toEqual(new Set([WEAK]));
    expect(paper.questions.some((q) => q.prompt.startsWith("In other words:"))).toBe(true);
    expect(paper.questions.every((q) => q.howItWorks === null)).toBe(true);
    await takeExam(learner.id, round2.id, () => false);
    view = (await getTestPrepView(actor, trackId))!;
    expect(view.prep!.topics[0]).toMatchObject({ stuck: true, streak: 0 });

    // Round 3: a "How it works" note on the first question, a level easier. All right: the topic is cleared.
    const round3 = await nextRound(3, "practice");
    paper = (await getPaper(learner.id, round3.id))!;
    expect(paper.questions[0]!.howItWorks).toMatch(/works/);
    expect(paper.questions.filter((q) => q.howItWorks)).toHaveLength(1);
    await takeExam(learner.id, round3.id, () => true);
    view = (await getTestPrepView(actor, trackId))!;
    expect(view.prep!.topics[0]).toMatchObject({ cleared: true });
    expect(view.prep!.step).toBe("mock");
    expect(await stateOf()).toMatchObject({ step: "mock", cleared: 1, weak: 1 });
    expect(await nextOf()).toMatchObject({ round: 4, kind: "mock", failed: false });

    // The first mock test, on all topics; it has the sheet written again.
    const mock1 = await nextRound(4, "mock");
    expect((await db.select().from(testPreps).where(eq(testPreps.id, id)))[0]!.sheetState).toBe("writing");
    paper = (await getPaper(learner.id, mock1.id))!;
    expect(paper.questions).toHaveLength(10);
    expect(new Set(await Promise.all(paper.questions.map((q) => topicOf(q.id)))).size).toBeGreaterThan(1);
    // A miss in the mock test opens the topic again: practice first, not ready.
    await takeExam(learner.id, mock1.id, (t) => t !== WEAK);
    view = (await getTestPrepView(actor, trackId))!;
    expect(view.prep!.step).toBe("practice");
    const missedScore = (await paperOf(4)).score!;
    expect(view.prep!.ready).toEqual(missedScore >= 8 ? expect.objectContaining({ score: missedScore }) : null);

    const round5 = await nextRound(5, "practice");
    await takeExam(learner.id, round5.id, () => true);
    const mock2 = await nextRound(6, "mock");
    await takeExam(learner.id, mock2.id, () => true);

    // Full marks: done, ready with the mark, and a new test prep may start.
    view = (await getTestPrepView(actor, trackId))!;
    expect(view.prep!.step).toBe("full_marks");
    expect(view.prep!.ready).toMatchObject({ score: 10 });
    expect(view.canStartNew).toBe(true);
    expect(await stateOf()).toMatchObject({ step: "full_marks", ready: { score: 10 } });
    expect((await testPrepReady([trackId])).get(trackId)).toMatchObject({ score: 10 });
    expect((await getStudentTracks(learner.id)).find((t) => t.id === trackId)!.testPrepReady).toMatchObject({ score: 10 });
    expect((await getStudentTracks(learner.id)).find((t) => t.id === trackId)!.testPrepPaper).toBeNull();
    expect(await startNextRound(actor, id)).toBe(false);
    // It stays on Today until marked as completed (owner, 2026-12-11); then it leaves for Completed.
    expect(await stateOf()).toMatchObject({ closed: false });
    expect(await closeTestPrep(actor, id)).toBe(true);
    expect(await closeTestPrep(actor, id)).toBe(false);
    expect(await stateOf()).toMatchObject({ step: "full_marks", closed: true });
    expect(view.canStartNew).toBe(true);
    const fresh = await startTestPrep(actor, trackId);
    expect(fresh).not.toBe(id);
    // Marked as completed early, while round 1 is being written (owner, 2026-12-11): it leaves Today, asks for no
    // more rounds, and Test prep starts another.
    expect(await closeTestPrep(actor, fresh!)).toBe(true);
    expect(await stateOf()).toMatchObject({ prepId: fresh, closed: true });
    expect(await startNextRound(actor, fresh!)).toBe(false);
    expect(await getTestPrepView(actor, trackId)).toMatchObject({ canStartNew: true, canContinue: true });
    // Test prep opens it again rather than starting another; Continue where you left off picks it up.
    expect(await startTestPrep(actor, trackId)).toBe(fresh);
    expect(await reopenTestPrep(actor, fresh!)).toBe(true);
    expect(await reopenTestPrep(actor, fresh!)).toBe(false);
    expect(await stateOf()).toMatchObject({ prepId: fresh, closed: false });
    // A full-marks test prep can't be reopened; only the latest one can.
    expect(await reopenTestPrep(actor, id)).toBe(false);
    // Start a new test prep, after marking it completed again.
    expect(await closeTestPrep(actor, fresh!)).toBe(true);
    const third = await startTestPrep(actor, trackId, new Date(), { fresh: true });
    expect(third).not.toBe(fresh);
    expect(await reopenTestPrep(actor, fresh!)).toBe(false);
    expect(await stateOf()).toMatchObject({ prepId: third, closed: false });

    // The track's history names the rounds.
    const h = (await examHistory(parentActor(learner.parentId!), trackId))!;
    expect(h.exams.filter((e) => e.testPrepRound).map((e) => e.testPrepRound).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(h.exams.filter((e) => e.testPrepKind === "mock").map((e) => e.testPrepRound).sort()).toEqual([4, 6]);
  });

  it("writes the sheet from the misses, on the track's topics only", async () => {
    const { learner, trackId } = await finishedTrack("self");
    const id = (await startTestPrep(learnerActor(learner), trackId))!;
    await writeTestSheetJob({ testPrepId: id }, ctx);
    const [tp] = await db.select().from(testPreps).where(eq(testPreps.id, id));
    expect(tp!.sheetState).toBe("ready");
    const names = (await db.select({ name: topics.name }).from(topics).where(eq(topics.trackId, trackId))).map((t) => t.name);
    expect(tp!.sheet!.points.length).toBeGreaterThanOrEqual(3);
    expect(tp!.sheet!.points.every((p) => names.includes(p.topic))).toBe(true);
    expect(tp!.sheet!.points[0]!.topic).toBe(WEAK);
  });

  it("is refused to a parent, and on a track that runs again", async () => {
    const { parent, learner, trackId } = await finishedTrack();
    expect(await startTestPrep(parentActor(parent!.id), trackId)).toBeNull();
    const id = (await startTestPrep(learnerActor(learner), trackId))!;
    await writeTestPrepJob({ testPrepId: id, round: 1, kind: "practice" }, ctx);

    await db.update(tracks).set({ status: "active" }).where(eq(tracks.id, trackId));
    expect(await startTestPrep(learnerActor(learner), trackId)).toBeNull();
    const [open] = await db.select().from(exams).where(eq(exams.testPrepId, id));
    expect(await startExam(learner.id, open!.id)).toBe(false);
  });
});
