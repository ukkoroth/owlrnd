import { LearnFirstButton, StartNormalButton, TaughtButton } from "@/components/learn/LearnActions";
import { LearnBox, LearnLink } from "@/components/learn/LearnBox";
import { PieceButton, PieceNote } from "@/components/missingPiece/PieceButton";
import type { Metadata } from "next";
import { examButtonLabel } from "@/domain/endGame";
import Link from "next/link";
import { ExamLink } from "@/components/exam/ExamLink";
import { PageHeader } from "@/components/PageHeader";
import { coverageOf } from "@/domain/goals";
import { GoalProgress, NeedsWork, ScoreBars, StrengthLegend, TopicStrength } from "@/components/TrackBars";
import { formatTestDate } from "@/domain/tracks";
import { TracksOverview } from "@/components/tracks/TracksOverview";
import { requireShell } from "@/server/auth/current";
import { getStudentTracks, type StudentTrack } from "@/server/exams";
import { getDraftChat, listTracks } from "@/server/tracks";
import { PRACTISE_STATUSES } from "@/domain/flashcards";
import { deckCounts } from "@/server/flashcards";
import { DeckLine, PractiseButton } from "@/components/flashcards/Practise";
import { Preparing } from "@/components/Preparing";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { TestPrepButton } from "@/components/testPrep/TestPrepButton";
import { ReadyLine, ReadyStamp } from "@/components/testPrep/Ready";
import { TrackEdge } from "@/components/TrackTag";

export const metadata: Metadata = { title: "Your tracks · owlrnd" };
export const dynamic = "force-dynamic";

const statusLine = (t: StudentTrack) => {
  if (t.status === "paused") return "Paused by your parent";
  if (t.status === "goal_reached") return "Goal reached. Well done!";
  if (t.learn?.step === "basics_done") return "Basics done";
  if (t.learn?.step === "lessons") return "Lessons ready";
  if (t.learn?.step === "writing") return "Lessons being prepared";
  const test = t.testDate ? ` · ${t.testLabel ?? "test"} on ${formatTestDate(t.testDate)}` : "";
  return (t.exam ? (t.exam.status === "in_progress" ? "Exam in progress" : "Next exam ready") : "Next exam being prepared") + test;
};

