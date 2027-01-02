import type { LearnGoal } from "./learnFirst";
import { rules } from "@/config/rules";
import { formatDuration } from "./activity";
import { isEndGame, maxTopicsLeft } from "./endGame";
import { inEndGame, type CoverageMode } from "./goals";
import type { PrepKind, TestPrepState } from "./testPrep";
import type { Strength } from "./topicStrength";

/**
 * The daily email to parents about yesterday's practice (owner, 2026-12-17; docs/plan-daily-email.md). Everything
 * here is pure: the server gathers the day's rows into a `DailyEmailModel`, and this file decides the track stages,
 * the subject and the words, and renders the HTML and plain-text parts. No AI is involved.
 */

// ── Days in a time zone ─────────────────────────────────────────────────────

/** Minutes the time zone is ahead of UTC at `at` (e.g. 330 for Asia/Kolkata). */
function offsetMinutes(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The instant a calendar day (YYYY-MM-DD) starts in a time zone. Correct across daylight-saving changes. */
export function startOfDayIn(iso: string, timeZone: string): Date {
  const midnightUtc = Date.parse(`${iso}T00:00:00Z`);
  let guess = midnightUtc - offsetMinutes(timeZone, new Date(midnightUtc)) * 60_000;
  // A second pass settles days whose offset differs from the offset at UTC midnight (a DST change that night).
  guess = midnightUtc - offsetMinutes(timeZone, new Date(guess)) * 60_000;
  return new Date(guess);
}

/** The day `iso` in a time zone, as [start, end): what "yesterday" covers. */
export function dayWindow(iso: string, timeZone: string): { start: Date; end: Date } {
  const next = new Date(`${iso}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { start: startOfDayIn(iso, timeZone), end: startOfDayIn(next.toISOString().slice(0, 10), timeZone) };
}

/** "Wednesday 16 December" for a YYYY-MM-DD day. */
export const longDay = (iso: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

// ── Track stages ────────────────────────────────────────────────────────────

/** The stages a track goes through (rules §3, §4, §9c), as the email names them. */
export type Stage = "learning" | "weak_topics" | "basics_done" | "building_up" | "end_game" | "last_exams" | "goal_reached" | "test_prep" | "mock_test" | "ready" | "completed" | "paused";

export const STAGE_NAMES: Record<Stage, string> = {
  learning: "Learning the basics",
  weak_topics: "Working on weak topics",
  basics_done: "Basics done",
  building_up: "Building up",
  end_game: "Level up",
  last_exams: "End-game",
  goal_reached: "Goal reached",
  test_prep: "Test prep",
  mock_test: "Mock test",
  ready: "Ready for the test",
  completed: "Completed",
  paused: "Paused",
};

/** The stage an exam belonged to, from its own flags: the bar under the score strip. */
export function examStage(e: { endGame: boolean; testPrepRound: number | null; testPrepKind: PrepKind | null; learnPart?: number | null; learnRound?: number }): Stage {
  if (e.testPrepRound) return e.testPrepKind === "mock" ? "mock_test" : "test_prep";
  if (e.learnPart) return e.learnRound ? "weak_topics" : "learning";
  return e.endGame ? "end_game" : "building_up";
}

export type StageTopic = { name: string; strength: Strength; mastered: boolean; revisionOnly: boolean };

export type StageInput = {
  status: "active" | "paused" | "goal_reached";
  coverage: CoverageMode;
  /** The track's topics now. */
  topics: StageTopic[];
  goalProgress: number;
  goalRunLength: number;
  goalThreshold: number;
  /** The latest test prep of a track that reached its goal, if any (server/testPrep.testPrepStates). */
  testPrep: TestPrepState | null;
  /** Learn first (owner, 2026-12-30), while it is on. */
  learn?: (LearnGoal & { state: "learning" | "basics_done"; /** A round on weak topics (owner, 2026-12-31). */ weak?: boolean; /** A Fast + Learner Track (owner, 2027-01-02): exams follow the last part by themselves. */ quick?: boolean; part?: number; parts?: number }) | null;
};

/** A topic is done when strong, or mastered on a mastery track (rules §9e). */
const isDone = (t: StageTopic, coverage: CoverageMode) => (coverage === "all_mastered" ? t.mastered : t.strength === "strong");
const activeOf = (topics: StageTopic[]) => topics.filter((t) => !t.revisionOnly);

/**
 * Where the track stands now. Level up (`end_game`) is decided as the exam writer decides it (server/examWriter.ts), the
 * end-game (`last_exams`: every topic done, and a good exam in the run) as the card does.
 */
export function currentStage(input: StageInput): Stage {
  if (input.status === "paused") return "paused";
  if (input.status === "goal_reached") {
    const tp = input.testPrep;
    if (!tp) return "goal_reached";
    if (tp.closed || tp.step === "full_marks") return "completed";
    if (tp.ready) return "ready";
    return tp.kind === "mock" || tp.step === "mock" ? "mock_test" : "test_prep";
  }
  if (input.learn) return input.learn.weak ? "weak_topics" : input.learn.state;
  if (inEndGame({ progress: input.goalProgress, runLength: input.goalRunLength, covered: input.coverage === "off" || activeOf(input.topics).every((t) => isDone(t, input.coverage)) })) return "last_exams";
  const mix = activeOf(input.topics).map((t, i) => ({
    key: `T${i + 1}`,
    name: t.name,
    // On a mastery track a strong topic not yet mastered is still to do (as examWriter plans it).
    strength: (isDone(t, input.coverage) ? "strong" : t.strength === "strong" ? "not_tested" : t.strength) as Strength,
  }));
  return isEndGame(mix, { ...rules.exam.endGame, coverage: input.coverage === "all_mastered" ? "all_strong" : input.coverage }) ? "end_game" : "building_up";
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The next stage and what it takes, for "Now Building up → Next Level up when 1 more topic is strong (6 of 8)". */
export function nextStage(input: StageInput, stage: Stage, learnerName: string, canAddTopics: boolean): { name: string; needs: string } | null {
  const active = activeOf(input.topics);
  const word = input.coverage === "all_mastered" ? "mastered" : "strong";
  const done = active.filter((t) => isDone(t, input.coverage)).length;
  const left = active.length - done;
  const toGoal = () => {
    const parts: string[] = [];
    const runLeft = Math.max(0, input.goalRunLength - input.goalProgress);
    if (runLeft > 0) parts.push(`${plural(runLeft, "more exam")} ${runLeft === 1 ? "scores" : "score"} ${input.goalThreshold} or more${input.goalRunLength > 1 ? " in a row" : ""}`);
    if (left > 0 && input.coverage !== "off") parts.push(left === 1 ? `the last topic is ${word}` : `the last ${left} topics are ${word}`);
    return { name: STAGE_NAMES.goal_reached, needs: parts.length ? `when ${parts.join(" and ")}.` : "with the next good exam." };
  };
  /** The end-game comes first, unless the next good exam already reaches the goal. */
  const toLast = () => {
    if (input.coverage === "off" || input.goalProgress + 1 >= input.goalRunLength) return toGoal();
    const parts = [
      ...(left > 0 ? [left === 1 ? `the last topic is ${word}` : `the last ${left} topics are ${word}`] : []),
      ...(input.goalProgress === 0 ? [`an exam scores ${input.goalThreshold} or more`] : []),
    ];
    return parts.length ? { name: STAGE_NAMES.last_exams, needs: `when ${parts.join(" and ")}.` } : toGoal();
  };
  switch (stage) {
    case "learning":
    case "weak_topics": {
      const g = input.learn!;
      if (g.quick) {
        const left = Math.max(1, (g.parts ?? 1) - (g.part ?? 1) + 1);
        return { name: "Fast Track exams", needs: `after ${plural(left, "more part")} of lessons.` };
      }
      const { exams, threshold } = rules.learnFirst.goal;
      const parts: string[] = [];
      const more = Math.max(0, exams - g.goodExams);
      const toLearn = Math.max(0, g.topicsTotal - g.topicsRight);
      if (more) parts.push(`${more === 1 ? "an exam on one more day scores" : `exams on ${more} different days score`} ${threshold} or more, with half the typed answers right`);
      if (toLearn) parts.push(`${plural(toLearn, "more topic")} ${toLearn === 1 ? "is" : "are"} answered right once`);
      return { name: stage === "weak_topics" ? "Fast Track exams" : STAGE_NAMES.basics_done, needs: parts.length ? `when ${parts.join(" and ")}.` : "with the next exam." };
    }
    case "basics_done":
      return { name: STAGE_NAMES.building_up, needs: 'when you are ready, or once class has covered it: press "Switch to Fast Track" on the track.' };
    case "building_up": {
      const endGameOn = rules.exam.endGame.enabled && input.coverage !== "off";
      if (!endGameOn || left === 0) return toLast();
      const k = Math.max(left - maxTopicsLeft(active.length), rules.exam.endGame.minStrongTopics - done, 1);
      return { name: STAGE_NAMES.end_game, needs: `when ${k === 1 ? `1 more topic is ${word}` : `${k} more topics are ${word}`} (${Math.min(done + k, active.length)} of ${active.length}).` };
    }
    case "end_game":
      return toLast();
    case "last_exams":
      return toGoal();
    case "goal_reached":
      return { name: "Test prep or new topics", needs: canAddTopics ? `${learnerName} can start test prep before a test, or you add topics to carry on.` : `${learnerName} can start test prep before a test, or carry on with new topics.` };
    case "test_prep": {
      const tp = input.testPrep;
      const remaining = tp ? Math.max(0, tp.weak - tp.cleared) : 0;
      return { name: STAGE_NAMES.mock_test, needs: remaining ? `when ${remaining === 1 ? "1 more topic is" : `${remaining} more topics are`} cleared.` : "once this round is marked." };
    }
    case "mock_test":
      return { name: STAGE_NAMES.ready, needs: `at ${input.goalThreshold} or more on a mock test.` };
    case "ready":
      return { name: STAGE_NAMES.completed, needs: "at full marks on a mock test." };
    default:
      return null;
  }
}

// ── The model the server fills ──────────────────────────────────────────────

export type DayExam = {
  /** "5", or "R2" for test prep round 2. */
  label: string;
  /** Out of 10; null while being marked. */
  score: number | null;
  checkpoint: boolean;
  stage: Stage;
};

export type TrackDay = {
  name: string;
  stage: Stage;
  next: { name: string; needs: string } | null;
  exams: DayExam[];
  /** Time writing this track's exams, in ms (domain/activity.examWritingTime). */
  writingMs: number;
  /** "Moved to Level up at exam 12", "Reached the goal at exam 18". */
  changes: string[];
  nowStrong: string[];
  nowMastered: string[];
  slipped: string[];
  stillWeak: { name: string; missedIn: number; askedIn: number }[];
  /** Topics done (strong, or mastered) at the start and end of the day, out of `total`; null after the goal. */
  goal: { progress: number; runLength: number; threshold: number; doneStart: number; doneEnd: number; total: number; word: "strong" | "mastered" } | null;
  flashcards: { sessions: number; cards: number; gotIt: number } | null;
  missingPiece: string[];
  /** Topics whose lessons were done in the day (Learn first). */
  learned?: string[];
};

export type ChildDay = {
  name: string;
  tracks: TrackDay[];
  points: number;
  /** "Fractions exam 11 is ready", "Plants exam 14 is being marked". */
  upNext: string[];
  /** For a day without practice: "Monday 14 December", or null if never. */
  lastPractised: string | null;
  /** The parent's page of this child's tracks; null for a consenting parent (no account). */
  tracksUrl: string | null;
};

export type DailyEmailModel = {
  recipientName: string;
  day: string;
  timeZone: string;
  children: ChildDay[];
  /** "you manage Scout's and Jem's owlrnd accounts". */
  because: string;
  stopUrl: string;
  settingsUrl: string | null;
  logoUrl: string;
  firstEmail: boolean;
  /** "7 am": when it comes (rules.dailyEmail.sendHour). */
  sendHourLabel: string;
};

export const practised = (c: ChildDay) => c.tracks.some((t) => t.exams.length > 0 || t.flashcards !== null || !!t.learned?.length);
/** Send only when at least one child practised (no email on a quiet day). */
export const worthSending = (m: DailyEmailModel) => m.children.some(practised);

const examCount = (c: ChildDay) => c.tracks.reduce((n, t) => n + t.exams.length, 0);
const writingMs = (c: ChildDay) => c.tracks.reduce((n, t) => n + t.writingMs, 0);
const markedScores = (t: TrackDay) => t.exams.filter((e) => e.score !== null).map((e) => e.score!);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const oneDecimal = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, "");

/** "First 3 exams averaged 5.7, last 3 averaged 8.7." on a busy track, else null. */
export function firstLastLine(t: TrackDay, from = rules.dailyEmail.firstLastFrom): string | null {
  const s = markedScores(t);
  if (s.length < from) return null;
  return `First 3 exams averaged ${oneDecimal(mean(s.slice(0, 3)))}, last 3 averaged ${oneDecimal(mean(s.slice(-3)))}.`;
}

export const reachedGoal = (t: TrackDay) => t.changes.some((c) => c.startsWith("Reached the goal"));

export function subjectLine(m: DailyEmailModel): string {
  const parts = m.children.map((c) => {
    if (!practised(c)) return `${c.name} had a quiet day`;
    const n = examCount(c);
    const did = n ? `${c.name} did ${plural(n, "exam")}` : c.tracks.some((t) => t.flashcards) ? `${c.name} did flashcards` : `${c.name} did lessons`;
    return c.tracks.some(reachedGoal) ? `${did} and reached a goal` : did;
  });
  const body = m.children.length > 3 ? `${m.children.filter(practised).length} of ${m.children.length} children practised` : parts.join(" · ");
  return `Yesterday on owlrnd: ${body}`;
}

/** The opening line: "Scout did 8 exams on 2 tracks in 1 hr 50 min. Jem didn't practise." */
function introLine(m: DailyEmailModel): string {
  return m.children
    .map((c) => {
      if (!practised(c)) return `${c.name} didn't practise.`;
      const n = examCount(c);
      const tracks = c.tracks.filter((t) => t.exams.length).length;
      const goal = c.tracks.filter(reachedGoal).map((t) => t.name);
      const base = n ? `${c.name} did ${plural(n, "exam")}${tracks > 1 ? ` on ${tracks} tracks` : ""}${writingMs(c) >= 60_000 ? ` in ${formatDuration(writingMs(c))}` : ""}` : c.tracks.some((t) => t.flashcards) ? `${c.name} practised flashcards` : `${c.name} worked through lessons`;
      return `${base}${goal.length ? ` and reached the goal on ${goal.join(" and ")}` : ""}.`;
    })
    .join(" ");
}

