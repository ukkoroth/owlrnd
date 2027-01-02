import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { rules } from "@/config/rules";
import { missingAngles } from "@/domain/angles";
import { cleanup, makeParent, makeStudent, makeTrackWithExam } from "../../tests/db-helpers";
import * as fake from "./ai/fake";
import { db } from "./db";
import { examQuestions, exams, jobs, marks, pointsEvents, questions, topicResults, topics, tracks } from "./db/schema";
import { writeExamJob } from "./examWriter";
import { getPaper, saveAnswer, startExam, submitExam } from "./exams";
import { markExamJob } from "./marking";
import { topicStrengths } from "./progress";
import { getMarkedPaper, getResult } from "./results";

beforeAll(() => {
  process.env.OWLRND_FAKE_AI = "1";
  process.env.STORAGE_DIR = "./storage/test";
});
afterAll(async () => {
  await db.delete(jobs).where(eq(jobs.type, "write_exam"));
  await db.delete(jobs).where(eq(jobs.type, "mark_exam"));
  await cleanup();
});
const ctx = { attempt: 1, isLastAttempt: true };

/** Takes an exam: `right(topicName)` decides whether each answer is correct. */
async function takeExam(studentId: string, examId: string, right: (topic: string) => boolean | "blank" | "reworded") {
  await startExam(studentId, examId);
  const paper = (await getPaper(studentId, examId))!;
  for (const q of paper.questions) {
    const [full] = await db.select({ q: questions, t: topics }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId)).where(eq(questions.id, q.id));
    const how = right(full!.t.name);
    if (how === "blank") continue;
    if (q.type === "multiple_choice") await saveAnswer(studentId, examId, q.id, { chosenOption: how ? full!.q.correctOption : 3, text: null });
    else await saveAnswer(studentId, examId, q.id, { chosenOption: null, text: how === "reworded" ? `my idea is ${full!.t.name}` : how ? full!.q.expectedAnswer : "no idea" });
  }
  await submitExam(studentId, examId);
}

async function family() {
  const parent = await makeParent();
  const student = await makeStudent(parent.id, { name: "Scout", timeZone: "UTC" });
  const t = await makeTrackWithExam(parent.id, student.id);
  return { parent, student, ...t };
}

