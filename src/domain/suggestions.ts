import { rules } from "@/config/rules";
import { todayIn } from "./tracks";

export type SuggestionCandidate = {
  id: string;
  status: "active" | "paused" | "goal_reached" | "archived" | "draft";
  testDate: string | null;
  lastPracticedAt: Date | null;
  weakTopics: number;
  /** The track's next exam, if one is ready or already started. */
  exam: { id: string; number: number; status: "ready" | "in_progress" } | null;
};

/**
 * Rules §7: up to 3 suggested exams, at most one per track, only from active tracks. Kept first (owner, 2026-12-29):
 * every exam in progress (even past 3), then the track practised last once its next exam is ready. The other places go
 * to the track with the nearest upcoming test; then the one not practised for the longest; then the most weak topics.
 */
export function suggestExams<T extends SuggestionCandidate>(tracks: T[], today: string): T[] {
  const upcoming = (t: T) => (t.testDate && t.testDate >= today ? t.testDate : null);
  const active = tracks.filter((t) => t.status === "active");
  const ranked = active
    .filter((t) => t.exam)
    .sort((a, b) => {
      const da = upcoming(a);
      const db = upcoming(b);
      if (da !== db) {
        if (da === null) return 1;
        if (db === null) return -1;
        return da < db ? -1 : 1;
      }
      const la = a.lastPracticedAt?.getTime() ?? -Infinity;
      const lb = b.lastPracticedAt?.getTime() ?? -Infinity;
      if (la !== lb) return la - lb;
      return b.weakTopics - a.weakTopics;
    });
  // Found among all active tracks: while its next exam is being written, Today already shows a card for it.
  const last = active.reduce<T | null>((l, t) => (t.lastPracticedAt && (!l || t.lastPracticedAt > l.lastPracticedAt!) ? t : l), null);
  const started = ranked.filter((t) => t.exam!.status === "in_progress");
  const kept = [...started, ...ranked.filter((t) => t === last && !started.includes(t))];
  const others = ranked.filter((t) => !kept.includes(t));
  return [...kept, ...others.slice(0, Math.max(0, rules.suggestions.max - kept.length))];
}

/**
 * The order of Today's cards (owner, 2026-12-10): the most recently active track first (an exam started or handed in,
 * test prep rounds included), so what the learner is in the middle of comes first. Which exams are suggested is
 * still `suggestExams`; this only orders the cards. Never active: last, in the order given.
 */
export function byLastActive<T extends { lastActiveAt: Date | null }>(cards: T[]): T[] {
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => (b.c.lastActiveAt?.getTime() ?? -Infinity) - (a.c.lastActiveAt?.getTime() ?? -Infinity) || a.i - b.i)
    .map((x) => x.c);
}

/** "N completed today" (rules §7), counted in the student's time zone. */
export function completedToday(submittedAt: Date[], timeZone: string, now = new Date()): number {
  const today = todayIn(timeZone, now);
  return submittedAt.filter((d) => todayIn(timeZone, d) === today).length;
}
