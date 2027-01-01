import { rules } from "@/config/rules";
import { addDays } from "./points";
import { todayIn } from "./tracks";

/** Completed exams per day, in the student's time zone (rules §9). */
export function dailyCounts(submittedAt: Date[], timeZone: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const d of submittedAt) {
    const day = todayIn(timeZone, d);
    m.set(day, (m.get(day) ?? 0) + 1);
  }
  return m;
}

const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
const dayName = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));
// Three-letter months as in the mockup ("Sep", not en-GB's "Sept").
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1]!;

/** `flashcards`: flashcard sessions that day (0.3), a separate series that never counts as exams. */
export type Bar = { date: string; label: string; count: number; isToday: boolean; flashcards: number };

/** The 7-day bar chart: the last 7 days ending today (rules §9). */
export function last7Days(counts: Map<string, number>, today: string, flashcards: Map<string, number> = new Map()): Bar[] {
  return Array.from({ length: rules.activity.barDays }, (_, i) => {
    const date = addDays(today, i - (rules.activity.barDays - 1));
    return { date, label: date === today ? "Today" : dayName(date), count: counts.get(date) ?? 0, isToday: date === today, flashcards: flashcards.get(date) ?? 0 };
  });
}

export type Cell = { date: string; count: number; shade: 0 | 1 | 2 | 3 | 4; isToday: boolean; future: boolean };
export type Grid = { weeks: Cell[][]; months: { column: number; label: string }[]; total: number };

/**
 * The 26-week activity grid (rules §9): one square per day, weeks as columns (Sunday at the top), today outlined in
 * the last column; days after today are left empty. Shades for 0, 1, 2, 3 and 4 or more exams.
 */
export function activityGrid(counts: Map<string, number>, today: string): Grid {
  const weeksBack = rules.activity.gridWeeks;
  const firstSunday = addDays(today, -weekday(today) - (weeksBack - 1) * 7);
  const weeks: Cell[][] = [];
  const months: Grid["months"] = [];
  let total = 0;
  for (let w = 0; w < weeksBack; w++) {
    const col: Cell[] = [];
    for (let d = 0; d < 7; d++) {
      const date = addDays(firstSunday, w * 7 + d);
      const future = date > today;
      const count = future ? 0 : (counts.get(date) ?? 0);
      total += count;
      col.push({ date, count, shade: Math.min(count, rules.activity.maxShade) as Cell["shade"], isToday: date === today, future });
    }
    const label = monthName(col[0]!.date);
    // Label a column when its month differs from the previous column's (and not on the very first, partial week).
    if (w > 0 && label !== monthName(weeks[w - 1]![0]!.date)) months.push({ column: w, label });
    weeks.push(col);
  }
  return { weeks, months, total };
}

/** One marked exam on the learner's overall scores chart (3d). */
export type ScoredExam = { id: string; trackId: string; trackName: string; colorIndex: number; overallNumber: number | null; score: number; submittedAt: Date };
export type TrackScores = { trackId: string; trackName: string; colorIndex: number; count: number; average: number; latest: number };
export type ScoreSummary = { count: number; average: number; recentAverage: number | null; tracks: TrackScores[] };

const oneDecimal = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => oneDecimal(xs.reduce((s, x) => s + x, 0) / xs.length);

/**
 * The overall analysis on Recent exams (owner, 2026-11-18), from marked exams oldest first: how many, the average
 * score out of 10, the average of the last `recent` exams (only once there are more than that, or it says nothing
 * new), and per track the count, average and latest score, the most practised track first.
 */
export function scoreSummary(exams: ScoredExam[], recent = 5): ScoreSummary {
  if (!exams.length) return { count: 0, average: 0, recentAverage: null, tracks: [] };
  const byTrack = new Map<string, ScoredExam[]>();
  for (const e of exams) byTrack.set(e.trackId, [...(byTrack.get(e.trackId) ?? []), e]);
  const tracks = [...byTrack.values()]
    .map((rows) => ({
      trackId: rows[0]!.trackId,
      trackName: rows[0]!.trackName,
      colorIndex: rows[0]!.colorIndex,
      count: rows.length,
      average: mean(rows.map((r) => r.score)),
      latest: rows[rows.length - 1]!.score,
    }))
    .sort((a, b) => b.count - a.count || a.trackName.localeCompare(b.trackName));
  return {
    count: exams.length,
    average: mean(exams.map((e) => e.score)),
    recentAverage: exams.length > recent ? mean(exams.slice(-recent).map((e) => e.score)) : null,
    tracks,
  };
}

/**
 * An exam's start and submit times, with the times its answers were last saved; startedAt is null only for rows from
 * before start times were kept.
 */
export type ExamSpan = { id?: string; startedAt: Date | null; submittedAt: Date; answeredAt?: Date[] };

/**
 * Time spent writing one exam, in milliseconds: from starting it to submitting it, but each gap between two moves
 * (start, an answer saved, submit) counts up to rules.activity.writingGapMinutes, so a paper left open overnight
 * counts only the time it was worked on (owner, 2026-11-24).
 */
export function examWritingTime({ startedAt, submittedAt, answeredAt = [] }: ExamSpan): number {
  if (!startedAt) return 0;
  const cap = rules.activity.writingGapMinutes * 60_000;
  const start = startedAt.getTime();
  const end = submittedAt.getTime();
  const moves = [start, ...answeredAt.map((d) => d.getTime()).filter((t) => t > start && t < end).sort((a, b) => a - b), end];
  let ms = 0;
  for (let i = 1; i < moves.length; i++) ms += Math.min(cap, Math.max(0, moves[i]! - moves[i - 1]!));
  return ms;
}

/**
 * Time spent writing exams per day, in milliseconds, in the student's time zone (owner, 2026-11-22): each submitted
 * exam's writing time (examWritingTime), counted on the day it was submitted. Lessons are counted apart (dailyLearningTime).
 */
export function dailyWritingTime(spans: ExamSpan[], timeZone: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const span of spans) {
    if (!span.startedAt) continue;
    const day = todayIn(timeZone, span.submittedAt);
    m.set(day, (m.get(day) ?? 0) + examWritingTime(span));
  }
  return m;
}

/** Time spent on lessons per day, in milliseconds, in the student's time zone (owner, 2027-01-01): each visit on the day of its last move. */
export function dailyLearningTime(visits: { lastAt: Date; ms: number }[], timeZone: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const v of visits) {
    const day = todayIn(timeZone, v.lastAt);
    m.set(day, (m.get(day) ?? 0) + v.ms);
  }
  return m;
}

/** "under a minute", "34 min", "1 hr", "1 hr 5 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return "under a minute";
  const h = Math.floor(minutes / 60);
  const min = minutes % 60;
  if (!h) return `${min} min`;
  return min ? `${h} hr ${min} min` : `${h} hr`;
}
