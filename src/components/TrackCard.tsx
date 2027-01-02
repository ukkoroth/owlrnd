import { UnlockExamButton } from "./learn/LearnActions";
import { LearnLink } from "./learn/LearnBox";
import { ExpectedScore } from "./tracks/ExpectedScore";
import { MissedLink } from "./tracks/MissedLink";
import { StartExam } from "./tracks/StartExam";
import { linesOf, TrackProgress } from "./tracks/TrackProgress";
import { SwitchToFastButton, TypePicker } from "./tracks/TypePicker";
import { StateTag, TypeTag } from "./tracks/TypeTag";
import { PieceButton } from "@/components/missingPiece/PieceButton";
import { trackDays, trackDaysLabel, trackStatusLine } from "@/domain/tracks";
import { examButtonLabel } from "@/domain/endGame";
import { NeedsWork, ScoreBars, TopicStrength } from "./TrackBars";
import type { TrackSummary } from "@/server/tracks";
import Link from "next/link";
import { pauseTrack, resumeTrack, retryExam } from "@/app/_actions/tracks";
import { ArchiveButton } from "./ArchiveButton";
import { TrackEdge, TrackTag } from "./TrackTag";
import { coverageOf, trackCompletion } from "@/domain/goals";
import { newTrackHref, trackHref, trackWords, updateHref, type TrackAudience } from "@/domain/trackView";
import type { DeckCount } from "@/server/flashcards";
import { DeckLine, PractiseButton } from "./flashcards/Practise";
import { cardsLine } from "@/domain/flashcards";
import { Preparing } from "./Preparing";
import { TestPrepButton } from "./testPrep/TestPrepButton";
import { ReadyLine, ReadyStamp } from "./testPrep/Ready";
import { testPrepButtonLabel, testPrepGoing, testPrepStatus } from "@/domain/testPrep";

/**
 * A track on the parent's tracks page (2g) or the learner's Your tracks (sm-4.1a). A self-managed learner also gets
 * "Start exam N" when an exam is ready, since they practise and manage on the same page.
 */