describe("marking (rules §6) and the next exam (rules §4)", () => {
  it("marks, scores, records topic strength and points, then writes an exam that leans on the weak topic", async () => {
    const { student, trackId, examId } = await family();
    // The end game below is the strong-topic rule; mastery tracks are tested on their own further down.
    await db.update(tracks).set({ goalCoverage: "all_strong" }).where(eq(tracks.id, trackId));
    await takeExam(student.id, examId, (topic) => topic !== "Resistors in parallel");
    expect((await db.select().from(exams).where(eq(exams.id, examId)))[0]!.status).toBe("marking");
    expect((await db.select().from(jobs).where(eq(jobs.type, "mark_exam"))).some((j) => (j.payload as { examId: string }).examId === examId)).toBe(true);

    await markExamJob({ examId });

    const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
    const ms = await db.select().from(marks).where(eq(marks.examId, examId));
    const parallel = (await db.select().from(topics).where(and(eq(topics.trackId, trackId), eq(topics.name, "Resistors in parallel"))))[0]!;
    const parallelQs = (await db.select().from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, examId))).filter(
      (r) => r.questions.topicId === parallel.id,
    ).length;
    expect(ms).toHaveLength(10);
    expect(exam).toMatchObject({ status: "marked", score: 10 - parallelQs });
    expect(ms.filter((m) => m.verdict === "missed")).toHaveLength(parallelQs);

    const strength = (await topicStrengths(student.id, [trackId])).get(trackId)!;
    expect(strength.find((t) => t.name === "Resistors in parallel")!.strength).toBe("needs_work");
    expect(strength.find((t) => t.name === "Ohm's law")!.strength).toBe("strong"); // 4 of 4

    const pts = await db.select().from(pointsEvents).where(eq(pointsEvents.examId, examId));
    expect(pts.map((p) => [p.kind, p.points])).toEqual([
      ["finish", 10],
      ["correct", 2 * (10 - parallelQs)],
    ]);

    // The next exam: queued by marking, written by the job, and mostly on the weak topic. With 2 of the 3 topics
    // strong it is a short end-game paper: 4 on the weak topic and 2 strong repeats (rules §4, owner 2026-12-02).
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    expect(track).toMatchObject({ nextExam: "writing", status: "active", goalProgress: 0 });
    await writeExamJob({ trackId }, ctx);
    const [exam2] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.number, 2)));
    expect(exam2!.status).toBe("ready");
    const qs2 = await db.select().from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, exam2!.id));
    expect(exam2!.endGame).toBe(true);
    expect(qs2).toHaveLength(rules.exam.endGame.minWeakQuestions + rules.exam.endGame.strongQuestions);
    expect(qs2.filter((r) => r.questions.topicId === parallel.id)).toHaveLength(rules.exam.endGame.minWeakQuestions);
    // No identical question from the last exam (rules §4).
    const prompts1 = new Set((await db.select().from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, examId))).map((r) => r.questions.prompt));
    expect(qs2.filter((r) => prompts1.has(r.questions.prompt))).toHaveLength(0);
  });

  it("is idempotent", async () => {
    const { student, examId } = await family();
    await takeExam(student.id, examId, () => true);
    await markExamJob({ examId });
    await markExamJob({ examId });
    expect(await db.select().from(marks).where(eq(marks.examId, examId))).toHaveLength(10);
    expect(await db.select().from(topicResults).where(eq(topicResults.examId, examId))).toHaveLength(10);
    const pts = await db.select().from(pointsEvents).where(eq(pointsEvents.examId, examId));
    expect(pts.map((p) => p.kind)).toEqual(["finish", "correct", "perfect"]);
  });

  it("sends only non-trivial short answers to the AI; blanks are wrong, exact matches right", async () => {
    const { student, examId } = await family();
    const spy = vi.spyOn(fake, "fakeMarkAnswers");
    await takeExam(student.id, examId, (topic) => (topic === "Ohm's law" ? "blank" : topic === "Resistors in series" ? "reworded" : true));
    await markExamJob({ examId });
    const sent = spy.mock.calls.flatMap((c) => c[0]);
    spy.mockRestore();
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.every((a) => a.given.startsWith("my idea is"))).toBe(true); // only the reworded ones
    const ms = await db.select().from(marks).innerJoin(questions, eq(questions.id, marks.questionId)).where(eq(marks.examId, examId));
    const blankShort = ms.filter((m) => m.questions.type === "short" && m.marks.markedBy === "rule" && m.marks.verdict === "missed");
    expect(blankShort.length).toBeGreaterThan(0);
  });

  it("humanities (owner, 2026-12-15): marks the idea and each part, keeps found parts, and notes the textbook's words", async () => {
    const { student, trackId, examId } = await family();
    await db.update(tracks).set({ name: "Geography: Disasters" }).where(eq(tracks.id, trackId));
    const shorts = (await db.select({ q: questions }).from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, examId)))
      .map((r) => r.q)
      .filter((q) => q.type === "short");
    expect(shorts.length).toBeGreaterThanOrEqual(3);
    const [threeParts, otherWords, older] = shorts;
    // A question written with 3 parts; one in the textbook's words given in other words; an older one without parts.
    await db
      .update(questions)
      .set({ expectedAnswer: "Food, freshwater and clothes", marks: 3, markingPoints: ["Food", "Freshwater", "Clothes"].map((text) => ({ text, topicId: threeParts!.topicId })) })
      .where(eq(questions.id, threeParts!.id));
    await db.update(questions).set({ expectedAnswer: "Uncovered food and water" }).where(eq(questions.id, otherWords!.id));
    await db.update(questions).set({ expectedAnswer: "Galena, Illinois" }).where(eq(questions.id, older!.id));

    await startExam(student.id, examId);
    const paper = (await getPaper(student.id, examId))!;
    expect(paper.questions.find((q) => q.id === threeParts!.id)!.marks).toBe(3);
    for (const q of paper.questions) {
      const [full] = await db.select().from(questions).where(eq(questions.id, q.id));
      const text =
        q.id === threeParts!.id ? "food, freshwater and chargers" : q.id === otherWords!.id ? "in other words contaminated food and water" : q.id === older!.id ? "Galena in Ohio" : full!.expectedAnswer;
      await saveAnswer(student.id, examId, q.id, q.type === "multiple_choice" ? { chosenOption: full!.correctOption, text: null } : { chosenOption: null, text });
    }
    await submitExam(student.id, examId);

    const real = fake.fakeMarkAnswers;
    const spy = vi.spyOn(fake, "fakeMarkAnswers").mockImplementation(async (answers) => {
      const out = await real(answers);
      // The marker splits the older question into the town and the state.
      return out.map((m) => (answers.find((a) => a.key === m.key)!.expected === "Galena, Illinois" ? { ...m, correct: false, partsMet: [true, false], partsFound: ["Galena", "Illinois"] } : m));
    });
    onTestFinished(() => spy.mockRestore());
    await markExamJob({ examId });
    const sent = spy.mock.calls.flatMap((c) => c[0]);
    expect(sent.every((a) => a.style === "humanities")).toBe(true);
    expect(sent.find((a) => a.expected.startsWith("Food"))!.parts).toEqual(["Food", "Freshwater", "Clothes"]);

    const markOf = async (id: string) => (await db.select().from(marks).where(and(eq(marks.examId, examId), eq(marks.questionId, id))))[0]!;
    expect(await markOf(threeParts!.id)).toMatchObject({ marksAwarded: 2, verdict: "missed", points: [true, true, false] });
    expect(await markOf(otherWords!.id)).toMatchObject({ marksAwarded: 1, verdict: "correct", textbookNote: "As per the textbook: Uncovered food and water. Write it this way in your exam." });
    expect(await markOf(older!.id)).toMatchObject({ marksAwarded: 1, verdict: "missed", points: [true, false] });
    const [olderNow] = await db.select().from(questions).where(eq(questions.id, older!.id));
    expect(olderNow).toMatchObject({ marks: 2, markingPoints: [{ text: "Galena" }, { text: "Illinois" }] });

    // A part-right answer is not yet right for the topic (as with checkpoints).
    const tr = await db.select().from(topicResults).where(and(eq(topicResults.examId, examId), eq(topicResults.questionId, threeParts!.id)));
    expect(tr.map((t) => t.correct)).toEqual([false]);
    // Score: 8 one-mark questions right (the reworded one included), 2 of 3 and 1 of 2: 11 of 13 marks.
    expect((await db.select().from(exams).where(eq(exams.id, examId)))[0]!.score).toBe(Math.round((11 / 13) * 10));

    const mp = (await getMarkedPaper(student.id, examId))!;
    const shown = mp.questions.find((q) => q.id === threeParts!.id)!;
    expect(shown.points).toEqual([
      { text: "Food", topic: "", met: true },
      { text: "Freshwater", topic: "", met: true },
      { text: "Clothes", topic: "", met: false },
    ]);
    expect(mp.questions.find((q) => q.id === otherWords!.id)!.textbookNote).toMatch(/^As per the textbook: Uncovered food and water/);
  });

  it("Hindi (owner, 2026-12-26): a wrong matra goes to the marker, parts earn a mark each, and a slip gets its correct form", async () => {
    const { student, trackId, examId } = await family();
    // Stored as "science", as every language track was before this change.
    await db.update(tracks).set({ name: "Hindi: Vyakaran", subjectStyle: "science" }).where(eq(tracks.id, trackId));
    const shorts = (await db.select({ q: questions }).from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, examId))).map((r) => r.q).filter((q) => q.type === "short");
    const [matra, two, slip] = shorts;
    await db.update(questions).set({ expectedAnswer: "खाई" }).where(eq(questions.id, matra!.id));
    await db.update(questions).set({ expectedAnswer: "जल, नीर", marks: 2, markingPoints: ["जल", "नीर"].map((text) => ({ text, topicId: two!.topicId })) }).where(eq(questions.id, two!.id));
    await db.update(questions).set({ expectedAnswer: "मेहनत" }).where(eq(questions.id, slip!.id));
    const typed = new Map([[matra!.id, "खाए"], [two!.id, "जल और आग"], [slip!.id, "मेहनत slip"]]);

    await startExam(student.id, examId);
    const paper = (await getPaper(student.id, examId))!;
    expect(paper.language).toEqual({ name: "Hindi", code: "hi" });
    for (const q of paper.questions) {
      const [full] = await db.select().from(questions).where(eq(questions.id, q.id));
      await saveAnswer(student.id, examId, q.id, q.type === "multiple_choice" ? { chosenOption: full!.correctOption, text: null } : { chosenOption: null, text: typed.get(q.id) ?? full!.expectedAnswer });
    }
    await submitExam(student.id, examId);
    const spy = vi.spyOn(fake, "fakeMarkAnswers");
    onTestFinished(() => spy.mockRestore());
    await markExamJob({ examId });
    const sent = spy.mock.calls.flatMap((c) => c[0]);
    expect(sent.map((a) => a.given).sort()).toEqual([...typed.values()].sort());
    expect(sent.every((a) => a.style === "language")).toBe(true);

    const markOf = async (id: string) => (await db.select().from(marks).where(and(eq(marks.examId, examId), eq(marks.questionId, id))))[0]!;
    expect(await markOf(matra!.id)).toMatchObject({ marksAwarded: 0, verdict: "missed", markedBy: "ai" });
    expect(await markOf(two!.id)).toMatchObject({ marksAwarded: 1, verdict: "missed", points: [true, false] });
    expect(await markOf(slip!.id)).toMatchObject({ marksAwarded: 1, verdict: "correct", textbookNote: "Correct form: मेहनत" });
  });

  it("stops the track when the goal is reached, and writes no next exam", async () => {
    const { student, trackId, examId } = await family();
    await db.update(tracks).set({ goalThreshold: 8, goalRunLength: 1, goalCoverage: "all_strong" }).where(eq(tracks.id, trackId));
    await takeExam(student.id, examId, () => true);
    const writeJobs = async () => (await db.select().from(jobs).where(eq(jobs.type, "write_exam"))).filter((j) => (j.payload as { trackId: string }).trackId === trackId).length;
    const before = await writeJobs();
    await markExamJob({ examId });
    expect(await writeJobs()).toBe(before); // no next exam requested
    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    expect(t).toMatchObject({ status: "goal_reached", goalProgress: 1, nextExam: "none" });
  });

  it("the result says so once the end-game starts: every topic strong and a good exam in the run (owner, 2027-01-02)", async () => {
    const { student, trackId, examId } = await family();
    await db.update(tracks).set({ goalThreshold: 8, goalRunLength: 3, goalCoverage: "all_strong" }).where(eq(tracks.id, trackId));
    await takeExam(student.id, examId, () => true);
    await markExamJob({ examId });
    expect((await getResult(student.id, examId))?.nextFocus).toMatch(/^You're in the end-game: every topic is strong, and you have 1 of 3 good exams in a row\. 2 more at 8 or more and you reach the goal\. Exam 2 /);
  });

  it("a low Level up exam leaves the run as it is, a low normal one resets it (owner, 2027-01-02)", async () => {
    for (const endGame of [true, false]) {
      const { student, trackId, examId } = await family();
      await db.update(tracks).set({ goalThreshold: 8, goalRunLength: 3 }).where(eq(tracks.id, trackId));
      await takeExam(student.id, examId, () => true);
      await markExamJob({ examId });
      await writeExamJob({ trackId }, ctx);
      const [exam2] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.number, 2)));
      await db.update(exams).set({ endGame }).where(eq(exams.id, exam2!.id));
      await takeExam(student.id, exam2!.id, () => false);
      await markExamJob({ examId: exam2!.id });
      expect((await db.select().from(tracks).where(eq(tracks.id, trackId)))[0]!.goalProgress).toBe(endGame ? 1 : 0);
    }
  });

  it("topic mastery (owner, 2026-12-11): a new track needs every topic mastered; exam 1 counts (owner, 2026-12-12), but one paper is not enough", async () => {
    const { student, trackId, examId } = await family();
    expect((await db.select().from(tracks).where(eq(tracks.id, trackId)))[0]!.goalCoverage).toBe("all_mastered");
    const first = await db.select({ angle: questions.angle, difficulty: questions.difficulty, type: questions.type }).from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, examId));
    // Every question has an angle; no picture on a track's first exam. Faster mastery: exam 1 asks the required angles
    // (recall on short answers, apply on multiple choice) at difficulty 3+, so right answers count.
    expect(first.every((q) => !!q.angle && q.angle !== "picture")).toBe(true);
    const required = rules.mastery.requiredAngles as readonly (string | null)[];
    expect(first.filter((q) => q.type === "short").every((q) => required.includes(q.angle))).toBe(true);
    expect(first.some((q) => q.type === "multiple_choice" && q.angle === "apply")).toBe(true);
    expect(first.filter((q) => required.includes(q.angle)).every((q) => q.difficulty >= rules.mastery.minDifficulty)).toBe(true);
    await db.update(tracks).set({ goalThreshold: 8, goalRunLength: 1 }).where(eq(tracks.id, trackId));
    await takeExam(student.id, examId, () => true);
    await markExamJob({ examId });
    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    // A perfect paper meets the score run of 1, but not every topic has all three angles yet: the track goes on.
    expect(t).toMatchObject({ status: "active", goalProgress: 1, nextExam: "writing" });
    const strengths = (await topicStrengths(student.id, [trackId])).get(trackId)!;
    expect(strengths.every((x) => x.strength === "strong" && x.done.has("recall"))).toBe(true);
    const unfinished = strengths.filter((x) => !x.mastered);
    expect(unfinished.length).toBeGreaterThan(0);
    expect((await getResult(student.id, examId))?.nextFocus).toMatch(/once every topic is mastered/);
    // The next paper asks what each unfinished topic lacks, at difficulty 3+.
    await writeExamJob({ trackId }, ctx);
    const [exam2] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.number, 2)));
    const second = await db.select({ angle: questions.angle, difficulty: questions.difficulty, topicId: questions.topicId }).from(examQuestions).innerJoin(questions, eq(questions.id, examQuestions.questionId)).where(eq(examQuestions.examId, exam2!.id));
    for (const u of unfinished) for (const a of missingAngles(u.done)) expect(second.some((q) => q.topicId === u.id && q.angle === a && q.difficulty >= 3)).toBe(true);
  });

  it("0.2: a full score run with an untested topic keeps the track going, and the result names the topic", async () => {
    const { student, trackId, examId } = await family();
    await db.update(tracks).set({ goalThreshold: 8, goalRunLength: 1, goalCoverage: "all_strong" }).where(eq(tracks.id, trackId));
    // A topic this exam doesn't ask about: still untested after a perfect paper.
    await db.insert(topics).values({ trackId, name: "Electric power", description: "", position: 99 });
    await takeExam(student.id, examId, () => true);
    await markExamJob({ examId });
    const [t] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    expect(t).toMatchObject({ status: "active", goalProgress: 1, nextExam: "writing" });
    const result = await getResult(student.id, examId);
    expect(result?.goalReached).toBe(false);
    expect(result?.nextFocus).toMatch(/^You've met the score part of the goal\. The track finishes once this topic is strong too: Electric power\./);
  });

  it("never opens a second exam in a track", async () => {
    const { trackId } = await family();
    await writeExamJob({ trackId }, ctx); // exam 1 is still ready
    expect(await db.select().from(exams).where(eq(exams.trackId, trackId))).toHaveLength(1);
  });

  it("reads one exam's answers in paper order, not row-id order, when working out topic strength", async () => {
    const { student, trackId, examId } = await family();
    await takeExam(student.id, examId, () => true);
    await markExamJob({ examId });
    // A topic with 3+ questions on the paper, its results in paper order.
    const rows = (
      await db
        .select({ id: topicResults.id, topicId: topicResults.topicId, position: examQuestions.position })
        .from(topicResults)
        .innerJoin(examQuestions, and(eq(examQuestions.examId, topicResults.examId), eq(examQuestions.questionId, topicResults.questionId)))
        .where(eq(topicResults.examId, examId))
    ).sort((a, b) => a.position - b.position);
    const topicId = rows.find((r) => rows.filter((x) => x.topicId === r.topicId).length >= 3)!.topicId;
    const mine = rows.filter((r) => r.topicId === topicId);
    // Paper order: missed first, then right. Row ids run the other way, so id order would put the miss last.
    for (const [i, r] of mine.entries()) {
      const id = `${String(9 - i).repeat(8)}-0000-4000-8000-000000000000`;
      await db.update(topicResults).set({ id, correct: i > 0 }).where(eq(topicResults.id, r.id));
    }
    const { topicStrength } = rules;
    const was = { window: topicStrength.window, minAnswered: topicStrength.minAnswered };
    Object.assign(topicStrength, { window: 2, minAnswered: 2 }); // the last 2 answers decide
    onTestFinished(() => void Object.assign(topicStrength, was));

    const strength = (await topicStrengths(student.id, [trackId])).get(trackId)!;
    expect(strength.find((t) => t.id === topicId)!.strength).toBe("strong"); // ✗✓✓ in paper order: last 2 right
  });
});

