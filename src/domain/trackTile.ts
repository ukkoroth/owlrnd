import { rules } from "@/config/rules";
import { examButtonLabel, examKind, type ExamKind } from "./endGame";
import { coverageOf, coverageMet, inEndGame, topicCoverage, type CoverageMode, type CoverageTopic } from "./goals";
import { examHoldNote, type ExamHold } from "./examHold";
import type { TestPrepState } from "./testPrep";
import { todayIn, trackDays, trackDaysLabel } from "./tracks";
import { minutesWords, type TrackType } from "./trackType";

/**
 * A track's card (owner, 2027-01-02; rules §9j): what each of its rows says at every stage. Every card has the same rows
 * at the same height, so there is one short line for what comes next and one button; the rest is on the track's page.
 */
export type TileTrack = {
  status: "active" | "paused" | "goal_reached" | "archived";
  sample: boolean;
  failed: boolean;
  preparing: boolean;
  hold: ExamHold | null;
  examsTaken: number;
  testDate: string | null;
  goalProgress: number;
  goalThreshold: number;
  goalCoverage?: CoverageMode | null;
  goalRunLength: number;
  goalReachedAt: Date | null;
  firstExamAt: Date | null;
  topics: CoverageTopic[];
  exam: { number: number; status: string; questionCount: number; written: number; endGame: boolean; checkpoint: boolean } | null;
  piece: { note: string } | null;
  learn: { weak: boolean; part: number; step: string; practising: boolean; started: boolean; topics: { done: boolean }[] } | null;
  extras: { type: TrackType; expected: unknown; minutesLeft: number; examToday: boolean; doneToday: boolean };
  testPrepReady: { score: number } | null;
  testPrepPaper: { round: number; kind: "practice" | "mock"; status: string; questionCount: number } | null;
  testPrepWriting: { round: number; kind: "practice" | "mock"; hold: ExamHold | null } | null;
  testPrepNext: { round: number; kind: "practice" | "mock"; notCleared: number; failed: boolean } | null;
  testPrepState: TestPrepState | null;
};

/** Where the card is: a student's Exams page, their Tracks page, or a parent's. */
export type TilePlace = "exams" | "tracks" | "parent";

/** What the button does; the component knows how. `null`: no button (a parent's card, or nothing to press yet). */
export type TileAction =
  /** `kind`: the type of exam, for the button's icon. */
  | { do: "exam"; kind: ExamKind; label: string; quiet?: boolean }
  | { do: "piece" | "lessons" | "fast" | "prep_page" | "retry_exam"; label: string; quiet?: boolean }
  | { do: "prep_paper" | "prep_next" | "prep_retry"; kind: "round" | "mock"; label: string; name: string; quiet?: boolean }
  | { do: "prep_done"; label: string; name: string; quiet?: boolean };

