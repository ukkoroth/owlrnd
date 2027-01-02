import { describe, expect, it } from "vitest";
import { endGamePlan, examButtonLabel, isEndGame, maxTopicsLeft } from "./endGame";
import { nextExamFocus, type MixTopic } from "./examMix";

const opts = { enabled: true, minTopicsLeft: 2, topicsLeftShare: 0.2, minStrongTopics: 2, questionsPerTopicLeft: 2, minWeakQuestions: 4, strongQuestions: 2, coverage: "all_strong" as const };
const many = (strong: number, left: number) => [...Array<MixTopic["strength"]>(strong).fill("strong"), ...Array<MixTopic["strength"]>(left).fill("needs_work")];
const topic = (key: string, strength: MixTopic["strength"]): MixTopic => ({ key, name: `Topic ${key}`, strength });
const track = (...strengths: MixTopic["strength"][]) => strengths.map((s, i) => topic(`T${i + 1}`, s));

describe("end-game papers (rules §4, owner 2026-12-02)", () => {
  it("starts when one or two topics aren't strong and at least two are", () => {
    expect(isEndGame(track("strong", "strong", "needs_work"), opts)).toBe(true);
    expect(isEndGame(track("strong", "strong", "needs_work", "not_tested"), opts)).toBe(true);
    expect(isEndGame(track("strong", "strong", "needs_work", "needs_work", "needs_work"), opts)).toBe(false);
    expect(isEndGame(track("strong", "needs_work"), opts)).toBe(false);
    expect(isEndGame(track("strong", "strong", "strong"), opts)).toBe(false);
  });

  it("allows more topics left on bigger tracks: 2 up to 12 topics, 3 on 13 or 14", () => {
    expect([5, 8, 10, 12, 13, 14, 18].map((n) => maxTopicsLeft(n, opts))).toEqual([2, 2, 2, 2, 3, 3, 4]);
    expect(isEndGame(track(...many(9, 3)), opts)).toBe(false); // 12 topics, 3 left
    expect(isEndGame(track(...many(11, 3)), opts)).toBe(true); // 14 topics, 3 left
    expect(isEndGame(track(...many(10, 4)), opts)).toBe(false); // 14 topics, 4 left
  });

  it("gives 2 questions per topic left, at least 4: 3 topics left make an 8-question paper", () => {
    const plan = endGamePlan(track(...many(11, 3)), 0, opts)!;
    expect(plan).toHaveLength(8);
    for (const key of ["T12", "T13", "T14"]) expect(plan.filter((s) => s.topicKey === key)).toHaveLength(2);
    expect(plan.filter((s) => s.focus === "strong")).toHaveLength(2);
  });

  it("is off when disabled or when the goal doesn't need strong topics", () => {
    const t = track("strong", "strong", "needs_work");
    expect(isEndGame(t, { ...opts, enabled: false })).toBe(false);
    expect(isEndGame(t, { ...opts, coverage: "off" })).toBe(false);
  });

  it("is 4 questions on the topics left and 2 strong repeats, at least half multiple choice, MCQ first", () => {
    const plan = endGamePlan(track("strong", "strong", "strong", "needs_work", "not_tested"), 0, opts)!;
    expect(plan).toHaveLength(6);
    expect(plan.filter((s) => s.topicKey === "T4")).toHaveLength(2);
    expect(plan.filter((s) => s.topicKey === "T5")).toHaveLength(2);
    expect(plan.filter((s) => s.focus === "strong")).toHaveLength(2);
    expect(plan.filter((s) => s.type === "multiple_choice").length).toBeGreaterThanOrEqual(3);
    const firstShort = plan.findIndex((s) => s.type !== "multiple_choice");
    expect(plan.slice(firstShort).every((s) => s.type !== "multiple_choice")).toBe(true);
    expect(plan.every((s) => !s.harder)).toBe(true);
  });

  it("takes the strong repeats in turn from exam to exam", () => {
    const t = track("strong", "strong", "strong", "needs_work");
    const strongKeys = (n: number) => endGamePlan(t, n, opts)!.filter((s) => s.focus === "strong").map((s) => s.topicKey).sort();
    expect(strongKeys(0)).toEqual(["T1", "T2"]);
    expect(strongKeys(1)).toEqual(["T2", "T3"]);
    expect(strongKeys(2)).toEqual(["T1", "T3"]);
  });

  it("gives no plan outside the end-game", () => {
    expect(endGamePlan(track("needs_work", "needs_work", "needs_work"), 0, opts)).toBeNull();
  });

  it("names the paper on the result screen", () => {
    const t = track("strong", "strong", "needs_work");
    expect(nextExamFocus(9, endGamePlan(t, 9, opts)!, t, true)).toBe("Exam 9 is a short Level up paper: 6 questions, 4 on topic T3 and 2 repeats from your strong topics.");
  });

  it("labels the button", () => {
    expect(examButtonLabel({ number: 7, started: false, endGame: false })).toBe("Start exam 7");
    expect(examButtonLabel({ number: 7, started: true, endGame: false })).toBe("Continue exam 7");
    expect(examButtonLabel({ number: 7, started: false, endGame: false, checkpoint: true })).toBe("Start checkpoint");
    expect(examButtonLabel({ number: 7, started: false, endGame: true })).toBe("Start Level up");
    expect(examButtonLabel({ number: 7, started: true, endGame: true })).toBe("Continue Level up");
    expect(examButtonLabel({ number: 7, started: false, endGame: false, last: true })).toBe("Start end-game");
  });
});