// 4.1a. A self-managed learner practises and manages here (sm-4.1a); a child whose parent manages their tracks
// sees them read-only.
export default async function YourTracksPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const { user: { student }, actor } = await requireShell("learner");
  if (student.type === "self_managed") {
    const tracks = (await listTracks(actor, student.id)) ?? [];
    const decks = await deckCounts(tracks.filter((t) => PRACTISE_STATUSES.includes(t.status)).map((t) => t.id));
    const draft = (await getDraftChat(actor, student.id))?.draft;
    const { created } = await searchParams;
    return (
      <>
        {tracks.some((t) => t.status === "active" && !t.readyExam && t.learn?.step !== "lessons" && t.learn?.step !== "basics_done" && t.nextExam !== "failed" && !t.nextExamHold) && <RefreshWhileWaiting />}
        <TracksOverview audience={{ kind: "learner" }} studentId={student.id} list={tracks} hasDraft={!!draft} created={!!created} timeZone={student.timeZone} decks={decks} />
        {tracks.length > 0 && (
          <div className="mt-3">
            <StrengthLegend mastery={tracks.some((t) => coverageOf(t) === "all_mastered")} />
          </div>
        )}
      </>
    );
  }
  const list = await getStudentTracks(student.id);
  const decks = await deckCounts(list.filter((t) => PRACTISE_STATUSES.includes(t.status)).map((t) => t.id));

  return (
    <>
      {list.some((t) => t.preparing && !t.hold) && <RefreshWhileWaiting />}
      <PageHeader title="Your tracks" subtitle="Each new exam is built from your last result in that track." />
      {list.length === 0 ? (
        <p className="text-ink-muted">Your parent hasn&apos;t set up a track yet.</p>
      ) : (
        // Tracks still running first; goal-reached tracks move to Completed below them (owner, 2026-11-25).
        [list.filter((t) => t.status !== "goal_reached"), list.filter((t) => t.status === "goal_reached")].map((group, g) =>
          group.length === 0 ? null : (
            <section key={g} aria-labelledby={g ? "completed-h" : undefined} className={g && list.length > group.length ? "mt-8" : undefined}>
              {g === 1 && (
                <h2 id="completed-h" className="mb-3 text-xl">
                  Completed
                </h2>
              )}
              <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {group.map((t) => (
                  <li
                    key={t.id}
                    className={`card relative flex flex-col overflow-hidden ${t.status === "goal_reached" ? "border-2 border-brand" : ""} ${t.testPrepReady ? "card-ready" : ""}`}
                  >
                    {t.testPrepReady && (
                      <>
                        <TrackEdge colorIndex={t.colorIndex} completion={1} />
                        <ReadyStamp score={t.testPrepReady.score} />
                      </>
                    )}
                    <p className={`text-sm ${t.status === "goal_reached" ? "font-semibold text-brand" : "text-ink-muted"} ${t.testPrepReady ? "pr-16" : ""}`}>{statusLine(t)}</p>
                    <h2 className={`text-[21px] leading-snug ${t.testPrepReady ? "pr-16" : ""}`}>{t.name}</h2>
                    <div className="mb-4 mt-3 flex items-end justify-between gap-3">
                      <ScoreBars scores={t.scores} />
                      {t.examsTaken > 0 ? (
                        // To this track's past exams, each with its marked paper (owner, 2026-11-18).
                        <Link href={`/today?tab=recent&track=${t.id}`} className="link ml-auto flex min-h-touch items-end text-sm font-semibold" aria-label={`${t.examsTaken} ${t.examsTaken === 1 ? "exam" : "exams"} taken: see past exams in ${t.name}`}>
                          {t.examsTaken} {t.examsTaken === 1 ? "exam" : "exams"} taken
                        </Link>
                      ) : (
                        <span className="ml-auto text-sm text-ink-muted">No exams taken yet</span>
                      )}
                    </div>
                    <TopicStrength topics={t.topics} mastery={coverageOf(t) === "all_mastered"} />
                    <div className="mt-3">
                      <NeedsWork topics={t.topics} />
                    </div>
                    <div className="mt-4">
                      {t.learn ? (
                        <LearnBox learn={t.learn} />
                      ) : (
                        <GoalProgress threshold={t.goalThreshold} runLength={t.goalRunLength} progress={t.goalProgress} reached={t.status === "goal_reached"} topics={t.topics} coverage={coverageOf(t)} />
                      )}
                    </div>
                    {t.testPrepReady && <ReadyLine ready={t.testPrepReady} timeZone={student.timeZone} className="mt-4" />}
                    <DeckLine deck={decks.get(t.id)} timeZone={student.timeZone} reached={t.status === "goal_reached"} />
                    <div className="mt-auto flex flex-col gap-2.5 border-t border-line pt-4">
                      {t.status === "paused" ? (
                        <p className="text-ink-muted">No new exams while paused</p>
                      ) : t.status === "goal_reached" ? (
                        <>
                          <p className="text-ink-muted">Waiting for new topics from your parent</p>
                          <TestPrepButton trackId={t.id} trackName={t.name} className="h-12 px-5" />
                        </>
                      ) : t.learn?.step === "lessons" ? (
                        <LearnLink trackId={t.id} trackName={t.name} learn={t.learn} from="tracks" className="h-12 px-5" />
                      ) : t.learn?.step === "basics_done" ? (
                        <StartNormalButton trackId={t.id} studentId={student.id} trackName={t.name} />
                      ) : t.piece ? (
                        <>
                          <PieceNote note={t.piece.note} />
                          <PieceButton pieceId={t.piece.pieceId} from="tracks" ariaLabel={`The missing piece: ${t.name}`} />
                        </>
                      ) : t.exam ? (
                        <ExamLink href={`/exam/${t.exam.id}`} className="btn-primary">
                          {examButtonLabel({ number: t.exam.number, started: t.exam.status === "in_progress", endGame: t.exam.endGame, checkpoint: t.exam.checkpoint })}
                        </ExamLink>
                      ) : (
                        <Preparing label={t.learn?.step === "writing" ? "Your lessons are being prepared…" : `${t.examsTaken === 0 ? "Your first exam" : `Exam ${t.examsTaken + 1}`} is being prepared…`} note="Usually ready within a minute. This page updates by itself." hold={t.hold} viewer="child" />
                      )}
                      <PractiseButton trackId={t.id} trackName={t.name} deck={decks.get(t.id)} from="tracks" className="h-12 px-5" />
                      {(decks.get(t.id)?.total ?? 0) > 0 && (
                        <Link href={`/tracks/${t.id}/flashcards`} className="link flex min-h-touch items-center self-start font-semibold" aria-label={`Flashcards in ${t.name}`}>
                          Flashcards
                        </Link>
                      )}
                      {t.status === "active" && t.learn && t.learn.step !== "basics_done" && <TaughtButton trackId={t.id} studentId={student.id} trackName={t.name} basicsDone={false} weak={t.learn.weak} />}
                      {t.canLearnFirst && <LearnFirstButton trackId={t.id} studentId={student.id} trackName={t.name} />}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ),
        )
      )}
      {list.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          <StrengthLegend mastery={list.some((t) => coverageOf(t) === "all_mastered")} />
          <p className="text-sm text-ink-muted">A track stops when its goal is reached, until your parent adds topics.</p>
        </div>
      )}
    </>
  );
}
