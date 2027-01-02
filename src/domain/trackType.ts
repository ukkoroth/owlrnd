import { rules } from "@/config/rules";
import { partSizes } from "./learnFirst";
import { addDays } from "./points";

/**
 * The three ways a track can run (owner, 2027-01-02; rules §9h). All end the same way: the track's goal score in a row,
 * with every topic mastered. Fast Track is exams only. Learner Track teaches the chapter a part at a time over days
 * (domain/learnFirst.ts) and its exams then go on as a Fast Track. Fast + Learner Track teaches it in one sitting and
 * runs straight into the same exams.
 */
export type TrackType = "fast" | "learner" | "fast_learner";
export const TRACK_TYPES: TrackType[] = ["fast", "learner", "fast_learner"];
export const isTrackType = (x: unknown): x is TrackType => TRACK_TYPES.includes(x as TrackType);

export const TRACK_TYPE: Record<TrackType, { icon: string; name: string; kind: string }> = {
  fast: { icon: "⚡", name: "Fast Track", kind: "Only exams" },
  learner: { icon: "📖", name: "Learner Track", kind: "Lessons & Exams" },
  fast_learner: { icon: "⚡📖", name: "Fast + Learner Track", kind: "Lessons & Exams" },
};

// ── How long it takes (estimates; rules.trackTypes) ─────────────────────────

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
/** "about" is left to the sentence: "5 days", "1 week", "2 weeks". */
export const daysWords = (days: number) => (days < 6 ? plural(Math.max(1, days), "day") : plural(Math.max(1, Math.round(days / 7)), "week"));
/** "45 min", "2 h", "3 h 30 min", to the nearest 5 minutes, or 15 from an hour up. */
export function minutesWords(minutes: number): string {
  const step = minutes < 60 ? 5 : 15;
  const m = Math.max(step, Math.round(minutes / step) * step);
  const [h, rest] = [Math.floor(m / 60), m % 60];
  return h ? `${h} h${rest ? ` ${rest} min` : ""}` : `${rest} min`;
}
/** Whole or half hours in words: "1 hour", "2½ hours". */
function hoursWords(hours: number): string {
  const h = Math.max(0.5, Math.round(hours * 2) / 2);
  return h === 0.5 ? "half an hour" : h === 1 ? "1 hour" : `${Math.floor(h)}${h % 1 ? "½" : ""} hours`;
}

export const partsOf = (topics: number) => partSizes(topics).length;

/** The days of a Learner Track: a part a day, two days of good exams, then the Fast Track exams. */
export function learnerDays(topics: number) {
  const { chapter: gentle } = rules.learnFirst.gentleExams;
  const basics = partsOf(topics) + rules.learnFirst.goal.exams;
  const weak = Math.max(1, Math.round(topics / 4));
  const last = basics + gentle + weak + rules.goal.defaultRunLength;
  return { basics, gentle: [basics + 1, basics + gentle], weak: [basics + gentle + 1, basics + gentle + weak], good: [last - rules.goal.defaultRunLength + 1, last], all: last };
}

/** Minutes of a whole Fast + Learner Track: its lessons, then its exams. */
export const quickMinutes = (topics: number) => ({ lessons: partsOf(topics) * rules.trackTypes.quickMinutesPerPart, exams: Math.max(topics, rules.goal.defaultRunLength) * rules.trackTypes.quickExamMinutesPerTopic });

/** What is left of a Fast + Learner Track: the parts still to teach, and the topics still to master. */
export function quickMinutesLeft(i: { partsLeft: number; topicsLeft: number; goodExamsLeft: number }): number {
  return i.partsLeft * rules.trackTypes.quickMinutesPerPart + Math.max(i.topicsLeft * rules.trackTypes.quickExamMinutesPerTopic, i.goodExamsLeft * 10);
}

/** How long each type takes for this many topics, for choosing one; null until the topics are known. On "create" it is shown inside brackets. */
export function timeOf(type: TrackType, topics: number, where: "create" | "list" = "create"): string | null {
  if (topics < 1) return null;
  if (type === "fast") {
    const [from, to] = rules.trackTypes.fastHoursPerTopic.map((h) => Math.max(1, Math.round(h * topics)));
    return `${from === to ? plural(from!, "hour") : `${from} to ${to} hours`} nonstop`;
  }
  if (type === "fast_learner") {
    const t = quickMinutes(topics);
    return `${hoursWords((t.lessons + t.exams) / 60)} nonstop`;
  }
  const d = learnerDays(topics);
  const [basics, all] = [daysWords(d.basics), daysWords(d.all)];
  // The longest days, those with a part (owner, 2027-01-02).
  const most = `up to ${rules.trackTypes.learnerMinutesPerPart} min/day`;
  if (where === "create") return `${basics} for the basics, ${all} to be ready, ${most}`;
  return `${basics.endsWith("days") || basics === all ? all : `${basics.split(" ")[0]} to ${all}`} (${most})`;
}

