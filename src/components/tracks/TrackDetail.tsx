import Link from "next/link";
import type { ReactNode } from "react";
import { pauseTrack, resumeTrack, retryExam } from "@/app/_actions/tracks";
import { ArchiveButton, DeleteTrackButton, RestoreButton } from "@/components/ArchiveButton";
import { DeckLine, PractiseButton } from "@/components/flashcards/Practise";
import { UnlockExamButton } from "@/components/learn/LearnActions";
import { PieceNote } from "@/components/missingPiece/PieceButton";
import { Preparing } from "@/components/Preparing";
import { ReadyLine } from "@/components/testPrep/Ready";
import { ScoreBars, stateWords } from "@/components/TrackBars";
import { formatDuration } from "@/domain/activity";
import { inSentence } from "@/domain/examMix";
import { cardsLine } from "@/domain/flashcards";
import { coverageOf } from "@/domain/goals";
import { examLabel, testPrepOnToday, testPrepStatus } from "@/domain/testPrep";
import { trackTile } from "@/domain/trackTile";
import { formatTestDate } from "@/domain/tracks";
import { markedPaperHref, newTrackHref, trackWords, tracksHref, updateHref, type TrackAudience } from "@/domain/trackView";
import type { StudentTrack } from "@/server/exams";
import type { DeckCount } from "@/server/flashcards";
import { ExpectedScore } from "./ExpectedScore";
import { MissedLink } from "./MissedLink";
import { RestartButton } from "./RestartButton";
import { QuestionModeForm } from "./QuestionModeForm";
import { linesOf, TrackProgress } from "./TrackProgress";
import { TrackTop } from "./TrackPicture";
import { MarkPrepDone, TrackAction } from "./TrackTile";
import { TypePicker } from "./TypePicker";
import { TypeTag } from "./TypeTag";

type Exam = { id: string; number: number; testPrepRound: number | null; testPrepKind?: "practice" | "mock" | null; score: number; submittedAt: Date; ms: number; strong: string[]; needsWork: string[]; /** Marks checked again, and how many went up. */ checked: number; raised: number };
type Props = {
  audience: TrackAudience;
  /** Whoever controls the track (permission "manageTracks"): a parent's child reads and practises only. */
  manages: boolean;
  studentId: string;
  t: StudentTrack;
  exams: Exam[];
  questionMode: "pool" | "fresh";
  timeZone: string;
  deck?: DeckCount;
  cardsActivity?: { sessionsWeek: number; known: number; total: number };
};

