import { describe, expect, it } from "vitest";
import { pieceCleared, topicsToCheck, type MissingPieceOptions, type TopicAnswers } from "./missingPiece";

const opts: MissingPieceOptions = { enabled: true, warmupExams: 5, window: 8, minMisses: 2, minMissExams: 2, cooldownExams: 3 };

/** "12x 15x 16+" → answers in exams 12 (miss), 15 (miss), 16 (right). */
function topic(topicId: string, seq: string, extra: Partial<TopicAnswers> = {}): TopicAnswers {
  const answers = seq.split(/\s+/).filter(Boolean).flatMap((tok) => {
    const n = Number(tok.match(/^\d+/)![0]);
    return [...tok.replace(/^\d+/, "")].map((c) => ({ examNumber: n, correct: c === "+" }));
  });
  return { topicId, strength: "needs_work", revisionOnly: false, answers, ...extra };
}
const check = (examNumber: number, topics: TopicAnswers[], more: { hasActive?: boolean; lastChecked?: Map<string, number> } = {}) =>
  topicsToCheck({ examNumber, topics, hasActive: more.hasActive ?? false, lastChecked: more.lastChecked ?? new Map() }, opts);

describe("which topics to check for a missing piece", () => {
  it("checks a topic missed in two different exams, right after the second miss", () => {
    expect(check(23, [topic("terms", "15x 18+ 20+ 23x")])).toEqual(["terms"]);
  });

  it("waits for the warm-up: nothing before the track's 5th exam", () => {
    expect(check(4, [topic("t", "2x 3x 4x")])).toEqual([]);
    expect(check(5, [topic("t", "2x 3x 5x")])).toEqual(["t"]);
  });

  it("needs misses in at least two exams: two misses on one paper aren't a pattern yet", () => {
    expect(check(9, [topic("t", "6+ 7+ 9xx")])).toEqual([]);
  });

  it("only checks right after a fresh miss on the topic", () => {
    expect(check(24, [topic("t", "15x 23x 24+")])).toEqual([]);
  });

  it("looks only at the last 8 answers", () => {
    // The two misses fell out of the window: 8 right answers since.
    expect(check(30, [topic("t", "10x 11x 12+ 13+ 14+ 15+ 16+ 17+ 18+ 30x")])).toEqual([]);
    expect(check(30, [topic("t", "11x 12+ 13+ 14+ 15+ 16+ 17+ 30x")])).toEqual(["t"]);
  });

  it("skips strong topics and revision topics", () => {
    expect(check(23, [topic("s", "15x 23x", { strength: "strong" }), topic("r", "15x 23x", { revisionOnly: true })])).toEqual([]);
  });

  it("opens no second missing piece while one is open on the track", () => {
    expect(check(23, [topic("t", "15x 23x")], { hasActive: true })).toEqual([]);
  });

  it("waits 3 exams before checking a topic again", () => {
    const t = topic("t", "15x 20x 21x 22x 23x");
    expect(check(22, [t], { lastChecked: new Map([["t", 20]]) })).toEqual([]);
    expect(check(23, [t], { lastChecked: new Map([["t", 20]]) })).toEqual(["t"]);
  });

  it("puts the topic with most misses first", () => {
    expect(check(23, [topic("a", "15x 23x"), topic("b", "12x 15x 19x 23x")])).toEqual(["b", "a"]);
  });

  it("does nothing when switched off", () => {
    expect(topicsToCheck({ examNumber: 23, topics: [topic("t", "15x 23x")], hasActive: false, lastChecked: new Map() }, { ...opts, enabled: false })).toEqual([]);
  });

  it("clears once the topic is strong", () => {
    expect(pieceCleared("strong")).toBe(true);
    expect(pieceCleared("needs_work")).toBe(false);
  });
});
