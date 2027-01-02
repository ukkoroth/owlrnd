import { examLabel, type PrepKind } from "./testPrep";
import { goalLabel } from "./tracks";
import type { CoverageMode } from "./goals";
import { TRACK_TYPE, type TrackType } from "./trackType";

/**
 * The Activity page (owner, 2027-01-02; rules §10a): a line for everything that happened on an account's tracks, newest
 * first. What is stored is kept as it was at the time; the words are put together here, for whoever is reading.
 */
export const ACTIVITY_GROUPS = ["goals", "exams", "tracks", "account"] as const;
export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number];
export const GROUP_NAME: Record<ActivityGroup, string> = { goals: "Goals", exams: "Exams and marks", tracks: "Track changes", account: "Account" };

const KINDS = {
  goal_reached: "goals",
  spot_found: "goals",
  spot_cleared: "goals",
  exam_marked: "exams",
  mark_checked: "exams",
  exam_failed: "exams",
  track_created: "tracks",
  topics_added: "tracks",
  type_changed: "tracks",
  track_paused: "tracks",
  track_resumed: "tracks",
  track_archived: "tracks",
  track_restored: "tracks",
  track_restarted: "tracks",
  track_deleted: "tracks",
  student_added: "account",
  student_edited: "account",
  student_removed: "account",
  email_changed: "account",
  password_changed: "account",
} as const satisfies Record<string, ActivityGroup>;
export type ActivityKind = keyof typeof KINDS;
export const groupOf = (kind: ActivityKind): ActivityGroup => KINDS[kind];
export const kindsOf = (group: ActivityGroup) => (Object.keys(KINDS) as ActivityKind[]).filter((k) => KINDS[k] === group);

export type ActivityData = {
  /** The track's name and colour then: a deleted track's lines keep them. */
  track?: string;
  color?: number;
  /** An exam's number, or a test prep paper's round. */
  exam?: number;
  round?: number | null;
  prepKind?: PrepKind | null;
  score?: number;
  /** A mark checked again: which question, and the exam's score before. */
  question?: number;
  before?: number;
  /** The mark went up. */
  raised?: boolean;
  goal?: { threshold: number; runLength: number; coverage: CoverageMode };
  /** The last scores of the run that reached the goal, oldest first. */
  scores?: number[];
  topic?: string;
  mistake?: string;
  idea?: string;
  topics?: string[];
  restart?: boolean;
  /** A track restarted from exam 1: how many exams it had, kept under Archived tracks. */
  kept?: number;
  /** Lessons that couldn't be written, rather than an exam. */
  lessons?: boolean;
  from?: TrackType;
  to?: TrackType;
  sample?: boolean;
  student?: string;
  className?: string;
  changes?: { what: string; from?: string; to?: string }[];
};

/** What is counted in the menu: goals reached, weak spots, marks that changed and exams that couldn't be written. */
export const COUNTED_KINDS: ActivityKind[] = ["goal_reached", "spot_found", "spot_cleared", "exam_failed"];
export const matters = (kind: ActivityKind, data: ActivityData) => COUNTED_KINDS.includes(kind) || (kind === "mark_checked" && !!data.raised);

export type ActivityEvent = { kind: ActivityKind; doneBy: "parent" | "learner" | null; data: ActivityData };
/** Who reads it: a parent sees whose line it is, a learner only sees their own. */
export type ActivityViewer = { kind: "parent"; studentName: string | null } | { kind: "learner" };