function Panel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  const id = `panel-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className={`card ${className}`}>
      <h2 id={id} className="mb-3 text-base">
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * A track's own page (owner, 2027-01-02; rules §9j): everything its card leaves out. The parent's 2h and the learner's
 * sm-2g grew into it, so their links still open it; a parent's child has it too, without the controls.
 */
export function TrackDetail({ audience, manages, studentId, t, exams, questionMode, timeZone, deck, cardsActivity }: Props) {
  const parent = audience.kind === "parent";
  const studentName = parent ? audience.studentName : undefined;
  const tile = trackTile(t, { place: parent ? "parent" : "tracks", selfManaged: manages && !parent, studentName, timeZone });
  const mastery = coverageOf(t) === "all_mastered";
  const reached = t.status === "goal_reached";
  const archived = t.status === "archived";
  const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(d);
  const names = (xs: string[]) => (xs.length ? xs.map((x, i) => (i === 0 ? x : inSentence(x))).join(", ") : "—");
  const stands = t.status === "active" && t.extras.type !== "fast" && !t.learn?.weak ? linesOf(t, t.exam && { ...t.exam, started: t.exam.status === "in_progress" }) : null;
  const waiting = t.testPrepWriting ?? null;
  const prepStatus = testPrepStatus(t.testPrepState);
  const add = manages && !archived && !t.sample && (
    <Link href={updateHref(audience, t.id)} className={parent || reached ? "btn-primary" : "btn-outline border-brand text-brand"} aria-label={`${reached ? "Add topics to" : "Add material to"} ${t.name}`}>
      {reached ? "Add topics" : "Add material"}
    </Link>
  );

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end gap-x-5 gap-y-4 border-b border-ink pb-5">
        <div className={`relative w-full shrink-0 overflow-hidden rounded sm:w-[250px] ${tile.stamp !== null ? "card-ready" : ""}`}>
          <TrackTop name={t.name} colorIndex={t.colorIndex} cover={t.cover} score={t.extras.expected?.percent ?? null} stamp={tile.stamp} />
        </div>
        <div className="min-w-[220px] flex-1">
          <p className="text-sm text-ink-muted">
            {[tile.status, tile.tag?.text, t.testDate && `${t.testLabel ?? "test"} on ${formatTestDate(t.testDate)}`].filter(Boolean).join(" · ")}
          </p>
          <h1 className="text-[32px] leading-tight">{t.name}</h1>
          {tile.next && (
            <p className="mt-1 text-ink-muted">
              <strong className="text-ink">Next:</strong> {tile.next}
            </p>
          )}
        </div>
        <div className="flex w-full flex-wrap items-end gap-3">
          <div className={t.extras.switchable ? "w-[250px]" : "pb-2.5"}>
            <p className="mb-1 text-sm text-ink-muted">Track type</p>
            {t.extras.switchable ? <TypePicker trackId={t.id} studentId={studentId} trackName={t.name} type={t.extras.type} topics={t.topics.filter((x) => !x.revisionOnly).length} childName={studentName} /> : <TypeTag type={t.extras.type} />}
          </div>
          {!parent && <TrackAction t={t} tile={tile} studentId={studentId} from="tracks" className="h-[46px] px-5" />}
          {t.failed && parent && (
            <form action={retryExam.bind(null, t.id, studentId)}>
              <button className="btn-outline border-brand text-brand">Try again</button>
            </form>
          )}
          {add}
          {manages && reached && t.sample && (
            <Link href={newTrackHref(audience)} className="btn-primary">
              Create your own track
            </Link>
          )}
        </div>
      </header>

      {t.piece && !parent && <PieceNote note={t.piece.note} className="mb-4" />}
      {(t.preparing || waiting) && (
        <div className="card mb-4">
          <Preparing
            label={waiting ? `${waiting.kind === "mock" ? "Mock test" : `Round ${waiting.round}`} being prepared` : t.learn?.step === "writing" ? "Lessons being prepared" : `${t.examsTaken === 0 ? "First exam" : `Exam ${t.examsTaken + 1}`} being prepared`}
            note={t.learn?.step === "writing" ? "Usually ready within two minutes. This page updates by itself." : "Usually ready within a minute. This page updates by itself."}
            hold={waiting ? waiting.hold : t.hold}
            viewer={manages ? "holder" : "child"}
          />
        </div>
      )}

      <div className="grid items-stretch gap-4 md:grid-cols-2">
        <Panel title="Last scores">
          <ScoreBars scores={t.scores} />
          <p className={`text-sm text-ink-muted ${t.scores.length ? "mt-3" : ""}`}>{exams.length === 0 ? "No exams taken yet." : `${t.examsTaken} ${t.examsTaken === 1 ? "exam" : "exams"} taken.`}</p>
          <ExpectedScore score={t.extras.expected} trackName={t.name} colorIndex={t.colorIndex} className="mt-5" />
        </Panel>
        <Panel title={t.extras.type !== "fast" && t.extras.parts.length > 0 && !t.learn?.weak ? "Steps" : "Goal"}>
          <TrackProgress track={t} nextExam={t.exam && { number: t.exam.number, started: t.exam.status === "in_progress" }} />
          {stands && (
            <p className="mt-3 text-sm text-ink-muted">
              {stands.line}. {!parent && stands.text}
            </p>
          )}
          {t.status === "active" && parent && t.learn?.step === "lessons" && <UnlockExamButton trackId={t.id} studentId={studentId} trackName={t.name} childName={studentName!} />}
          {reached && !manages && <p className="mt-3 text-sm text-ink-muted">Waiting for new topics from your parent.</p>}
        </Panel>

        <Panel title="Topics" className="md:row-span-2">
          <ul className="divide-y divide-line border-t border-line text-[15px]">
            {t.topics.map((x) => (
              <li key={x.id} className="flex items-baseline justify-between gap-4 py-2.5">
                <span>{x.name}</span>
                <span className={`max-w-[55%] text-right text-sm ${x.strength === "needs_work" ? "font-semibold text-danger-text" : x.strength === "not_tested" ? "text-ink-muted" : ""}`}>{stateWords(x, mastery).replace(/^./, (c) => c.toUpperCase())}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Flashcards">
          {parent ? (
            <p className="text-sm text-ink-muted">{cardsActivity?.total ? cardsLine(cardsActivity.sessionsWeek, cardsActivity.known, cardsActivity.total) : "No cards yet."}</p>
          ) : (
            <>
              <DeckLine deck={deck} timeZone={timeZone} reached={reached} className="" />
              {!deck && <p className="text-sm text-ink-muted">{t.status === "paused" || archived ? "They come back with the track." : "No cards yet."}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                <PractiseButton trackId={t.id} trackName={t.name} deck={deck} from="tracks" />
                {!!deck?.total && (
                  <Link href={`/tracks/${t.id}/flashcards`} className="link flex min-h-touch items-center font-semibold" aria-label={`See all flashcards in ${t.name}`}>
                    See all flashcards
                  </Link>
                )}
              </div>
            </>
          )}
        </Panel>
        {reached ? (
          <Panel title="Test prep">
            {t.testPrepReady && <ReadyLine ready={t.testPrepReady} timeZone={timeZone} parent={parent} className="mb-3" />}
            <p className="text-sm text-ink-muted">{prepStatus ?? (parent ? `${studentName} can start it from their card, when they like.` : "Short rounds on weak topics, then a mock test.")}</p>
            {!parent && t.testPrepState && (
              <div className="mt-1 flex flex-wrap items-center gap-x-5">
                <Link href={`/tracks/${t.id}/test-prep`} className="link flex min-h-touch items-center font-semibold" aria-label={`Test prep page: ${t.name}`}>
                  Rounds and Before your test
                </Link>
                {/* Only between rounds, never while one is being taken, written or marked (owner, 2026-12-11). */}
                {testPrepOnToday(t.testPrepState) && tile.action && tile.action.do !== "prep_done" && t.testPrepPaper?.status !== "in_progress" && (
                  <MarkPrepDone trackId={t.id} prepId={t.testPrepState.prepId} trackName={t.name} className="link flex min-h-touch items-center font-semibold" />
                )}
              </div>
            )}
            {!parent && <MissedLink trackId={t.id} trackName={t.name} count={t.extras.recallDue} button className="mt-3" />}
          </Panel>
        ) : (
          <Panel title="Missed questions">
            {t.extras.recallDue > 0 ? (
              <>
                <p className="text-sm text-ink-muted">{t.extras.recallDue} from the lessons to answer again today.</p>
                {!parent && t.status === "active" && t.learn?.step !== "lessons" && <MissedLink trackId={t.id} trackName={t.name} count={t.extras.recallDue} button className="mt-3" />}
              </>
            ) : (
              <p className="text-sm text-ink-muted">None waiting. What is missed in an exam comes back in the next ones.</p>
            )}
          </Panel>
        )}
      </div>

      <section aria-labelledby="history-h" className="mt-4 overflow-hidden rounded border border-line bg-card">
        <h2 id="history-h" className="px-5 pb-2 pt-5 text-base md:px-6">
          Exam history
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[15px]">
            <caption className="sr-only">Exams in {t.name}, newest first</caption>
            <thead className="border-b border-line text-sm text-ink-muted">
              <tr>
                {["Exam", "Date", "Score", "Time", "Right", "Missed", "Marked paper"].map((h) => (
                  <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold first:pl-5 last:pr-5 md:first:pl-6">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {exams.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-5 text-ink-muted md:px-6">
                    No marked exams yet.
                  </td>
                </tr>
              )}
              {exams.map((e) => (
                <tr key={e.id}>
                  <th scope="row" className="whitespace-nowrap px-3 py-3 pl-5 font-semibold md:pl-6">
                    {examLabel(e)}
                  </th>
                  <td className="whitespace-nowrap px-3 py-3">{day(e.submittedAt)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-semibold">
                    {e.score} / 10
                    {e.checked > 0 && (
                      <span className="block text-[13px] font-normal text-ink-muted">
                        {e.checked} {e.checked === 1 ? "mark" : "marks"} checked again, {e.raised} raised
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3">{e.ms ? formatDuration(e.ms) : "—"}</td>
                  <td className="px-3 py-3">{names(e.strong)}</td>
                  <td className="px-3 py-3">{names(e.needsWork)}</td>
                  <td className="whitespace-nowrap px-3 py-3 pr-5">
                    <a href={markedPaperHref(audience, e.id)} className="link font-semibold" aria-label={`Marked paper for ${examLabel(e).toLowerCase()}`}>
                      Marked paper
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {manages && (
        <section aria-labelledby="manage-h" className="card mt-4">
          <h2 id="manage-h" className="text-base">
            Manage
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-x-6 gap-y-1">
            {t.status === "active" && (
              <form action={pauseTrack.bind(null, t.id, studentId)}>
                <button className="link min-h-touch font-semibold" aria-label={`Pause ${t.name}`}>
                  Pause
                </button>
              </form>
            )}
            {t.status === "paused" && (
              <form action={resumeTrack.bind(null, t.id, studentId)}>
                <button className="link min-h-touch font-semibold" aria-label={`Resume ${t.name}`}>
                  Resume
                </button>
              </form>
            )}
            {archived ? (
              <RestoreButton trackId={t.id} studentId={studentId} trackName={t.name} />
            ) : (
              <ArchiveButton trackId={t.id} studentId={studentId} trackName={t.name} question={trackWords(audience).archiveQuestion} examOpen={!!t.exam} />
            )}
            {!archived && <RestartButton trackId={t.id} studentId={studentId} trackName={t.name} type={t.extras.type} topics={t.topics.filter((x) => !x.revisionOnly).length} sample={t.sample} examOpen={!!t.exam} childName={studentName} />}
            <DeleteTrackButton trackId={t.id} studentId={studentId} trackName={t.name} then={tracksHref(audience)} />
          </div>
        </section>
      )}
      {manages && !t.sample && !archived && <QuestionModeForm trackId={t.id} studentId={studentId} mode={questionMode} />}
    </>
  );
}