export type Tile = {
  /** The tag row's left side on Tracks; on Exams it is the track's type. */
  status: string;
  /** The stage, in one short tag. */
  tag: { text: string; tone: "plain" | "good" | "note" } | null;
  next: string;
  /** The Next box shows a note instead (the slip behind a missing piece, or why an exam waits). */
  note: string | null;
  action: TileAction | null;
  /** In test prep the strip shows the weak topics cleared. */
  cleared: { cleared: number; weak: number } | null;
  /** In the end-game the strip shows the good exams so far instead of the topics, which are all done. */
  run: { good: number; needed: number } | null;
  /** The mock test's mark on the Ready stamp, with the certificate stripes. */
  stamp: number | null;
  /** Something is being written or marked: a dashed edge. */
  waiting: boolean;
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const about = (questions: number) => `about ${questions * rules.activity.minutesPerQuestion} min`;

export function trackTile(t: TileTrack, where: { place: TilePlace; /** The learner sets up their own tracks. */ selfManaged: boolean; studentName?: string; timeZone: string }, now = new Date()): Tile {
  const { place, timeZone } = where;
  const parent = place === "parent";
  const viewer = parent || where.selfManaged ? "holder" : "child";
  const tile: Tile = { status: statusLine(t, timeZone, now), tag: null, next: "", note: null, action: null, cleared: null, run: endGameRun(t), stamp: null, waiting: false };
  const done = (x: Partial<Tile>): Tile => ({ ...tile, ...x, ...(parent ? { action: null } : {}) });

  if (t.status === "archived") return done({ tag: { text: "Archived", tone: "plain" }, next: parent || where.selfManaged ? "nothing while archived" : "" });
  if (t.status === "paused") return done({ tag: { text: "Paused", tone: "plain" }, next: viewer === "holder" ? "resume it from its page" : "nothing while paused" });
  if (t.status === "goal_reached") return done(finished(t, where, now));

  const number = t.exam?.number ?? t.examsTaken + 1;
  const lessonsWriting = t.learn?.step === "writing";
  if (t.failed)
    return done({
      tag: { text: "Not ready", tone: "note" },
      next: `${lessonsWriting ? "the lessons" : `exam ${number}`} couldn't be written${parent ? ", try again from its page" : viewer === "child" ? ", your parent can try again" : ""}`,
      action: viewer === "holder" ? { do: "retry_exam", label: "Try again" } : null,
    });
  if (t.preparing) {
    const what = lessonsWriting ? "lessons" : `exam ${number}`;
    return done({
      tag: { text: t.hold ? "On hold" : "Preparing", tone: "plain" },
      next: place === "exams" ? `${what}, ready in a minute${lessonsWriting ? " or two" : ""}` : `${what} ${lessonsWriting ? "are" : "is"} being prepared`,
      note: t.hold ? examHoldNote(t.hold, viewer) : null,
      waiting: true,
    });
  }
  const today = t.extras.examToday ? ({ text: "Exam today", tone: "note" } as const) : null;
  if (t.learn?.step === "lessons") {
    const l = t.learn;
    const read = l.topics.filter((x) => x.done).length;
    return done({
      tag: today,
      next: read === l.topics.length ? "answers from memory, then the exam" : `${l.weak ? "weakest topics" : `part ${l.part}`}, lesson ${read + 1} of ${l.topics.length}`,
      action: { do: "lessons", label: "" },
    });
  }
  if (t.learn?.step === "basics_done") return done({ tag: { text: "✓ Basics done", tone: "good" }, next: place === "exams" ? "Fast Track exams" : "switch to Fast Track", action: { do: "fast", label: "Switch to Fast Track" } });
  if (!t.exam) return tile;

  const e = t.exam;
  const started = e.status === "in_progress";
  const coverage = coverageOf(t);
  const last = !e.endGame && !e.checkpoint && !!tile.run;
  const label = examButtonLabel({ ...e, started, last });
  const kind = examKind({ ...e, last, learn: t.learn && (t.learn.practising ? "memory" : "easier") });
  if (t.piece) return done({ tag: today ?? { text: "Lesson first", tone: "note" }, next: `a short lesson, then exam ${number}`, note: parent ? null : t.piece.note, action: { do: "piece", label: "The missing piece" } });
  if (t.extras.doneToday) return done({ tag: { text: "✓ Done for today", tone: "good" }, next: `exam ${number} tomorrow`, action: { do: "exam", kind, label: `${label} now`, quiet: true } });
  const covered = topicCoverage(t.topics, coverage);
  const left = covered.total - covered.strong;
  const onLeft = left ? ` on ${count(left, "topic")} left` : "";
  return done({
    tag: today ?? (e.checkpoint ? { text: "Checkpoint", tone: "note" } : e.endGame ? { text: "Level up", tone: "note" } : last ? { text: "End-game", tone: "note" } : null),
    next: started
      ? `exam ${number}, ${parent ? "started" : "your answers are saved"}`
      : today && t.extras.expected && !parent
        ? `exam ${number}, or stop if you're happy with your score`
        : e.checkpoint
          ? place === "exams"
            ? `${e.questionCount > e.written ? `${count(e.questionCount - e.written, "question")} and ` : ""}${count(e.written, "written answer")}, about ${rules.checkpoint.minutes} min`
            : `exam ${number}, a checkpoint`
          : e.endGame
            ? place === "exams"
              ? `${count(e.questionCount, "question")}${onLeft}`
              : `Level up${left ? `, ${count(left, "topic")} left` : ""}`
            : last
              ? `${place === "exams" ? "" : `exam ${number}, `}${t.goalThreshold} or more ${t.goalProgress + 1 >= t.goalRunLength ? "reaches the goal" : `makes it ${t.goalProgress + 1} of ${t.goalRunLength}`}`
            : place === "exams"
              ? examWords(t)
              : `exam ${number} is ready`,
    action: { do: "exam", kind, label },
  });
}

/** Every topic is done and the run of good exams has begun: how far it is. Also while the next exam is written or is a checkpoint. */
function endGameRun(t: TileTrack): Tile["run"] {
  const on = t.status === "active" && !t.learn && inEndGame({ progress: t.goalProgress, runLength: t.goalRunLength, covered: coverageMet(t.topics, coverageOf(t)) });
  return on ? { good: t.goalProgress, needed: t.goalRunLength } : null;
}

function examWords(t: TileTrack): string {
  const more = t.goalRunLength - t.goalProgress;
  if (t.extras.type === "fast_learner" && !t.learn && t.goalProgress > 0 && more > 0) return `${more} more good ${more === 1 ? "exam" : "exams"}, about ${minutesWords(t.extras.minutesLeft)}`;
  const n = t.exam!.questionCount;
  return `${count(n, "question")}${t.learn ? " on what you've learned" : ""}, ${about(n)}`;
}

/** "New", "Active · day 6", "Goal reached on 2 Jan", "Day 6". */
function statusLine(t: TileTrack, timeZone: string, now: Date): string {
  const first = t.sample ? "Sample · " : "";
  const days = trackDaysLabel(trackDays({ firstExamAt: t.firstExamAt, goalReachedAt: null }, timeZone, now), false);
  if (t.status === "goal_reached") {
    // "✓ Ready for the test" beside it leaves no room for the date.
    if ((t.testPrepReady && !t.testPrepState?.closed) || !t.goalReachedAt) return `${first}Goal reached`;
    return `${first}Goal reached on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(t.goalReachedAt)}`;
  }
  if (t.status === "archived") return "Archived";
  if (t.status === "paused") return days ? `${first}${days.replace("day", "Day")}` : first.replace(" · ", "");
  return first + (days ? (t.sample ? days : `Active · ${days}`) : "New");
}

/** After the goal: test prep and its rounds, ready for the test, or completed. */
function finished(t: TileTrack, where: Parameters<typeof trackTile>[1], now: Date): Partial<Tile> {
  const parent = where.place === "parent";
  const s = t.testPrepState;
  const stamp = t.testPrepReady?.score ?? null;
  const ready = { text: parent ? "✓ Ready for the test" : "✓ Ready", tone: "good" } as const;
  const completed = { text: "✓ Completed", tone: "good" } as const;
  const addTopics = t.sample ? "create your own track" : "add topics to continue";
  if (!s || s.closed) {
    const soon = restsToday(t, where.timeZone, now);
    return {
      tag: soon ? ready : completed,
      stamp,
      next: parent ? addTopics : soon && t.testDate ? "a break before your exam" : `test prep${s ? " again" : ""}, when you like`,
      action: { do: "prep_page", label: "Test prep" },
    };
  }
  const paper = t.testPrepPaper;
  const next = !paper && !t.testPrepWriting ? t.testPrepNext : null;
  const round = paper?.round ?? t.testPrepWriting?.round ?? next?.round ?? s.round;
  const mock = (paper?.kind ?? t.testPrepWriting?.kind ?? next?.kind ?? s.kind) === "mock";
  const kind = mock ? "mock" : "round";
  const name = mock ? "mock test" : `round ${round}`;
  const the = mock ? "the mock test" : `round ${round} of test prep`;
  const base: Partial<Tile> = { tag: stamp !== null ? ready : { text: "Test prep", tone: "note" }, stamp, cleared: stamp !== null || !s.weak ? null : { cleared: s.cleared, weak: s.weak } };
  if (s.step === "full_marks") return { ...base, next: parent ? "nothing left before the test" : "nothing left. Well done!", action: { do: "prep_done", label: "Mark as completed", name } };
  if (paper || next) {
    const questions = paper ? `${count(paper.questionCount, "question")} ` : "";
    return {
      ...base,
      next: parent
        ? stamp !== null
          ? "practising for full marks"
          : `${where.studentName ?? "the student"} takes ${the}`
        : next?.failed
          ? `${name} couldn't be written`
          : stamp !== null
            ? `${mock ? "the mock test" : name}, for full marks`
            : mock
              ? `${questions}on all topics`.replace(/^on/, "questions on")
              : paper
                ? `${questions}on ${round === 1 ? "your hardest" : "weak"} topics`
                : `${count(next!.notCleared, "topic")} not cleared yet`,
      action: paper
        ? { do: "prep_paper", kind, label: `${paper.status === "in_progress" ? "Continue" : "Start"} ${name}`, name }
        : next!.failed
          ? { do: "prep_retry", kind, label: "Try again", name }
          : { do: "prep_next", kind, label: `Start ${name}`, name },
    };
  }
  const hold = t.testPrepWriting?.hold;
  return { ...base, next: t.testPrepWriting ? `${name} is being prepared` : `${name} is being marked`, note: hold ? examHoldNote(hold, parent || where.selfManaged ? "holder" : "child") : null, waiting: true };
}

/** A finished Fast + Learner Track keeps its card with the other exams until its test is over, or for the day (owner, 2027-01-02). */
export const restsToday = (t: Pick<TileTrack, "extras" | "status" | "testPrepState" | "testDate" | "goalReachedAt">, timeZone: string, now = new Date()) =>
  t.extras.type === "fast_learner" &&
  t.status === "goal_reached" &&
  (!t.testPrepState || t.testPrepState.closed) &&
  ((!!t.testDate && t.testDate >= todayIn(timeZone, now)) || (!!t.goalReachedAt && todayIn(timeZone, t.goalReachedAt) === todayIn(timeZone, now)));