const list = (xs: (string | number)[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const lower = (s: string) => s.replace(/^./, (c) => c.toLowerCase());
const plainGoal = (g: NonNullable<ActivityData["goal"]>) => goalLabel(g, g.coverage);

/** A line in words: its title, what follows it, and the details shown when it is pressed. */
export function describe({ kind, doneBy, data: d }: ActivityEvent, viewer: ActivityViewer, now: { stopped: boolean; minutes: number | null } = { stopped: false, minutes: null }): { title: string; line: string; details: [string, string][] } {
  const exam = d.exam !== undefined ? examLabel({ number: d.exam, testPrepRound: d.round ?? null, testPrepKind: d.prepKind }) : "";
  const you = viewer.kind === "parent" ? "parent" : "learner";
  const by = doneBy && (doneBy === you ? "by you" : viewer.kind === "parent" ? `by ${viewer.studentName ?? "the student"}` : "by your parent");
  const who = viewer.kind === "parent" ? (viewer.studentName ?? d.student) : undefined;
  let title: string;
  const more: (string | undefined)[] = [];
  const details: [string, string][] = [];
  const add = (label: string, text: string | undefined | null) => text && details.push([label, text]);
  switch (kind) {
    case "goal_reached":
      title = "Goal reached";
      add("What happened", d.goal && plainGoal(d.goal));
      add(d.scores?.length === 1 ? "Last exam" : "Last exams", d.scores?.length ? `${list(d.scores)} out of 10` : null);
      if (now.stopped) add("Now", d.sample ? "The track has stopped." : "The track has stopped. Add topics to set a new goal.");
      break;
    case "spot_found":
      title = "Weak spot found";
      more.push(d.topic);
      add("The mistake", d.mistake);
      add("The right idea", d.idea);
      add("Found after", exam);
      break;
    case "spot_cleared":
      title = "Weak spot cleared";
      more.push(d.topic);
      add("The mistake was", d.mistake);
      add("Cleared after", exam);
      break;
    case "exam_marked":
      title = `${exam} marked: ${d.score} / 10`;
      if (now.minutes) more.push(`took ${now.minutes} ${now.minutes === 1 ? "minute" : "minutes"}`);
      add("Score", `${d.score} / 10`);
      if (now.minutes) add("Time", `${now.minutes} ${now.minutes === 1 ? "minute" : "minutes"}`);
      break;
    case "mark_checked":
      title = d.raised ? "Mark changed after a second check" : "Mark checked again, no change";
      more.push(`${lower(exam)}${d.question ? `, question ${d.question}` : ""}`);
      if (d.raised) more.push(d.before === d.score ? `still ${d.score} / 10` : `${d.before} is now ${d.score} / 10`);
      add("Exam", `${exam}${d.question ? `, question ${d.question}` : ""}`);
      if (d.raised) add("Score before", `${d.before} / 10`);
      add(d.raised ? "Score now" : "Score", `${d.score} / 10`);
      break;
    case "exam_failed":
      title = d.lessons ? "Lessons couldn't be written" : `${exam || "An exam"} couldn't be written`;
      add("What to do", "Open the track and press Try again.");
      break;
    case "track_created":
      title = d.sample ? "Sample track added" : "Track created";
      add("Track type", d.to && TRACK_TYPE[d.to].name);
      break;
    case "topics_added":
      title = d.restart ? "Topics added, track started again" : d.topics?.length ? "Topics added" : "Material added";
      add("New topics", d.topics?.length ? d.topics.join(", ") : null);
      add("Goal now", d.goal && plainGoal(d.goal));
      break;
    case "type_changed":
      title = `Changed to ${TRACK_TYPE[d.to!].name}`;
      add("Before", d.from && TRACK_TYPE[d.from].name);
      add("Now", TRACK_TYPE[d.to!].name);
      if (!doneBy) add("Why", "The lessons were finished.");
      break;
    case "track_paused":
      title = "Track paused";
      break;
    case "track_resumed":
      title = "Track resumed";
      break;
    case "track_archived":
      title = "Track archived";
      break;
    case "track_restored":
      title = "Track restored";
      break;
    case "track_restarted":
      title = `Track restarted as ${TRACK_TYPE[d.to!].name}`;
      add("What happened", "It starts again from exam 1. The topics, material, goal and points stay.");
      if (d.kept) add("Exams before", `${d.kept}, kept under Archived tracks`);
      break;
    case "track_deleted":
      title = "Track deleted";
      add("What went", "Its topics, exams, answers and flashcards. Points already earned stay.");
      break;
    case "student_added":
      title = "Student added";
      more.push(d.className);
      break;
    case "student_edited":
      title = "Student's details changed";
      more.push(d.changes?.map((c) => lower(c.what)).join(", "));
      for (const c of d.changes ?? []) add(c.what, c.to !== undefined ? (c.from ? `${c.from} is now ${c.to}` : c.to) : "Changed");
      break;
    case "student_removed":
      title = "Student removed";
      break;
    case "email_changed":
      title = "Email changed";
      add("What happened", "Sign-in codes go to the new email.");
      break;
    case "password_changed":
      title = who ? "Student's password changed" : "Password changed";
      break;
  }
  return { title, line: [who, d.track, ...more, by || undefined].filter(Boolean).join(" · "), details };
}