function childStats(c: ChildDay): string {
  const bits: string[] = [];
  const n = examCount(c);
  if (n) bits.push(plural(n, "exam"));
  if (writingMs(c) >= 60_000) bits.push(formatDuration(writingMs(c)));
  if (c.points) bits.push(`+${c.points.toLocaleString("en-GB")} points`);
  return bits.join(" · ");
}

function trackStats(t: TrackDay): string {
  const bits: string[] = [];
  if (t.exams.length) bits.push(plural(t.exams.length, "exam"));
  if (t.writingMs >= 60_000) bits.push(formatDuration(t.writingMs));
  const s = markedScores(t);
  if (s.length >= 3) bits.push(`average ${oneDecimal(mean(s))}`);
  return bits.join(" · ");
}

function goalLine(t: TrackDay): string | null {
  const g = t.goal;
  if (!g) return null;
  const morning = g.doneStart !== g.doneEnd ? ` (${g.doneStart} at the start of the day)` : "";
  return `Goal: ${Math.min(g.progress, g.runLength)} of ${g.runLength} exams at ${g.threshold} or more · ${g.doneEnd} of ${g.total} topics ${g.word}${morning}.`;
}

const weakLine = (w: TrackDay["stillWeak"][number]) => `${w.name}: wrong in ${w.missedIn} of ${plural(w.askedIn, "exam")}`;

