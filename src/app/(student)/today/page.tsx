import { LearnLink, partLine } from "@/components/learn/LearnBox";
import { ExpectedScore } from "@/components/tracks/ExpectedScore";
import { MissedLink } from "@/components/tracks/MissedLink";
import { StartExam } from "@/components/tracks/StartExam";
import { linesOf } from "@/components/tracks/TrackProgress";
import { SwitchToFastButton } from "@/components/tracks/TypePicker";
import { StateTag, TypeTag } from "@/components/tracks/TypeTag";
import { PieceButton, PieceNote } from "@/components/missingPiece/PieceButton";
import { rules } from "@/config/rules";
import type { Metadata } from "next";
import { examButtonLabel } from "@/domain/endGame";
import Link from "next/link";
import { ExamLink } from "@/components/exam/ExamLink";
import { TopicStrength } from "@/components/TrackBars";
import { formatTestDate } from "@/domain/tracks";
import { byLastActive, completedToday } from "@/domain/suggestions";
import { inSentence } from "@/domain/examMix";
import { learnerWords } from "@/domain/trackView";
import { TrackEdge } from "@/components/TrackTag";
import { TrackBanner, TrackMark } from "@/components/tracks/TrackPicture";
import { coverageOf, trackCompletion } from "@/domain/goals";
import { requireShell } from "@/server/auth/current";
import { getStudentDashboard, recentExams, type RecentExam, type StudentTrack } from "@/server/exams";
import { examScores, examSpans, examTopicLines, practiceTimes } from "@/server/results";
import { learnVisitsOf } from "@/server/learnTime";
import { dailyLearningTime, dailyWritingTime, examWritingTime, formatDuration } from "@/domain/activity";
import { todayIn } from "@/domain/tracks";
import { ExamScoresChart } from "@/components/charts/ExamScoresChart";
import { ActivityCharts } from "@/components/charts/ActivityCharts";
import { PractiseButton } from "@/components/flashcards/Practise";
import { TestPrepButton } from "@/components/testPrep/TestPrepButton";
import { examLabel, testPrepButtonLabel, testPrepGoing, testPrepLabel, testPrepOnToday, testPrepStatus } from "@/domain/testPrep";
import { trackTint } from "@/domain/trackColors";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { closeTestPrep, retryTestPrep, startNextRound } from "@/app/_actions/testPrep";
import { ReadyStamp } from "@/components/testPrep/Ready";
import { Preparing } from "@/components/Preparing";
import { PRACTISE_STATUSES } from "@/domain/flashcards";
import { deckCounts, flashcardActivity, type DeckCount } from "@/server/flashcards";

export const metadata: Metadata = { title: "Today · owlrnd" };
export const dynamic = "force-dynamic";

type Tab = "today" | "recent" | "tracks";
const TABS: [Tab, string][] = [
  ["today", "Today"],
  ["recent", "Past exams"],
  ["tracks", "All tracks"],
];