export function TrackCard({
  track: t,
  highlight,
  audience,
  timeZone,
  deck,
  cardsActivity,
}: {
  track: TrackSummary;
  highlight?: boolean;
  audience: TrackAudience;
  timeZone: string;
  /** The track's flashcards (0.3, fc-5): a learner practising here gets the deck line, Practise and Flashcards. */
  deck?: DeckCount;
  /** The parent's line (fc-7): the child's flashcard practice on this track, no card content. */
  cardsActivity?: { sessionsWeek: number; known: number; total: number };
}) {
  const runLength = t.goalRunLength ?? 3;
  const reached = t.status === "goal_reached";
  const flashcards = audience.kind === "learner" && deck && (t.status === "active" || t.status === "goal_reached");
  const start = audience.kind === "learner" && t.readyExam && t.status === "active";
  const practise = flashcards && deck.practise;
  // Learn first (owner, 2026-12-30).
  const lessons = audience.kind === "learner" && t.status === "active" && t.learn?.step === "lessons";
  const basicsDone = audience.kind === "learner" && t.status === "active" && t.learn?.step === "basics_done";
  const noExamYet = t.learn?.step === "lessons" || t.learn?.step === "basics_done";
  const missed = audience.kind === "learner" && (t.status === "active" || t.status === "goal_reached") && t.learn?.step !== "lessons" ? t.extras.recallDue : 0;
  const stands = t.status === "active" && t.extras.type === "fast_learner" ? linesOf(t, t.readyExam)?.line : null;
  const childName = audience.kind === "parent" ? audience.studentName : undefined;
  // Test prep (owner, 2026-12-10): a learner's finished track, started only by pressing it.
  const testPrep = audience.kind === "learner" && t.status === "goal_reached";
  const actions = start || practise || testPrep || lessons || basicsDone || missed > 0;
  const ready = t.status === "goal_reached" ? t.testPrepReady : null;
  // The next exam is being written in the background (owner, 2026-11-16: show it's on its way).
  const preparing = t.status === "active" && !t.readyExam && !noExamYet && t.nextExam !== "failed";
  // From the first exam to the goal (or today, while going); the clock stops when the goal is reached.
  const days = trackDaysLabel(trackDays({ firstExamAt: t.firstExamAt, goalReachedAt: reached ? t.goalReachedAt : null }, timeZone), reached);
  const next = t.examsTaken === 0 ? "first exam" : "next exam";
  const examBox = noExamYet
    ? t.learn!.step === "lessons"
      ? "Lessons are ready · the exam follows"
      : "Basics done · Fast Track exams next"
    : t.nextExam === "failed"
      ? `The ${t.learn?.step === "writing" ? "lessons" : next} couldn't be written`
      : t.examReady
        ? `${t.examsTaken === 0 ? "No exams taken yet · " : ""}${next} is ready`
        : t.status === "active"
          ? `${t.examsTaken === 0 ? "No exams taken yet · " : ""}writing the ${next}…`
          : "";

  return (
    <article
      className={`card relative flex flex-col overflow-hidden ${highlight || t.status === "goal_reached" ? "border-2 border-brand" : ""} ${ready ? "card-ready" : ""}`}
      aria-labelledby={`track-${t.id}`}
    >
      <TrackEdge colorIndex={t.colorIndex} completion={trackCompletion({ progress: t.goalProgress, runLength, topics: t.topics, reached: t.status === "goal_reached" }, coverageOf(t))} />
      {ready && <ReadyStamp score={ready.score} />}
      <div className={`mb-2 flex flex-wrap items-center gap-2 ${ready ? "pr-16" : ""}`}>
        <TrackTag name={t.name ?? ""} colorIndex={t.colorIndex} />
        {t.sampleKey && <span className="rounded border border-line-input px-2 py-0.5 text-[13px] font-semibold leading-5 text-ink-muted">Sample</span>}
        {t.extras.doneToday && <StateTag tone="good">Done for today</StateTag>}
        {t.extras.examToday && <StateTag tone="note">Exam today</StateTag>}
        {reached && t.extras.type === "fast_learner" && <StateTag tone="good">Ready</StateTag>}
      </div>
      <p className={`text-sm ${t.status === "goal_reached" ? "font-semibold text-brand" : "text-ink-muted"} ${ready ? "pr-16" : ""}`}>
        {t.status === "goal_reached" && t.goalReachedAt
          ? `Goal reached on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(t.goalReachedAt)} · stopped`
          : trackStatusLine({ status: t.status, examsTaken: t.examsTaken, testDate: t.testDate, testLabel: t.testLabel })}
        {days && ` · ${days}`}
      </p>
      <h2 id={`track-${t.id}`} className={`text-[22px] leading-snug ${ready ? "pr-16" : ""}`}>
        {t.name}
      </h2>
      <ExpectedScore score={t.extras.expected} trackName={t.name ?? ""} className="mt-3" />

      {t.scores.length > 0 && (
        <div className="mt-4 flex items-end justify-between gap-4">
          <ScoreBars scores={t.scores} />
          <span className="text-sm text-ink-muted">
            {t.examsTaken} {t.examsTaken === 1 ? "exam" : "exams"} taken{examBox && !preparing ? ` · ${examBox.replace(/^./, (c) => c.toLowerCase())}` : ""}
          </span>
        </div>
      )}
      {preparing && t.scores.length > 0 && <Preparing className="mt-4" label={t.learn?.step === "writing" ? "Lessons being prepared…" : `Exam ${t.examsTaken + 1} being prepared…`} note="Usually ready within a minute or two." hold={t.nextExamHold} viewer="holder" />}
      <div className={`mt-4 flex min-h-[66px] flex-col items-center justify-center gap-2 rounded border border-dashed border-line-input px-4 py-3 text-center text-[15px] text-ink-muted ${t.scores.length && !(t.learn && t.nextExam === "failed") ? "hidden" : ""}`}>
        {preparing ? (
          <Preparing
            className="w-full text-left"
            label={t.learn?.step === "writing" ? "Lessons being prepared…" : `${t.examsTaken === 0 ? "First exam" : `Exam ${t.examsTaken + 1}`} being prepared…`}
            note="Usually under a minute."
            hold={t.nextExamHold}
            viewer="holder"
          />
        ) : (
          examBox
        )}
        {t.nextExam === "failed" && (
          <form action={retryExam.bind(null, t.id, t.studentId)}>
            <button className="link min-h-touch font-semibold">Try again</button>
          </form>
        )}
      </div>

      <div className="mt-5">
        <TopicStrength topics={t.topics} mastery={coverageOf(t) === "all_mastered"} />
      </div>
      <div className="mt-3">
        <NeedsWork topics={t.topics} />
      </div>

      {t.goalThreshold && (
        <div className="mt-4">
          <TrackProgress track={t} nextExam={t.readyExam} />
          {stands && !t.learn?.weak && <p className="mt-3 text-sm text-ink-muted">{stands}</p>}
        </div>
      )}

      {ready && <ReadyLine ready={ready} timeZone={timeZone} parent={audience.kind === "parent"} className="mt-4" />}
      {t.status === "goal_reached" && testPrepStatus(t.testPrepState) && (
        <p className={`mt-4 rounded bg-page px-3.5 py-3 text-sm ${testPrepGoing(t.testPrepState) ? "font-semibold" : "text-ink-muted"}`}>{testPrepStatus(t.testPrepState)}</p>
      )}
      {flashcards && <DeckLine deck={deck} timeZone={timeZone} reached={t.status === "goal_reached"} />}
      {audience.kind === "parent" && cardsActivity && cardsActivity.total > 0 && (
        <p className="mt-4 rounded bg-page px-3.5 py-3 text-sm">
          <strong>Flashcards</strong> · {cardsLine(cardsActivity.sessionsWeek, cardsActivity.known, cardsActivity.total)}
        </p>
      )}

      {actions && (
        <div className="mt-5 flex flex-col gap-2.5 border-t border-line pt-4">
          {testPrep && <TestPrepButton trackId={t.id} trackName={t.name ?? ""} label={testPrepButtonLabel(t.testPrepState)} className="h-12 px-5" />}
          {lessons && <LearnLink trackId={t.id} trackName={t.name ?? ""} learn={t.learn!} from="tracks" planFirst={t.extras.planFirst} className="h-12 px-5" />}
          {basicsDone && <SwitchToFastButton trackId={t.id} studentId={t.studentId} trackName={t.name ?? ""} />}
          {start && t.readyExam?.pieceId && <PieceButton pieceId={t.readyExam.pieceId} from="tracks" className="h-12 px-5" ariaLabel={`The missing piece: ${t.name}`} />}
          {start && t.readyExam && !t.readyExam.pieceId && (
            <StartExam trackId={t.id} examId={t.readyExam.id} planFirst={t.extras.planFirst} from="tracks" className={t.extras.doneToday ? "link flex min-h-touch items-center justify-center font-semibold" : "btn-primary h-12 px-5"} label={`${examButtonLabel(t.readyExam)}${t.extras.doneToday ? " now" : ""} in ${t.name}`}>
              {examButtonLabel(t.readyExam)}
              {t.extras.doneToday && " now"}
            </StartExam>
          )}
          <MissedLink trackId={t.id} trackName={t.name ?? ""} count={missed} button={reached} className={reached ? "h-12 px-5" : ""} />
          <PractiseButton trackId={t.id} trackName={t.name ?? ""} deck={deck} from="tracks" className="h-12 px-5" />
        </div>
      )}

      <div className={actions ? "mt-3" : "mt-5 border-t border-line pt-4"}>
        {t.extras.switchable ? <TypePicker trackId={t.id} studentId={t.studentId} trackName={t.name ?? ""} type={t.extras.type} topics={t.topics.filter((x) => !x.revisionOnly).length} childName={childName} /> : <TypeTag type={t.extras.type} />}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-0">
        {t.status === "goal_reached" ? (
          <>
            {t.sampleKey ? (
              // A sample track can't take topics or material (its questions are written in advance).
              <Link href={newTrackHref(audience)} className="btn-primary">
                Create your own track
              </Link>
            ) : (
              <Link href={updateHref(audience, t.id)} className="btn-primary">
                Add topics to continue
              </Link>
            )}
            {flashcards && deck.total > 0 && <FlashcardsLink id={t.id} name={t.name} />}
            <ArchiveButton trackId={t.id} studentId={t.studentId} trackName={t.name ?? ""} question={trackWords(audience).archiveQuestion} />
          </>
        ) : (
          <>
            {t.examsTaken > 0 && (
              <Link href={trackHref(audience, t.id)} className="link flex min-h-touch items-center font-semibold" aria-label={`Exam history of ${t.name}`}>
                Exam history
              </Link>
            )}
            {flashcards && deck.total > 0 && <FlashcardsLink id={t.id} name={t.name} />}
            {t.status !== "archived" && !t.sampleKey && (
              <Link href={updateHref(audience, t.id)} className="link flex min-h-touch items-center font-semibold" aria-label={`Add material to ${t.name}`}>
                Add material
              </Link>
            )}
            {t.status === "active" && childName && t.learn?.step === "lessons" && <UnlockExamButton trackId={t.id} studentId={t.studentId} trackName={t.name ?? ""} childName={childName} />}
            {t.status === "active" && (
              <form action={pauseTrack.bind(null, t.id, t.studentId)}>
                <button className="link min-h-touch font-semibold no-underline hover:underline" aria-label={`Pause ${t.name}`}>
                  Pause
                </button>
              </form>
            )}
            {t.status === "paused" && (
              <form action={resumeTrack.bind(null, t.id, t.studentId)}>
                <button className="link min-h-touch font-semibold no-underline hover:underline" aria-label={`Resume ${t.name}`}>
                  Resume
                </button>
              </form>
            )}
            {(t.status === "active" || t.status === "paused") && (
              <ArchiveButton trackId={t.id} studentId={t.studentId} trackName={t.name ?? ""} question={trackWords(audience).archiveQuestion} examOpen={!!t.readyExam} />
            )}
          </>
        )}
      </div>
    </article>
  );
}

/** To the deck (fc-6). */
function FlashcardsLink({ id, name }: { id: string; name: string | null }) {
  return (
    <Link href={`/tracks/${id}/flashcards`} className="link flex min-h-touch items-center font-semibold" aria-label={`See all flashcards in ${name}`}>
      See all flashcards
    </Link>
  );
}
