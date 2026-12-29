import { describe, expect, it } from "vitest";
import { byLastActive, completedToday, suggestExams, type SuggestionCandidate } from "./suggestions";

const exam = { id: "e", number: 1, status: "ready" as const };
const t = (id: string, over: Partial<SuggestionCandidate> = {}): SuggestionCandidate => ({
  id,
  status: "active",
  testDate: null,
  lastPracticedAt: null,
  weakTopics: 0,
  exam,
  ...over,
});
const ids = (xs: SuggestionCandidate[]) => xs.map((x) => x.id);
const today = "2026-11-14";

describe("suggestExams (rules §7)", () => {
  it("puts the nearest upcoming test first, ignoring past tests", () => {
    const out = suggestExams([t("later", { testDate: "2026-11-30" }), t("past", { testDate: "2026-11-01" }), t("soon", { testDate: "2026-11-20" })], today);
    expect(ids(out)).toEqual(["soon", "later", "past"]);
  });

  it("then the track not practised for the longest (never practised first)", () => {
    const out = suggestExams(
      [t("yesterday", { lastPracticedAt: new Date("2026-11-13") }), t("never"), t("last week", { lastPracticedAt: new Date("2026-11-07") })],
      today,
    );
    // "yesterday" was practised last, so it is kept first; the others follow in order.
    expect(ids(out)).toEqual(["yesterday", "never", "last week"]);
  });

  it("then the most weak topics", () => {
    expect(ids(suggestExams([t("a", { weakTopics: 1 }), t("b", { weakTopics: 3 })], today))).toEqual(["b", "a"]);
  });

  it("shows at most 3, only active tracks with an exam to take", () => {
    const out = suggestExams(
      [t("1"), t("2"), t("paused", { status: "paused" }), t("noexam", { exam: null }), t("3"), t("4"), t("reached", { status: "goal_reached" })],
      today,
    );
    expect(ids(out)).toEqual(["1", "2", "3"]);
  });

  describe("what the learner is in the middle of stays (owner, 2026-12-29)", () => {
    const started = { id: "s", number: 2, status: "in_progress" as const };
    const at = (d: string) => ({ lastPracticedAt: new Date(d) });
    const older = [t("a", at("2026-11-01")), t("b", at("2026-11-02")), t("c", at("2026-11-03"))];

    it("keeps the track practised last, and fills the rest by the usual order", () => {
      expect(ids(suggestExams([...older, t("carbon", at("2026-11-14"))], today))).toEqual(["carbon", "a", "b"]);
    });

    it("keeps an exam in progress as well as the track practised last", () => {
      expect(ids(suggestExams([...older, t("carbon", at("2026-11-14")), t("maths", { ...at("2026-11-10"), exam: started })], today))).toEqual(["maths", "carbon", "a"]);
    });

    it("keeps them ahead of tracks with a test coming up", () => {
      const tests = older.map((x) => ({ ...x, testDate: "2026-11-20" }));
      expect(ids(suggestExams([...tests, t("carbon", at("2026-11-14"))], today))).toEqual(["carbon", "a", "b"]);
    });

    it("never hides an exam in progress, even past 3", () => {
      const four = ["1", "2", "3", "4"].map((id) => t(id, { exam: started }));
      expect(ids(suggestExams([...four, t("ready")], today))).toEqual(["1", "2", "3", "4"]);
    });

    it("keeps no other track while the next exam of the one practised last is being written", () => {
      expect(ids(suggestExams([...older, t("d", at("2026-11-04")), t("carbon", { ...at("2026-11-14"), exam: null })], today))).toEqual(["a", "b", "c"]);
    });
  });
});

describe("completedToday", () => {
  it("counts in the student's time zone", () => {
    const now = new Date("2026-11-14T20:00:00Z"); // 15 Nov 01:30 in Kolkata
    const done = [new Date("2026-11-14T10:00:00Z"), new Date("2026-11-14T19:00:00Z")];
    expect(completedToday(done, "UTC", now)).toBe(2);
    expect(completedToday(done, "Asia/Kolkata", now)).toBe(1); // 10:00Z was the 14th there
  });
});

describe("order of Today's cards (owner, 2026-12-10)", () => {
  it("puts the most recently active track first, never active last", () => {
    const c = (id: string, at: string | null) => ({ id, lastActiveAt: at ? new Date(at) : null });
    const cards = [c("Direct and inverse variation", "2026-12-10T07:01:00Z"), c("never", null), c("Chemical reactions", "2026-12-10T17:12:00Z"), c("Factorisation", "2026-12-08T10:00:00Z"), c("Hydrogen", "2026-12-10T17:07:00Z")];
    expect(byLastActive(cards).map((x) => x.id)).toEqual(["Chemical reactions", "Hydrogen", "Direct and inverse variation", "Factorisation", "never"]);
  });
});