function flashLine(t: TrackDay): string | null {
  const f = t.flashcards;
  return f ? `Flashcards: ${plural(f.sessions, "session")}, ${plural(f.cards, "card")}, got ${f.gotIt}.` : null;
}

function quietLine(c: ChildDay): string {
  return `No practice yesterday.${c.upNext.length ? ` ${c.upNext[0]}.` : ""}`;
}

// ── Plain text ──────────────────────────────────────────────────────────────

export function renderText(m: DailyEmailModel): string {
  const out: string[] = [`Hi ${m.recipientName},`, "", `Here is ${longDay(m.day)} on owlrnd. ${introLine(m)}`];
  if (m.firstEmail) out.push("", "This is your first daily email. It comes only after a day with practice; you can turn it off at the end.");
  for (const c of m.children) {
    out.push("", `== ${c.name}${practised(c) ? ` (${childStats(c)})` : ""} ==`);
    if (!practised(c)) {
      out.push(quietLine(c) + (c.lastPractised ? ` Last practised ${c.lastPractised}.` : ""));
      continue;
    }
    for (const t of c.tracks) {
      out.push("", `${t.name} (${trackStats(t) || (t.flashcards ? "flashcards" : "lessons")})`);
      out.push(`Now: ${STAGE_NAMES[t.stage]}${t.next ? ` -> Next: ${t.next.name}, ${t.next.needs}` : ""}`);
      if (t.exams.length) out.push(`Scores: ${t.exams.map((e) => `${e.label}${e.checkpoint ? " (checkpoint)" : ""}: ${e.score ?? "being marked"}`).join(", ")}`);
      for (const line of [firstLastLine(t), ...t.changes]) if (line) out.push(line);
      if (t.learned?.length) out.push(`Learned: ${t.learned.join(", ")}`);
      if (t.nowStrong.length) out.push(`Now strong: ${t.nowStrong.join(", ")}`);
      if (t.nowMastered.length) out.push(`Now mastered: ${t.nowMastered.join(", ")}`);
      if (t.slipped.length) out.push(`No longer strong: ${t.slipped.join(", ")}`);
      for (const w of t.stillWeak) out.push(`Needs work: ${weakLine(w)}`);
      for (const line of [goalLine(t), flashLine(t), ...t.missingPiece]) if (line) out.push(line);
    }
    if (c.upNext.length) out.push("", `Up next: ${c.upNext.join("; ")}.`);
    if (c.tracksUrl) out.push(`See ${c.name}'s tracks: ${c.tracksUrl}`);
  }
  out.push("", "--", `You get this email because ${m.because}. It comes at ${m.sendHourLabel} (${m.timeZone}) on days after practice.`, `Stop these daily emails: ${m.stopUrl}`);
  if (m.settingsUrl) out.push(`Email settings: ${m.settingsUrl}`);
  out.push("", "owlrnd");
  return out.join("\n");
}