describe("points over several days (rules §8)", () => {
  it("adds the streak bonus on the next day's first exam and improvement within a track", async () => {
    // Two full papers: keep end-game papers out of this one (they have 6 questions).
    const endGame = rules.exam.endGame as { enabled: boolean };
    endGame.enabled = false;
    onTestFinished(() => void (endGame.enabled = true));
    const { student, trackId, examId } = await family();
    // Day 1: a wrong topic, so 10 − (parallel questions) correct.
    await takeExam(student.id, examId, (topic) => topic !== "Resistors in parallel");
    await db.update(exams).set({ submittedAt: new Date("2030-03-01T09:00:00Z") }).where(eq(exams.id, examId));
    await markExamJob({ examId });
    const day1 = await db.select().from(pointsEvents).where(eq(pointsEvents.examId, examId));
    const correct1 = (await db.select().from(marks).where(and(eq(marks.examId, examId), eq(marks.verdict, "correct")))).length;
    expect(day1.map((p) => p.kind).sort()).toEqual(["correct", "finish"]);

    // Day 2: everything right → finish, correct, improvement, perfect, streak (day 2 → 5).
    await writeExamJob({ trackId }, ctx);
    const [exam2] = await db.select().from(exams).where(and(eq(exams.trackId, trackId), eq(exams.number, 2)));
    await takeExam(student.id, exam2!.id, () => true);
    await db.update(exams).set({ submittedAt: new Date("2030-03-02T09:00:00Z") }).where(eq(exams.id, exam2!.id));
    await markExamJob({ examId: exam2!.id });
    const day2 = Object.fromEntries((await db.select().from(pointsEvents).where(eq(pointsEvents.examId, exam2!.id))).map((p) => [p.kind, p.points]));
    expect(day2).toMatchObject({ finish: 10, correct: 20, improvement: (10 - correct1) * 5, perfect: 10, streak: 5 });
  });
});