/** Who each type is for. `childName`: a parent is choosing for their child. */
export function typeIsFor(type: TrackType, childName?: string): string {
  if (type === "fast") return childName ? `${childName} has been taught this or knows the basics` : "You've been taught this or know the basics";
  return type === "learner" ? "Not taught yet, a little each day" : "Not taught yet, test today or tomorrow";
}

/** The type selected at first: lessons at speed when the test is today or tomorrow. `untaught`: they said it isn't taught yet. */
export function suggestedType(testDate: string | null, today: string, untaught = false): TrackType {
  if (testDate && testDate >= today && testDate <= addDays(today, 1)) return "fast_learner";
  return untaught ? "learner" : "fast";
}

/** "Your plan" shows once per track: until Start is pressed there, and never once something has been started. */
export const planComesFirst = (t: { planSeenAt: Date | null }, started: boolean) => !t.planSeenAt && !started;

// ── Where a track with lessons stands ───────────────────────────────────────

export type PartScore = { part: number; lessons: number; score: { right: number; of: number } | null };
export type TrackStep = { state: "done" | "now" | "later"; label: string; note: string };

type StepsInput = {
  type: TrackType;
  parts: PartScore[];
  /** Null once the lessons are over. */
  learn: { part: number; practising: boolean; state: "learning" | "basics_done"; goodExams: number; step: string; topics: { done: boolean }[] } | null;
  goalProgress: number;
  goalRunLength: number;
  reached: boolean;
  nextExam: { number: number; started: boolean } | null;
};

/** The track's steps, for its card: the parts, then the exams to the goal. */
export function trackSteps(i: StepsInput): TrackStep[] {
  const good = `${i.goalRunLength} good ${i.goalRunLength === 1 ? "exam" : "exams in a row"}`;
  const run = `${Math.min(i.goalProgress, i.goalRunLength)} of ${i.goalRunLength}`;
  const exam = i.nextExam ? `Exam ${i.nextExam.number}${i.nextExam.started ? " started" : ""}` : "Exam";
  const teaching = !!i.learn && i.learn.state === "learning" && !i.learn.practising;
  const parts = i.parts
    // Once the lessons are over, parts never taught (lessons stopped early) are not ahead any more.
    .filter((p) => teaching || p.score)
    .map((p): TrackStep => {
      const now = teaching && p.part === i.learn!.part && !p.score;
      const done = i.learn?.topics.filter((t) => t.done).length ?? 0;
      const note = p.score
        ? `${p.score.right} / ${p.score.of}`
        : now
          ? i.learn!.step === "writing" ? "Being written" : i.learn!.step === "exam" ? exam : done ? `Topic ${Math.min(done + 1, p.lessons)} of ${p.lessons}` : `${p.lessons} ${p.lessons === 1 ? "lesson" : "lessons"}`
          : "";
      return { state: p.score ? "done" : now ? "now" : "later", label: `Part ${p.part}`, note };
    });
  const last = (label: string, now: boolean): TrackStep => ({ state: i.reached ? "done" : now ? "now" : "later", label, note: i.reached ? "" : run });
  if (i.type === "learner") {
    const days = rules.learnFirst.goal.exams;
    return [
      ...parts,
      { state: i.learn?.state === "basics_done" ? "done" : i.learn && !teaching ? "now" : "later", label: `Basics: good exams on ${days} days`, note: `${Math.min(i.learn?.goodExams ?? 0, days)} of ${days}` },
      last(good, i.learn?.state === "basics_done"),
    ];
  }
  const onExams = !teaching && !i.reached;
  return [
    ...parts,
    { state: i.reached || (onExams && i.goalProgress > 0) ? "done" : onExams ? "now" : "later", label: "Weak-topic exams", note: onExams && !i.goalProgress && i.nextExam ? exam : "" },
    last(good, onExams && i.goalProgress > 0),
  ];
}