// ── HTML (tables and inline styles: email clients ignore most CSS) ─────────

const INK = "#132C6B";
const MUTED = "#4A5F8A";
const LINE = "#CFDDF5";
const LINK = "#2563EB";
const FONT = "Inter,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Solid tag colours for each stage (design §Colour; white text only on the two dark blues). */
const STAGE_COLOURS: Record<Stage, [string, string]> = {
  learning: ["#E3ECFB", INK],
  weak_topics: ["#E3ECFB", INK],
  basics_done: ["#DCE9FF", INK],
  building_up: ["#DCE9FF", INK],
  end_game: ["#1E40AF", "#FFFFFF"],
  last_exams: ["#1E40AF", "#FFFFFF"],
  goal_reached: [INK, "#FFFFFF"],
  test_prep: ["#DCE9FF", INK],
  mock_test: ["#1E40AF", "#FFFFFF"],
  ready: [INK, "#FFFFFF"],
  completed: [INK, "#FFFFFF"],
  paused: ["#E3ECFB", INK],
};

/** Score cell shades from the activity grid (design §Colour), white text on the two darkest. */
function shade(score: number | null): [string, string] {
  if (score === null) return ["#F3F7FF", MUTED];
  if (score < 5) return ["#E3ECFB", INK];
  if (score < 7) return ["#BBD2FB", INK];
  if (score < 8) return ["#7FA9F5", INK];
  if (score < 10) return ["#3F7CEB", "#FFFFFF"];
  return ["#1E40AF", "#FFFFFF"];
}