// 3c Today, 3d Recent exams, 3e All tracks; 3f first day and 3g nothing to practise. The activity charts show from
// the first day (owner, 2026-11-18), once the learner has a track; Recent exams opens with the overall scores chart.
export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ tab?: string; track?: string }> }) {
  const { user: { student } } = await requireShell("learner");
  const { tab: raw, track: trackFilter } = await searchParams;
  const tab: Tab = raw === "recent" || raw === "tracks" ? raw : "today";
  const dash = await getStudentDashboard(student.id);
  const tz = student.timeZone;
  const dateLine = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: tz }).format(new Date());
  const firstDay = dash.firstDay && dash.suggestions.length > 0;
  // Self-managed learners set up their own tracks; children are told their parent does (3c–3g, sm-3c–3g).
  const selfManaged = student.type === "self_managed";
  const w = learnerWords(selfManaged);
  // 0.3 flashcards (fc-1): the Practise button's count per track that can be practised.
  const decks = await deckCounts(dash.tracks.filter((t) => PRACTISE_STATUSES.includes(t.status)).map((t) => t.id));
  const cardTimes = (await flashcardActivity(student.id)).times;
  // A track's exam is being written: the page updates itself when it's ready.
  // Not while it's on hold: that waits hours (allowance, daily limit), so polling would only add load.
  const writing = dash.tracks.filter((t) => (t.preparing && !t.hold) || (t.testPrepWriting && !t.testPrepWriting.hold) || t.testPrepState?.step === "marking");

  return (
    <>
      {writing.length > 0 && <RefreshWhileWaiting />}
      <p className="text-sm text-ink-muted">{dateLine}</p>
      <h1 className="text-[32px] leading-tight">{firstDay ? `Welcome, ${student.name}` : `Hi ${student.name}`}</h1>

      {!firstDay && (
        <nav aria-label="Dashboard" className="mt-7 flex gap-8 border-b border-line">
          {TABS.map(([key, label]) => (
            <Link
              key={key}
              href={key === "today" ? "/today" : `/today?tab=${key}`}
              aria-current={tab === key ? "page" : undefined}
              className={`-mb-px flex min-h-touch items-center border-b-[3px] px-1 text-[16px] font-semibold ${
                tab === key ? "border-brand text-ink" : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
      )}

      <div className="mt-8">
        {firstDay ? (
          <>
            <FirstDay suggestion={dash.suggestions[0]!} w={w} deck={decks.get(dash.suggestions[0]!.id)} />
            <div className="mt-6 max-w-[900px]">
              <ActivityCharts times={await practiceTimes(student.id)} timeZone={tz} size="lg" flashcards={cardTimes} />
            </div>
          </>
        ) : tab === "today" ? (
          <>
            <ComesBack tracks={dash.tracks} />
            <Today today={todayIn(tz)} ready={dash.tracks.filter((t) => readyToday(t, tz))} studentId={student.id} learningToday={dailyLearningTime(await learnVisitsOf(student.id), tz).get(todayIn(tz)) ?? 0} suggestions={dash.suggestions} completed={dash.completed} tracks={dash.tracks} done={completedToday(dash.recent.map((r) => r.submittedAt), tz)} writingToday={dailyWritingTime(await examSpans(student.id), tz).get(todayIn(tz)) ?? 0} selfManaged={selfManaged} w={w} decks={decks} />
            {/* A track with test prep under way is a card above, until marked completed (owner, 2026-12-11). */}
            <Completed tracks={dash.tracks.filter((t) => !testPrepOnToday(t.testPrepState) && !readyToday(t, tz))} decks={decks} />
            {dash.tracks.length > 0 && (
              <div className="mt-6">
                <ActivityCharts times={await practiceTimes(student.id)} timeZone={tz} size="lg" flashcards={cardTimes} />
              </div>
            )}
          </>
        ) : tab === "recent" ? (
          <>
            <ExamScoresChart exams={await examScores(student.id)} timeZone={tz} />
            <PastExams studentId={student.id} tracks={dash.tracks} trackId={dash.tracks.some((t) => t.id === trackFilter) ? trackFilter : undefined} tz={tz} />
          </>
        ) : (
          <AllTracks tracks={dash.tracks} w={w} decks={decks} />
        )}
      </div>
    </>
  );
}

const examLine = (t: StudentTrack) =>
  t.exam?.checkpoint
    ? `${t.exam.questionCount > t.exam.written ? `${t.exam.questionCount} questions · ` : ""}${t.exam.written} written ${t.exam.written === 1 ? "answer" : "answers"} · about ${rules.checkpoint.minutes} minutes`
    : `${t.exam?.questionCount ?? 10} ${t.learn ? (t.learn.practising || t.learn.weak ? "questions on what you've learned, mostly typed" : "easier questions on what you've learned") : "questions"}${t.testDate ? ` · ${t.testLabel ?? "test"} on ${formatTestDate(t.testDate)}` : ""}`;

/** "Exam 8 in this track", or "Exam 8 · checkpoint" (owner, 2026-12-12). */
const examHeading = (t: StudentTrack) => (t.exam?.checkpoint ? `Exam ${t.exam.number} · checkpoint` : `Exam ${t.exam!.number} in this track`);

/** The next exam, as the card's words and steps take it. */
const openExam = (t: StudentTrack) => t.exam && { ...t.exam, started: t.exam.status === "in_progress" };

/** A Fast + Learner Track that is finished stays a card until its test is over, or for the day (owner, 2027-01-02). */
const readyToday = (t: StudentTrack, tz: string) =>
  t.extras.type === "fast_learner" && t.status === "goal_reached" && !testPrepOnToday(t.testPrepState) && ((!!t.testDate && t.testDate >= todayIn(tz)) || (!!t.goalReachedAt && todayIn(tz, t.goalReachedAt) === todayIn(tz)));

/** The card's tags: the track, its type, and what stands out today. */
function Tags({ t }: { t: StudentTrack }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <TypeTag type={t.extras.type} />
      {t.exam?.checkpoint && <StateTag tone="note">Checkpoint</StateTag>}
      {t.extras.doneToday && <StateTag tone="good">Done for today</StateTag>}
      {t.status === "goal_reached" && <StateTag tone="good">Ready</StateTag>}
      {t.extras.examToday && <StateTag tone="note">Exam today</StateTag>}
      {t.learn?.step === "basics_done" && <StateTag tone="good">Basics done</StateTag>}
    </div>
  );
}

/** A pen: the checkpoint's button says the paper has written answers. */
const PenIcon = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </svg>
);

function StartLink({ t, primary }: { t: StudentTrack; primary: boolean }) {
  if (t.piece)
    return (
      <>
        <PieceNote note={t.piece.note} />
        <PieceButton pieceId={t.piece.pieceId} className="h-[52px] w-full text-base" ariaLabel={`The missing piece: ${t.name}`} />
      </>
    );
  const exam = { number: t.exam!.number, started: t.exam!.status === "in_progress", endGame: t.exam!.endGame, checkpoint: t.exam!.checkpoint };
  return (
    <StartExam trackId={t.id} examId={t.exam!.id} planFirst={t.extras.planFirst} className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} h-[52px] w-full text-base`} label={`${examButtonLabel(exam)}: ${t.name}`}>
      {exam.checkpoint && <PenIcon />}
      {examButtonLabel(exam)}
    </StartExam>
  );
}

type Words = ReturnType<typeof learnerWords>;

/** What was missed in a track's lessons and comes back today (owner, 2027-01-02). Tracks with lessons waiting start with it there. */
function ComesBack({ tracks }: { tracks: StudentTrack[] }) {
  const due = tracks.filter((t) => t.extras.recallDue > 0 && t.status !== "paused" && t.learn?.step !== "lessons" && !t.extras.examToday && !(t.extras.type === "fast_learner" && t.status === "goal_reached"));
  if (!due.length) return null;
  return (
    <section aria-label="From earlier lessons" className="card mb-6">
      <h2 className="text-lg">A few minutes from memory first</h2>
      <ul className="mt-1">
        {due.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4">
            <span>{t.name}</span>
            <MissedLink trackId={t.id} trackName={t.name} count={t.extras.recallDue} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function FirstDay({ suggestion: t, w, deck }: { suggestion: StudentTrack; w: Words; deck: DeckCount | undefined }) {
  return (
    <div className="grid max-w-[900px] gap-5 md:grid-cols-[1.2fr_1fr]">
      <section className="card relative overflow-hidden">
        <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
        <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
        <p className="text-ink-muted">
          {w.firstTrackReady} Your first exam is ready: {t.exam?.questionCount ?? 10} questions, about 10 minutes.
        </p>
        <div className="mt-5">
          <Tags t={t} />
        </div>
        <p className="mt-3 text-sm text-ink-muted">{linesOf(t, openExam(t))?.line ?? examHeading(t)}</p>
        <h2 className="text-2xl">{t.name}</h2>
        <p className="mt-1 text-ink-muted">{linesOf(t, openExam(t))?.text ?? examLine(t)}</p>
        <div className="mt-5 flex max-w-[260px] flex-col gap-2.5">
          <StartLink t={t} primary />
          <PractiseButton trackId={t.id} trackName={t.name} deck={deck} className="h-[52px] w-full px-3 text-base" />
        </div>
      </section>
      <section className="card bg-transparent">
        <h2 className="text-lg">How it works</h2>
        <p className="mt-2 text-ink-muted">
          Each exam is built from your last result, with more questions on what you find hard. You earn points for every exam, and your practice activity
          builds up below as you go.
        </p>
      </section>
    </div>
  );
}

function Today({
  suggestions,
  completed,
  tracks,
  done,
  writingToday,
  learningToday,
  studentId,
  selfManaged,
  w,
  decks,
  ready,
  today,
}: {
  /** Finished Fast + Learner Tracks with a card still. */
  ready: StudentTrack[];
  today: string;
  decks: Map<string, DeckCount>;
  suggestions: StudentTrack[];
  /** Exams the learner has finished on owlrnd, all tracks. */
  completed: number;
  tracks: StudentTrack[];
  done: number;
  /** Milliseconds spent writing exams today, start to submit (owner, 2026-11-22). */
  writingToday: number;
  /** Milliseconds on lessons today (owner, 2027-01-01). */
  learningToday: number;
  studentId: string;
  selfManaged: boolean;
  w: Words;
}) {
  if (tracks.length === 0) {
    return (
      <section className="card max-w-xl">
        <h2 className="text-xl">No tracks yet</h2>
        <p className="mt-1 text-ink-muted">{w.noTracks}</p>
        {selfManaged && (
          <Link href="/tracks/setup" className="btn-primary mt-4 h-12 px-5">
            Set up your first track
          </Link>
        )}
      </section>
    );
  }
  // Test prep (owner, 2026-12-10) sits with the other exams, one card per track from its first round until the
  // learner marks it completed after full marks (owner, 2026-12-11).
  const preps = tracks.filter((t) => testPrepOnToday(t.testPrepState));
  // Learn first (owner, 2026-12-30): lessons to read before the next exam, always shown beside the suggestions.
  const lessons = tracks.filter((t) => t.status === "active" && t.learn?.step === "lessons");
  // Learner Tracks with today's good exam behind them (owner, 2027-01-02): the next one is for tomorrow.
  const doneToday = tracks.filter((t) => t.extras.doneToday);
  // The basics done (owner, 2027-01-01): Fast Track exams are one press away, not only on the tracks page.
  const basics = tracks.filter((t) => t.status === "active" && t.learn?.step === "basics_done");
  if (suggestions.length === 0 && preps.length === 0 && lessons.length === 0 && basics.length === 0 && doneToday.length === 0 && ready.length === 0) return <CaughtUp tracks={tracks} selfManaged={selfManaged} w={w} decks={decks} />;
  // One list, the most recently active track first (owner, 2026-12-10); the first card gets the filled button.
  const cards = byLastActive([
    ...suggestions.map((t) => ({ kind: "exam" as const, t, lastActiveAt: t.lastActiveAt })),
    ...preps.map((t) => ({ kind: "prep" as const, t, lastActiveAt: t.lastActiveAt })),
    ...lessons.map((t) => ({ kind: "learn" as const, t, lastActiveAt: t.lastActiveAt })),
    ...basics.map((t) => ({ kind: "basics" as const, t, lastActiveAt: t.lastActiveAt })),
    ...doneToday.map((t) => ({ kind: "done" as const, t, lastActiveAt: t.lastActiveAt })),
    ...ready.map((t) => ({ kind: "ready" as const, t, lastActiveAt: t.lastActiveAt })),
    ...tracks.filter((t) => t.preparing && !t.extras.doneToday).map((t) => ({ kind: "writing" as const, t, lastActiveAt: t.lastActiveAt })),
  ]);
  const first = cards.findIndex(
    (c) => c.kind === "exam" || c.kind === "learn" || c.kind === "basics" || (c.kind === "prep" && (c.t.testPrepPaper || (c.t.testPrepNext && !c.t.testPrepNext.failed) || c.t.testPrepState?.step === "full_marks")),
  );
  return (
    <section aria-labelledby="suggested">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="suggested" className="text-xl">
          Suggested practice exams
        </h2>
        {(completed > 0 || learningToday >= 60_000) && (
          <p className="flex items-center gap-1.5 text-[15px] font-semibold text-ink-muted">
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#2563EB" strokeWidth="2.6">
              <path d="M5 12.5l4.5 4.5L19 7.5" />
            </svg>
            {/* The total on owlrnd (owner, 2026-11-16), with today's count when there is one. */}
            {[
              completed > 0 && `${completed} ${completed === 1 ? "exam" : "exams"} completed`,
              done > 0 && `${done} today · ${formatDuration(writingToday)} writing`,
              learningToday >= 60_000 && `${formatDuration(learningToday)} learning${done > 0 ? "" : " today"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
      <ol className="grid gap-4 md:grid-cols-3">
        {cards.map(({ kind, t }, i) =>
          kind === "exam" ? (
            <li key={t.id} className="card relative flex flex-col overflow-hidden">
              <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
              <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
              <Tags t={t} />
              <p className="mt-4 text-sm text-ink-muted">{linesOf(t, openExam(t))?.line ?? examHeading(t)}</p>
              <h3 className="text-[21px] leading-snug">{t.name}</h3>
              <p className="mt-1 text-ink-muted">{linesOf(t, openExam(t))?.text ?? examLine(t)}</p>
              <ExpectedScore score={t.extras.expected} trackName={t.name} className="mt-3.5" />
              <div className="mt-auto flex flex-col gap-2.5 pt-5">
                <StartLink t={t} primary={i === first} />
                {t.extras.examToday && <MissedLink trackId={t.id} trackName={t.name} count={t.extras.recallDue} className="-my-1" />}
                <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="h-[52px] w-full px-3 text-base" />
              </div>
            </li>
          ) : kind === "learn" ? (
            <li key={`learn-${t.id}`} className="card relative flex flex-col overflow-hidden">
              <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
              <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
              <Tags t={t} />
              <p className="mt-4 text-sm text-ink-muted">{linesOf(t, null)!.line}</p>
              <h3 className="text-[21px] leading-snug">{t.name}</h3>
              <p className="mt-1 text-ink-muted">{linesOf(t, null)!.text}</p>
              <ExpectedScore score={t.extras.expected} trackName={t.name} className="mt-3.5" />
              <div className="mt-auto flex flex-col gap-2.5 pt-5">
                <LearnLink trackId={t.id} trackName={t.name} learn={t.learn!} planFirst={t.extras.planFirst} primary={i === first} className="h-[52px] w-full text-base" />
                <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="h-[52px] w-full px-3 text-base" />
              </div>
            </li>
          ) : kind === "basics" ? (
            <li key={`basics-${t.id}`} className="card relative flex flex-col overflow-hidden">
              <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
              <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
              <Tags t={t} />
              <p className="mt-4 text-sm text-ink-muted">Every part learned</p>
              <h3 className="text-[21px] leading-snug">{t.name}</h3>
              <p className="mt-1 text-ink-muted">Fast Track exams come next. Switch now, or wait until class has covered it.</p>
              <ExpectedScore score={t.extras.expected} trackName={t.name} className="mt-3.5" />
              <div className="mt-auto flex flex-col gap-2.5 pt-5">
                <SwitchToFastButton trackId={t.id} studentId={studentId} trackName={t.name} primary={i === first} className="h-[52px] w-full text-base" />
                <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="h-[52px] w-full px-3 text-base" />
              </div>
            </li>
          ) : kind === "done" ? (
            <li key={`done-${t.id}`} className="card relative flex flex-col overflow-hidden">
              <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
              <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
              <Tags t={t} />
              <p className="mt-4 text-sm text-ink-muted">{linesOf(t, openExam(t))!.line}</p>
              <h3 className="text-[21px] leading-snug">{t.name}</h3>
              <p className="mt-1 text-ink-muted">Next exam tomorrow, to see what has stayed.</p>
              <ExpectedScore score={t.extras.expected} trackName={t.name} className="mt-3.5" />
              <div className="mt-auto flex flex-col gap-2.5 pt-5">
                {t.exam && (
                  <StartExam trackId={t.id} examId={t.exam.id} planFirst={false} className="link flex min-h-touch items-center justify-center font-semibold" label={`${examButtonLabel(openExam(t)!)} now: ${t.name}`}>
                    {examButtonLabel(openExam(t)!)} now
                  </StartExam>
                )}
                <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="h-[52px] w-full px-3 text-base" />
              </div>
            </li>
          ) : kind === "ready" ? (
            <li key={`ready-${t.id}`} className="card relative flex flex-col overflow-hidden">
              <TrackEdge colorIndex={t.colorIndex} completion={1} />
              <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
              <Tags t={t} />
              <p className="mt-4 text-sm text-ink-muted">
                {t.goalRunLength} good {t.goalRunLength === 1 ? "exam" : "exams in a row"}
              </p>
              <h3 className="text-[21px] leading-snug">{t.name}</h3>
              <p className="mt-1 text-ink-muted">{coverageOf(t) === "all_mastered" ? "Every topic mastered. " : ""}{t.testDate && t.testDate >= today ? "Take a break before your exam." : "Well done!"}</p>
              <ExpectedScore score={t.extras.expected} trackName={t.name} className="mt-3.5" />
              <div className="mt-auto flex flex-col gap-2.5 pt-5">
                <MissedLink trackId={t.id} trackName={t.name} count={t.extras.recallDue} button className="h-[52px] w-full text-base" />
                <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="h-[52px] w-full px-3 text-base" />
                <Link href={`/tracks/${t.id}/test-prep`} className="link flex min-h-touch items-center justify-center font-semibold" aria-label={`Test prep: ${t.name}`}>
                  Test prep
                </Link>
              </div>
            </li>
          ) : kind === "prep" ? (
            <TestPrepCard key={`prep-${t.id}`} t={t} primary={i === first} selfManaged={selfManaged} />
          ) : (
            <li key={t.id} className="card relative flex flex-col overflow-hidden border-dashed">
              <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
              <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
              <Tags t={t} />
              <p className="mt-4 text-sm text-ink-muted">{t.learn?.step === "writing" ? partLine(t.learn) : `Exam ${t.examsTaken + 1} in this track`}</p>
              <h3 className="text-[21px] leading-snug">{t.name}</h3>
              <ExpectedScore score={t.extras.expected} trackName={t.name} className="mt-3.5" />
              <Preparing className="mt-auto pt-5" label={t.learn?.step === "writing" ? "Lessons being prepared" : "Exam being prepared"} note={t.learn?.step === "writing" ? "Usually ready within two minutes. They appear here by themselves." : "Usually ready within a minute. It appears here by itself."} hold={t.hold} viewer={selfManaged ? "holder" : "child"} />
            </li>
          ),
        )}
      </ol>
      <p className="mt-4 text-ink-muted">
        When you finish one, a new suggestion takes its place. Do as many as you like.
        {suggestions.some((t) => decks.get(t.id)?.practise) && " Flashcards are quick practice: no marks, no effect on your goal."}
      </p>
      {/* Active tracks with an exam waiting that got no card (owner, 2026-12-29). */}
      {tracks.filter((t) => t.status === "active" && t.exam).length > suggestions.length && (
        <Link href="/tracks" className="link mt-1 inline-flex min-h-touch items-center font-semibold">
          See all tracks
        </Link>
      )}
    </section>
  );
}

/**
 * A track's test prep on Today, tinted in the track's colour (owner, 2026-12-10) so it reads apart from the track's
 * exams. It stays from the first round until the learner marks it completed after full marks (owner, 2026-12-11): a
 * round to take, being written or marked, the next one to ask for (its button writes it, as on the test prep page),
 * or full marks with "Mark as completed". Once a mock test reaches the goal it takes the certificate look.
 */
function TestPrepCard({ t, primary, selfManaged }: { t: StudentTrack; primary: boolean; selfManaged: boolean }) {
  const state = t.testPrepState!;
  const paper = t.testPrepPaper;
  const next = !paper && !t.testPrepWriting ? t.testPrepNext : null;
  const round = paper?.round ?? t.testPrepWriting?.round ?? next?.round ?? state.round;
  const mock = (paper?.kind ?? t.testPrepWriting?.kind ?? next?.kind ?? state.kind) === "mock";
  // "round 3" or "the mock test", in buttons and labels.
  const name = mock ? "mock test" : `round ${round}`;
  const Name = mock ? "Mock test" : `Round ${round}`;
  const button = `${primary ? "btn-primary" : "btn-outline border-brand bg-card text-brand"} h-[52px] w-full text-base`;
  const waiting = !paper && !next && state.step !== "full_marks";
  // Mark as completed at any stage (owner, 2026-12-11), e.g. once the real test is over: a quiet link under the
  // page link, so it never competes with the round's button. After full marks it is the card's button instead.
  const markDone = (
    <form action={closeTestPrep.bind(null, t.id, state.prepId)} className="-mt-1.5 flex justify-center">
      <button className="flex min-h-touch items-center text-[15px] text-ink-muted underline underline-offset-2 hover:text-ink" aria-label={`Mark test prep as completed: ${t.name}`}>
        Mark as completed
      </button>
    </form>
  );
  const pageLink = (
    <>
      <Link href={`/tracks/${t.id}/test-prep`} className="link flex min-h-touch items-center justify-center font-semibold" aria-label={`Test prep page: ${t.name}`}>
        Rounds and Before your test
      </Link>
      {/* Not while a round is being written, taken or marked (owner, 2026-12-11): only between rounds. */}
      {state.step !== "full_marks" && paper?.status !== "in_progress" && markDone}
    </>
  );
  return (
    <li
      className={`card relative flex flex-col overflow-hidden ${waiting ? "border-dashed" : ""} ${t.testPrepReady ? "card-ready" : ""}`}
      // Colour only, so the certificate stripes (a background image) lie over the tint.
      style={{ backgroundColor: trackTint(t.colorIndex) }}
    >
      <TrackEdge colorIndex={t.colorIndex} completion={completionOf(t)} />
      <TrackBanner name={t.name} colorIndex={t.colorIndex} cover={t.cover} />
      {t.testPrepReady && <ReadyStamp score={t.testPrepReady.score} />}
      <p className="text-sm text-ink-muted">{testPrepLabel(round, mock ? "mock" : "practice")}</p>
      <h3 className="text-[21px] leading-snug">{t.name}</h3>
      {paper ? (
        <>
          <p className="mb-5 mt-1 text-ink-muted">
            {paper.questionCount} {paper.questionCount === 1 ? "question" : "questions"} · {mock ? "all your topics, like the real test" : round === 1 ? "your hardest topics" : "topics not cleared yet"}
          </p>
          <div className="mt-auto flex flex-col gap-2.5">
            <ExamLink href={`/exam/${paper.id}`} className={button} aria-label={`${paper.status === "in_progress" ? "Continue" : "Start"} test prep ${name}: ${t.name}`}>
              {paper.status === "in_progress" ? `Continue ${name}` : `Start ${name}`}
            </ExamLink>
            {pageLink}
          </div>
        </>
      ) : next ? (
        <>
          <p className="mb-5 mt-1 text-ink-muted">
            {next.failed
              ? `${Name} couldn't be written`
              : mock
                ? "all your topics, like the real test"
                : `${next.notCleared} ${next.notCleared === 1 ? "topic" : "topics"} not cleared yet`}
          </p>
          <div className="mt-auto flex flex-col gap-2.5">
            <form action={(next.failed ? retryTestPrep : startNextRound).bind(null, t.id, next.prepId)}>
              <button className={button} aria-label={`${next.failed ? "Try again" : "Start"} test prep ${name}: ${t.name}`}>
                {next.failed ? "Try again" : `Start ${name}`}
              </button>
            </form>
            {pageLink}
          </div>
        </>
      ) : state.step === "full_marks" ? (
        <>
          <p className="mb-5 mt-1 text-ink-muted">Full marks on the mock test. You&apos;re ready for your test!</p>
          <div className="mt-auto flex flex-col gap-2.5">
            <form action={closeTestPrep.bind(null, t.id, state.prepId)}>
              <button className={button} aria-label={`Mark test prep as completed: ${t.name}`}>
                Mark as completed
              </button>
            </form>
            {pageLink}
          </div>
        </>
      ) : (
        <div className="mt-auto flex flex-col gap-2.5 pt-5">
          {t.testPrepWriting ? (
            <Preparing label={`${Name} being prepared`} note="Usually ready within a minute. It appears here by itself." hold={t.testPrepWriting.hold} viewer={selfManaged ? "holder" : "child"} />
          ) : (
            <Preparing label={`${Name} being marked`} note="Usually within a minute. Your mark appears here by itself." hold={null} viewer={selfManaged ? "holder" : "child"} />
          )}
        </div>
      )}
    </li>
  );
}

const statusOf = (t: StudentTrack, w: Words) =>
  t.status === "paused" ? w.paused : t.status === "goal_reached" ? "Goal reached" : t.learn?.step === "basics_done" ? "Basics done · Fast Track exams next" : t.exam ? "Exam ready" : t.hold ? "Your next exam is on hold" : "Your next exam is being prepared";

function CaughtUp({ tracks, selfManaged, w, decks }: { tracks: StudentTrack[]; selfManaged: boolean; w: Words; decks: Map<string, DeckCount> }) {
  // A new track whose first exam isn't written yet: say so, rather than "all caught up".
  const firstWriting = tracks.find((t) => t.preparing && t.examsTaken === 0);
  // Goal-reached tracks are listed under Completed instead (owner, 2026-11-25).
  const running = tracks.filter((t) => t.status !== "goal_reached");
  return (
    <section className="grid max-w-[900px] gap-5 md:grid-cols-[1.2fr_1fr]">
      <div className="card overflow-hidden">
        {firstWriting ? (
          <>
            <TrackBanner name={firstWriting.name} colorIndex={firstWriting.colorIndex} cover={firstWriting.cover} />
            <h2 className="text-2xl">Your first exam is {firstWriting.hold ? "on hold" : "being prepared"}</h2>
            <Preparing
              className="mt-3"
              label={firstWriting.name}
              note="It usually takes under a minute. This page updates by itself when it's ready."
              hold={firstWriting.hold}
              viewer={selfManaged ? "holder" : "child"}
            />
          </>
        ) : (
          <>
            <h2 className="text-2xl">You are all caught up</h2>
            <p className="mt-2 text-ink-muted">
              There are no exams to suggest right now.{" "}
              {tracks.some((t) => t.status !== "active") ? w.caughtUp : "Your next exam will appear here when it is ready."}
            </p>
          </>
        )}
        {/* sm-3g: the learner can act on it straight away. */}
        {selfManaged && (
          <div className="mt-4 flex flex-wrap gap-3">
            <Link href="/tracks" className="btn-outline h-11 px-4">
              Your tracks
            </Link>
            <Link href="/tracks/new" className="btn-primary h-11 px-4">
              New track
            </Link>
          </div>
        )}
      </div>
      {running.length > 0 && (
        <div className="card bg-transparent">
          <h2 className="mb-3 text-lg">Your tracks</h2>
          <ul className="divide-y divide-line">
            {running.map((t) => (
              <li key={t.id} className="py-2.5">
                {t.preparing ? (
                  <Preparing label={t.name} note="Exam being prepared…" hold={t.hold} viewer={selfManaged ? "holder" : "child"} />
                ) : (
                  <>
                    <p className="font-semibold">{t.name}</p>
                    <p className="text-sm text-ink-muted">{statusOf(t, w)}</p>
                  </>
                )}
                {/* Nothing to take, but the deck can still be practised (fc-5: also on finished tracks). */}
                <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="mt-2 h-11 px-4 text-[15px]" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Past exams to list at most (newest first); far more than a learner takes in a term. */
const PAST_EXAMS_LIMIT = 300;

// 3d: every exam the learner has finished, newest first, optionally one track's, each with its result and marked
// paper (owner, 2026-11-18: learners look back at how each exam was marked).
async function PastExams({ studentId, tracks, trackId, tz }: { studentId: string; tracks: StudentTrack[]; trackId?: string; tz: string }) {
  const recent = await recentExams(studentId, PAST_EXAMS_LIMIT, trackId);
  const writingTimes = new Map((await examSpans(studentId, recent.map((r) => r.id))).map((s) => [s.id!, examWritingTime(s)]));
  const lines = await examTopicLines(recent.filter((r) => r.status === "marked").map((r) => r.id));
  const chip = (active: boolean) =>
    `flex min-h-touch items-center rounded border px-3 text-[15px] font-semibold ${active ? "border-brand bg-brand text-white" : "border-line bg-card text-ink hover:border-brand"}`;
  return (
    <>
      {tracks.length > 1 && (
        <nav aria-label="Show exams from" className="mb-5 mt-8 flex flex-wrap gap-2">
          <Link href="/today?tab=recent" className={chip(!trackId)} aria-current={!trackId ? "page" : undefined}>
            All tracks
          </Link>
          {tracks.map((t) => (
            <Link key={t.id} href={`/today?tab=recent&track=${t.id}`} className={chip(trackId === t.id)} aria-current={trackId === t.id ? "page" : undefined}>
              {t.name}
            </Link>
          ))}
        </nav>
      )}
      <Recent recent={recent} tz={tz} lines={lines} writingTimes={writingTimes} />
    </>
  );
}

function Recent({ recent, tz, lines, writingTimes }: { recent: RecentExam[]; tz: string; lines: Map<string, { strong: string[]; needsWork: string[] }>; writingTimes: Map<string, number> }) {
  if (!recent.length) return <p className="mt-8 text-ink-muted">Exams you finish show here.</p>;
  const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: tz }).format(d).replace(",", "");
  const todayLabel = day(new Date());
  const groups = new Map<string, RecentExam[]>();
  for (const r of recent) groups.set(day(r.submittedAt), [...(groups.get(day(r.submittedAt)) ?? []), r]);
  // Time spent writing the day's listed exams, start to submit, idle gaps capped (owner, 2026-11-22, 2026-11-24).
  const writing = (rows: RecentExam[]) => rows.reduce((a, r) => a + (writingTimes.get(r.id) ?? 0), 0);
  return (
    <section aria-labelledby="recent-h">
      <h2 id="recent-h" className="mb-4 text-xl">
        Your past exams
      </h2>
      <p className="-mt-2 mb-4 text-ink-muted">Open any exam to see its result, or the marked paper with every answer and why.</p>
      <div className="flex flex-col gap-6">
        {[...groups].map(([label, rows]) => (
          <div key={label}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-ink-muted">{label === todayLabel ? `Today · ${label}` : label}</h3>
              {rows.some((r) => r.startedAt) && (
                <p className="text-sm text-ink-muted">
                  {rows.length} {rows.length === 1 ? "exam" : "exams"} · {formatDuration(writing(rows))} writing
                </p>
              )}
            </div>
            <ul className="divide-y divide-line rounded border border-line bg-card">
              {rows.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-4">
                  <TrackMark name={r.trackName} colorIndex={r.colorIndex} cover={r.cover} />
                  <span className={`w-[70px] shrink-0 text-xl font-semibold ${r.score === null ? "text-ink-muted" : ""}`}>{r.score === null ? "—" : `${r.score} / 10`}</span>
                  <span className="min-w-0 flex-1">
                    <span className="mb-1 flex flex-wrap items-center gap-2">
                      {r.overallNumber && <span className="text-sm font-semibold text-ink-muted">Your exam {r.overallNumber}</span>}
                    </span>
                    <span className="font-semibold">{r.trackName}</span> <span className="text-ink-muted">· {examLabel(r)}</span>
                    {lines.get(r.id) && (
                      <span className="block text-sm text-ink-muted">
                        {lines.get(r.id)!.strong.length > 0 && (
                          <>
                            Right: <span className="text-ink">{lines.get(r.id)!.strong.map(inSentence).join(", ")}</span>
                            {lines.get(r.id)!.needsWork.length > 0 && " · "}
                          </>
                        )}
                        {lines.get(r.id)!.needsWork.length > 0 && (
                          <>
                            Missed: <span className="text-ink">{lines.get(r.id)!.needsWork.map(inSentence).join(", ")}</span>
                          </>
                        )}
                      </span>
                    )}
                  </span>
                  {r.status === "marked" ? (
                    <span className="flex items-center gap-4">
                      <Link href={`/exam/${r.id}/result`} className="link flex min-h-touch items-center text-sm font-semibold" aria-label={`Result of ${r.trackName}, ${examLabel(r).toLowerCase()}`}>
                        Result
                      </Link>
                      <a
                        href={`/exam/${r.id}/marked?from=past`}
                        className="link flex min-h-touch items-center text-sm font-semibold"
                        aria-label={`Marked paper of ${r.trackName}, ${examLabel(r).toLowerCase()}`}
                      >
                        Marked paper
                      </a>
                    </span>
                  ) : (
                    <span className="text-sm text-ink-muted">Marking…</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

function AllTracks({ tracks, w, decks }: { tracks: StudentTrack[]; w: Words; decks: Map<string, DeckCount> }) {
  const ready = tracks.filter((t) => t.status === "active" && t.exam);
  // Goal-reached tracks move to Completed at the bottom (owner, 2026-11-25).
  const running = tracks.filter((t) => t.status !== "goal_reached");
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="ready-h">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="ready-h" className="text-xl">
            Exams ready to take
          </h2>
          <span className="text-sm text-ink-muted">
            in {ready.length} {ready.length === 1 ? "track" : "tracks"}
          </span>
        </div>
        {ready.length ? (
          <ul className="divide-y divide-line rounded border border-line bg-card">
            {ready.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                <span className="flex-1">
                  <span className="font-semibold">{t.name}</span>
                  <span className="block text-sm text-ink-muted">
                    Exam {t.exam!.number}
                    {t.testDate ? ` · ${t.testLabel ?? "test"} on ${formatTestDate(t.testDate)}` : ""}
                  </span>
                </span>
                {t.piece ? (
                  <PieceButton pieceId={t.piece.pieceId} className="px-6" ariaLabel={`The missing piece: ${t.name}`} />
                ) : (
                <StartExam trackId={t.id} examId={t.exam!.id} planFirst={t.extras.planFirst} className="btn-outline border-brand px-6 text-brand" label={`${examButtonLabel(openExam(t)!)}: ${t.name}`}>
                  {examButtonLabel(openExam(t)!)}
                </StartExam>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted">No exams waiting right now.</p>
        )}
      </section>

      <section aria-labelledby="work-h">
        <h2 id="work-h" className="mb-3 text-xl">
          Needs work
        </h2>
        {running.some((t) => t.topics.some((x) => x.strength === "needs_work")) ? (
          <ul className="divide-y divide-line rounded border border-line bg-card">
            {running.flatMap((t) =>
              t.topics
                .filter((x) => x.strength === "needs_work")
                .map((x) => (
                  <li key={`${t.id}-${x.id}`} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                    <span className="font-semibold">{x.name}</span>
                    <span className="text-sm text-ink-muted">{t.name}</span>
                  </li>
                )),
            )}
          </ul>
        ) : (
          <p className="text-ink-muted">Topics that need more practice show here after your first marked exam.</p>
        )}
      </section>

      <section aria-labelledby="tracks-h">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="tracks-h" className="text-xl">
            Your tracks
          </h2>
          <Link href="/tracks" className="link text-sm font-semibold">
            See all {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
          </Link>
        </div>
        {running.length > 0 ? (
          <ul className="grid gap-4 md:grid-cols-2">
            {running.map((t) => (
              <li key={t.id}>
                <Link href="/tracks" className="card block hover:border-brand">
                  <span className="block font-semibold">{t.name}</span>
                  <span className="mb-3 block text-sm text-ink-muted">
                    {t.status === "paused"
                      ? w.paused
                      : `${t.examsTaken} ${t.examsTaken === 1 ? "exam" : "exams"}${t.scores.length ? ` · last score ${t.scores[t.scores.length - 1]} / 10` : ""}`}
                    {decks.get(t.id)?.due ? ` · ${decks.get(t.id)!.due} ${decks.get(t.id)!.due === 1 ? "flashcard" : "flashcards"} to practise` : ""}
                  </span>
                  <TopicStrength topics={t.topics} compact mastery={coverageOf(t) === "all_mastered"} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-muted">Every track has reached its goal.</p>
        )}
      </section>

      <Completed tracks={tracks} decks={decks} className="" />
    </div>
  );
}

/**
 * Tracks that reached their goal, below the exams (owner, 2026-11-25). They stop until topics are added.
 * The most recently active first, test prep rounds included (owner, 2026-12-11), as on Today's cards.
 */
function Completed({ tracks, decks, className = "mt-8" }: { tracks: StudentTrack[]; decks: Map<string, DeckCount>; className?: string }) {
  const done = byLastActive(tracks.filter((t) => t.status === "goal_reached"));
  if (done.length === 0) return null;
  return (
    <section aria-labelledby="completed-h" className={className}>
      <h2 id="completed-h" className="mb-3 text-xl">
        Completed
      </h2>
      <ul className="divide-y divide-line rounded border border-line bg-card">
        {done.map((t) => (
          <li
            key={t.id}
            className={`relative flex flex-wrap items-center gap-x-5 gap-y-2 overflow-hidden py-3 pl-6 pr-5 ${t.testPrepReady ? "card-ready" : ""}`}
            // Colour only, so a ready row's certificate stripes (a background image) still show over the tint.
            style={testPrepGoing(t.testPrepState) ? { backgroundColor: trackTint(t.colorIndex) } : undefined}
          >
            {/* The track's colour on the left, as on its exam cards, so rows are told apart at a glance. */}
            <TrackEdge colorIndex={t.colorIndex} completion={1} />
            <span className="flex-1">
              <span className="font-semibold">{t.name}</span>
              {t.testPrepReady && <span className="ml-2 whitespace-nowrap rounded border-[1.5px] border-brand bg-card px-1.5 py-0.5 text-[13px] font-semibold text-brand">Ready for your test · {t.testPrepReady.score}/10</span>}
              <span className="block text-sm text-ink-muted">
                Goal reached · {t.examsTaken} {t.examsTaken === 1 ? "exam" : "exams"}
                {t.scores.length ? ` · last score ${t.scores[t.scores.length - 1]} / 10` : ""}
              </span>
              {testPrepStatus(t.testPrepState) && (
                <span className={`block text-sm ${testPrepGoing(t.testPrepState) ? "font-semibold text-ink" : "text-ink-muted"}`}>{testPrepStatus(t.testPrepState)}</span>
              )}
            </span>
            {t.examsTaken > 0 && (
              <Link href={`/today?tab=recent&track=${t.id}`} className="link flex min-h-touch items-center text-sm font-semibold" aria-label={`Past exams in ${t.name}`}>
                Past exams
              </Link>
            )}
            <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} className="h-11 px-4 text-[15px]" />
            <TestPrepButton trackId={t.id} trackName={t.name} label={testPrepButtonLabel(t.testPrepState)} className="h-11 px-4 text-[15px]" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** How far a track is towards its goal, for the card's left edge. */
const completionOf = (t: StudentTrack) =>
  trackCompletion({ progress: t.goalProgress, runLength: t.goalRunLength, topics: t.topics, reached: t.status === "goal_reached" }, coverageOf(t));
