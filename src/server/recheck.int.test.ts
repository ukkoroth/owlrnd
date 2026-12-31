import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cleanup, learnerActor, makeParent, makeSelfLearner, makeStudent, makeTrackWithExam, parentActor } from "../../tests/db-helpers";
import { db } from "./db";
import { exams, flashcards, jobs, markRechecks, marks, questions, topicResults, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { getPaper, saveAnswer, startExam, submitExam } from "./exams";
import { markExamJob } from "./marking";
import { askRecheck, recheckMarkJob } from "./recheck";
import { getMarkedPaper, pointsTotal } from "./results";
import { examHistory } from "./trackUpdates";

// "Check this mark again" (owner, 2026-12-31; rules §6a). Runs against the docker Postgres with the fake AI.

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
});
afterAll(async () => {
  await db.delete(jobs).where(inArray(jobs.type, ["write_exam", "mark_exam", "missing_pieces", "write_flashcards", "write_pool", "draw_visuals", "write_facts", "recheck_mark"]));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };

/** A marked exam 1: the listed question numbers (from 0) wrong, `blank` left out. */
async function markedExam(wrong: number[], blank: number[] = []) {
  const parent = await makeParent();
  const child = await makeStudent(parent.id);
  const { trackId, examId } = await makeTrackWithExam(parent.id, child.id);
  const kid = { id: child.id, type: "parent_managed" as const, parentId: parent.id };
  await startExam(child.id, examId);
  const paper = (await getPaper(child.id, examId))!;
  for (const [i, q] of paper.questions.entries()) {
    if (blank.includes(i)) continue;
    const [full] = await db.select().from(questions).where(eq(questions.id, q.id));
    const ok = !wrong.includes(i);
    if (q.type === "multiple_choice") await saveAnswer(child.id, examId, q.id, { chosenOption: ok ? full!.correctOption : (full!.correctOption! + 1) % 4, text: null });
    else await saveAnswer(child.id, examId, q.id, { chosenOption: null, text: ok ? full!.expectedAnswer : "no" });
  }
  await submitExam(child.id, examId);
  await markExamJob({ examId });
  return { parent, kid, trackId, examId, paper };
}
const examRow = async (id: string) => (await db.select().from(exams).where(eq(exams.id, id)))[0]!;
const trackRow = async (id: string) => (await db.select().from(tracks).where(eq(tracks.id, id)))[0]!;

describe("Check this mark again", () => {
  it("raises a faulty question's mark, with the score, topic result, points and history, once only", async () => {
    const { parent, kid, trackId, examId, paper } = await markedExam([0, 1]);
    const q = paper.questions[0]!.id;
    const [full] = await db.select().from(questions).where(eq(questions.id, q));
    await db.insert(flashcards).values({ trackId, topicId: full!.topicId, front: "f", answer: "a", explanation: "e", source: "missed_question", sourceQuestionId: q });
    expect((await examRow(examId)).score).toBe(8);
    const points = await pointsTotal(kid.id);

    expect(await askRecheck(learnerActor(kid), examId, q, "The question is at fault")).toEqual({ ok: true });
    expect((await getMarkedPaper(kid.id, examId))!.questions[0]!.recheck).toMatchObject({ status: "checking", by: "learner" });
    // Two taps ask once.
    expect((await askRecheck(learnerActor(kid), examId, q, "again")).ok).toBe(false);
    await recheckMarkJob({ examId, questionId: q }, ctx);

    const after = (await getMarkedPaper(kid.id, examId))!;
    expect(after.score).toBe(9);
    expect(after.questions[0]).toMatchObject({ correct: true, awarded: 1, recheck: { status: "raised", before: { awarded: 0, marks: 1 }, after: { awarded: 1, marks: 1 } } });
    expect(await db.select().from(topicResults).where(and(eq(topicResults.examId, examId), eq(topicResults.questionId, q)))).toMatchObject([{ correct: true }]);
    expect(await pointsTotal(kid.id)).toBeGreaterThanOrEqual(points + 2);
    expect(await db.select().from(flashcards).where(eq(flashcards.sourceQuestionId, q))).toHaveLength(0);
    expect((await examHistory(parentActor(parent.id), trackId))!.exams[0]).toMatchObject({ score: 9, checked: 1, raised: 1 });
    // The job running twice, or asking once more, changes nothing.
    const total = await pointsTotal(kid.id);
    await recheckMarkJob({ examId, questionId: q }, ctx);
    expect(await pointsTotal(kid.id)).toBe(total);
    expect((await askRecheck(learnerActor(kid), examId, q, "")).ok).toBe(false);
  });

  it("gives a mark per part when some of several things were right, and keeps a mark that was fair", async () => {
    const { parent, kid, examId, paper } = await markedExam([0, 9]);
    const shortQ = paper.questions[9]!;
    expect(shortQ.type).toBe("short");
    expect(await askRecheck(parentActor(parent.id), examId, shortQ.id, "two of the parts are right")).toEqual({ ok: true });
    await recheckMarkJob({ examId, questionId: shortQ.id }, ctx);
    const paperNow = (await getMarkedPaper(kid.id, examId))!;
    expect(paperNow.questions[9]).toMatchObject({ correct: false, awarded: 2, marks: 3, points: [{ met: true }, { met: true }, { met: false }], recheck: { by: "parent", status: "raised" } });
    expect(paperNow.score).toBe(8); // 10 of 12

    expect(await askRecheck(learnerActor(kid), examId, paper.questions[0]!.id, "I am sure")).toEqual({ ok: true });
    await recheckMarkJob({ examId, questionId: paper.questions[0]!.id }, ctx);
    const kept = (await getMarkedPaper(kid.id, examId))!;
    expect(kept.questions[0]).toMatchObject({ correct: false, awarded: 0, recheck: { status: "kept" } });
    expect(kept.score).toBe(8);
  });

  it("refuses blanks, right answers and other people; a failed check can be asked again", async () => {
    const { kid, examId, paper } = await markedExam([0], [9]);
    const other = await makeSelfLearner();
    const stranger = await makeParent();
    const q = paper.questions[0]!.id;
    expect((await askRecheck(learnerActor(other), examId, q, "")).ok).toBe(false);
    expect((await askRecheck(parentActor(stranger.id), examId, q, "")).ok).toBe(false);
    expect((await askRecheck(learnerActor(kid), examId, paper.questions[1]!.id, "")).ok).toBe(false);
    expect((await askRecheck(learnerActor(kid), examId, paper.questions[9]!.id, "")).ok).toBe(false);
    expect((await askRecheck(learnerActor(kid), "nonsense", q, "")).ok).toBe(false);

    expect((await askRecheck(learnerActor(kid), examId, q, "crash")).ok).toBe(true);
    await expect(recheckMarkJob({ examId, questionId: q }, { attempt: 1, isLastAttempt: false })).rejects.toThrow();
    expect((await db.select().from(markRechecks).where(eq(markRechecks.examId, examId)))[0]!.status).toBe("checking");
    await expect(recheckMarkJob({ examId, questionId: q }, ctx)).rejects.toThrow();
    expect((await getMarkedPaper(kid.id, examId))!.questions[0]!.recheck!.status).toBe("failed");
    expect(await askRecheck(learnerActor(kid), examId, q, "fault")).toEqual({ ok: true });
    await recheckMarkJob({ examId, questionId: q }, ctx);
    expect((await db.select().from(marks).where(and(eq(marks.examId, examId), eq(marks.questionId, q))))[0]!.verdict).toBe("correct");
  });

  it("can meet the goal, unless an exam is being taken", async () => {
    for (const open of [false, true]) {
      const { kid, trackId, examId, paper } = await markedExam([0, 1]);
      await db.update(tracks).set({ goalThreshold: 9, goalRunLength: 1, goalCoverage: "off", goalProgress: 0 }).where(eq(tracks.id, trackId));
      await writeExamJob({ trackId }, ctx);
      if (open) await db.update(exams).set({ status: "in_progress" }).where(and(eq(exams.trackId, trackId), eq(exams.status, "ready")));
      await askRecheck(learnerActor(kid), examId, paper.questions[0]!.id, "fault");
      await recheckMarkJob({ examId, questionId: paper.questions[0]!.id }, ctx);
      expect(await trackRow(trackId)).toMatchObject({ goalProgress: 1, status: open ? "active" : "goal_reached" });
      const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(exams).where(eq(exams.trackId, trackId));
      expect(n).toBe(open ? 2 : 1);
    }
  });
});