const chip = (text: string, bg: string, fg: string) =>
  `<span style="display:inline-block;font-size:12px;font-weight:600;background:${bg};color:${fg};padding:2px 7px;border-radius:2px;">${esc(text)}</span>`;
const nextChip = (text: string) =>
  `<span style="display:inline-block;font-size:12px;font-weight:600;background:#FFFFFF;color:${INK};border:1px dashed #7FA9F5;padding:1px 7px;border-radius:2px;">${esc(text)}</span>`;
const tag = (text: string, bg = "#DCE9FF", fg = INK) => `<span style="display:inline-block;font-size:12px;background:${bg};color:${fg};padding:1px 6px;border-radius:2px;">${esc(text)}</span>`;

/** The scores in rows of `perRow`, each row with a bar under it naming the stage of those exams. */
export function scoreStrip(exams: DayExam[], perRow = rules.dailyEmail.stripPerRow): string {
  const rows: string[] = [];
  for (let i = 0; i < exams.length; i += perRow) {
    const chunk = exams.slice(i, i + perRow);
    const filler = chunk.length < perRow ? `<td colspan="${perRow - chunk.length}"></td>` : "";
    const labels = chunk.map((e) => `<td style="width:${100 / perRow}%;padding:0 0 3px;font-size:12px;color:${MUTED};">${esc(e.label)}${e.checkpoint ? " &#9998;" : ""}</td>`).join("");
    const cells = chunk
      .map((e) => {
        const [bg, fg] = shade(e.score);
        return `<td style="width:${100 / perRow}%;padding:8px 0;background:${bg};color:${fg};border-right:2px solid #FFFFFF;font-size:15px;font-weight:600;">${e.score ?? "&hellip;"}</td>`;
      })
      .join("");
    const bands: DayExam[][] = [];
    for (const e of chunk) {
      const last = bands[bands.length - 1];
      if (last && last[0]!.stage === e.stage) last.push(e);
      else bands.push([e]);
    }
    const bars = bands
      .map((b) => {
        const [bg] = STAGE_COLOURS[b[0]!.stage];
        return `<td colspan="${b.length}" style="padding:3px 2px 0 0;font-size:11px;font-weight:600;color:${MUTED};text-align:left;white-space:nowrap;"><div style="border-top:3px solid ${bg === "#DCE9FF" ? "#BBD2FB" : bg};padding-top:3px;">${esc(STAGE_NAMES[b[0]!.stage])}</div></td>`;
      })
      .join("");
    rows.push(
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;text-align:center;margin:0 0 10px;"><tr>${labels}${filler}</tr><tr>${cells}${filler}</tr><tr>${bars}${filler}</tr></table>`,
    );
  }
  return rows.join("");
}

