import type { DailyEmailModel, DayExam, Stage } from "./dailyEmail";

// Sample data for the dev preview and tests (names from the mockups): a busy day for Scout, a light one for Jem.

const run = (from: number, scores: number[], stageAt: (n: number) => Stage, checkpoints: number[] = []): DayExam[] =>
  scores.map((score, i) => ({ label: String(from + i), score, checkpoint: checkpoints.includes(from + i), stage: stageAt(from + i) }));

export function sampleDailyEmail(appUrl = "http://localhost:3000"): DailyEmailModel {
  return {
    recipientName: "Atticus",
    day: "2026-12-16",
    timeZone: "Asia/Kolkata",
    because: "you manage Scout's and Jem's owlrnd accounts",
    stopUrl: `${appUrl}/email/stop?t=sample`,
    settingsUrl: `${appUrl}/parent/profile`,
    logoUrl: `${appUrl}/brand/owlrnd-logo-on-blue@2x.png`,
    firstEmail: false,
    sendHourLabel: "7 am",
    children: [
      {
        name: "Scout",
        points: 684,
        lastPractised: null,
        tracksUrl: `${appUrl}/students/sample/tracks`,
        upNext: ["Plants and photosynthesis exam 15 is ready"],
        tracks: [
          {
            name: "Fractions",
            stage: "goal_reached",
            next: { name: "Test prep or new topics", needs: "Scout can start test prep before a test, or you add topics to carry on." },
            exams: run(5, [5, 6, 6, 7, 6, 8, 7, 8, 9, 7, 7, 9, 8, 9], (n) => (n < 12 ? "building_up" : "end_game")),
            writingMs: 170 * 60_000,
            changes: ["Moved to the end-game at exam 12", "Reached the goal at exam 18"],
            nowStrong: ["Adding unlike denominators", "Mixed numbers", "Dividing fractions", "Word problems"],
            nowMastered: [],
            slipped: [],
            stillWeak: [],
            goal: null,
            flashcards: { sessions: 2, cards: 38, gotIt: 33 },
            missingPiece: [],
          },
          {
            name: "Plants and photosynthesis",
            stage: "building_up",
            next: { name: "End-game", needs: "when 1 more topic is strong (6 of 8)." },
            exams: run(3, [7, 5, 6, 7, 5, 7, 7, 8, 6, 8, 8, 7], () => "building_up", [4, 8, 12]),
            writingMs: 140 * 60_000,
            changes: [],
            nowStrong: ["Parts of a leaf", "Transpiration"],
            nowMastered: [],
            slipped: [],
            stillWeak: [{ name: "Role of chlorophyll", missedIn: 7, askedIn: 12 }],
            goal: { progress: 0, runLength: 3, threshold: 8, doneStart: 3, doneEnd: 5, total: 8, word: "strong" },
            flashcards: null,
            missingPiece: [],
          },
        ],
      },
      {
        name: "Jem",
        points: 0,
        lastPractised: "Monday 14 December",
        tracksUrl: `${appUrl}/students/sample2/tracks`,
        upNext: ["Algebra exam 3 is ready"],
        tracks: [],
      },
    ],
  };
}