function trackHtml(t: TrackDay): string {
  const [bg, fg] = STAGE_COLOURS[t.stage];
  const lines: string[] = [];
  const fl = firstLastLine(t);
  if (fl || t.exams.some((e) => e.checkpoint)) {
    const note = [t.exams.some((e) => e.checkpoint) ? "&#9998; Checkpoint: 2 written answers, scored out of 10." : "", fl ? esc(fl) : ""].filter(Boolean).join(" ");
    lines.push(`<p style="margin:0 0 8px;font-size:14px;color:${MUTED};">${note}</p>`);
  }
  const body: string[] = [];
  for (const c of t.changes) body.push(esc(c));
  if (t.learned?.length) body.push(`${tag("Learned")} ${esc(t.learned.join(" · "))}`);
  if (t.nowStrong.length) body.push(`${tag("Now strong")} ${esc(t.nowStrong.join(" · "))}`);
  if (t.nowMastered.length) body.push(`${tag("Now mastered")} ${esc(t.nowMastered.join(" · "))}`);
  if (t.slipped.length) body.push(`${tag("No longer strong", "#FBEAE8", "#8C1D18")} ${esc(t.slipped.join(" · "))}`);
  for (const w of t.stillWeak) body.push(`${tag("Needs work", "#FBEAE8", "#8C1D18")} ${esc(weakLine(w))}`);
  if (body.length) lines.push(`<p style="margin:0 0 6px;font-size:15px;line-height:1.6;">${body.join("<br>")}</p>`);
  const small = [goalLine(t), flashLine(t), ...t.missingPiece].filter((x): x is string => !!x);
  if (small.length) lines.push(`<p style="margin:0;font-size:14px;line-height:1.5;color:${MUTED};">${small.map(esc).join("<br>")}</p>`);
  return `
      <tr><td style="padding:12px 20px 0;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid ${LINE};">
          <tr><td style="padding:14px 0 6px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
              <td style="font-size:16px;font-weight:600;">${esc(t.name)}</td>
              <td align="right" style="font-size:13px;color:${MUTED};">${esc(trackStats(t))}</td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:0 0 12px;font-size:14px;line-height:1.8;color:${MUTED};">
            <span style="font-size:12px;">Now</span> ${chip(STAGE_NAMES[t.stage], bg, fg)}${
              t.next ? ` <span style="color:#7FA9F5;padding:0 4px;">&rarr;</span> <span style="font-size:12px;">Next</span> ${nextChip(t.next.name)} <span style="color:${INK};">&nbsp;${esc(t.next.needs)}</span>` : ""
            }
          </td></tr>
          ${t.exams.length ? `<tr><td>${scoreStrip(t.exams)}</td></tr>` : ""}
          <tr><td style="padding:4px 0 0;">${lines.join("")}</td></tr>
        </table>
      </td></tr>`;
}

function childHtml(c: ChildDay): string {
  const head = `
      <tr><td style="padding:18px 20px 4px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-size:18px;font-weight:600;">${esc(c.name)}</td>
          <td align="right" style="font-size:13px;color:${MUTED};">${esc(practised(c) ? childStats(c) : c.lastPractised ? `Last practised ${c.lastPractised}` : "")}</td>
        </tr></table>
      </td></tr>`;
  if (!practised(c)) {
    return `${head}<tr><td style="padding:6px 20px 18px;font-size:15px;line-height:1.5;">${esc(quietLine(c))}</td></tr>`;
  }
  const next = c.upNext.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F7FF;"><tr><td style="padding:12px 14px;font-size:14px;line-height:1.6;"><strong>Up next:</strong> ${esc(c.upNext.join("; "))}.</td></tr></table>`
    : "";
  const button = c.tracksUrl
    ? `<p style="margin:14px 0 0;"><a href="${esc(c.tracksUrl)}" style="display:inline-block;background:${LINK};color:#FFFFFF;text-decoration:none;font-size:15px;font-weight:600;padding:12px 18px;border-radius:2px;">See ${esc(c.name)}'s tracks</a></p>`
    : "";
  return `${head}${c.tracks.map(trackHtml).join("")}<tr><td style="padding:16px 20px 20px;">${next}${button}</td></tr>`;
}

export function renderHtml(m: DailyEmailModel, subject = subjectLine(m)): string {
  const side = `border-left:1px solid ${LINE};border-right:1px solid ${LINE};`;
  const cards = m.children
    .map(
      (c) => `
  <tr><td style="background:#FFFFFF;padding:8px 24px;${side}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:2px;">${childHtml(c)}
    </table>
  </td></tr>`,
    )
    .join("");
  const first = m.firstEmail
    ? `<p style="margin:12px 0 0;font-size:14px;line-height:1.5;color:${MUTED};">This is your first daily email. It comes only after a day with practice; you can turn it off at the end.</p>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F3F7FF;font-family:${FONT};color:${INK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F7FF;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
  <tr><td style="background:#1E40AF;padding:18px 24px;border-radius:2px 2px 0 0;">
    <img src="${esc(m.logoUrl)}" alt="owlrnd" height="28" style="display:block;height:28px;border:0;">
  </td></tr>
  <tr><td style="background:#FFFFFF;padding:24px 24px 8px;${side}">
    <p style="margin:0 0 6px;font-size:13px;color:${MUTED};">${esc(longDay(m.day))}</p>
    <h1 style="margin:0 0 12px;font-size:22px;font-weight:600;color:${INK};">Hi ${esc(m.recipientName)}, here is yesterday on owlrnd</h1>
    <p style="margin:0;font-size:15px;line-height:1.5;color:${MUTED};">${esc(introLine(m))}</p>${first}
  </td></tr>${cards}
  <tr><td style="background:#FFFFFF;padding:8px 24px 0;${side}"></td></tr>
  <tr><td style="background:#FFFFFF;padding:16px 24px 22px;border:1px solid ${LINE};border-radius:0 0 2px 2px;font-size:13px;line-height:1.6;color:${MUTED};">
    You get this email because ${esc(m.because)}. It comes at ${esc(m.sendHourLabel)} (${esc(m.timeZone)}) on days after practice.<br>
    <a href="${esc(m.stopUrl)}" style="color:${LINK};">Stop these daily emails</a>${m.settingsUrl ? ` · <a href="${esc(m.settingsUrl)}" style="color:${LINK};">Email settings</a>` : ""}
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

export function renderDailyEmail(m: DailyEmailModel): { subject: string; text: string; html: string } {
  const subject = subjectLine(m);
  return { subject, text: renderText(m), html: renderHtml(m, subject) };
}

/** "7 am", "12 pm" for an hour of the day. */
export const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
