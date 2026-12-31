import { LearnBox } from "@/components/learn/LearnBox";
import type { LearnInfo } from "@/server/learnFirst";
import Link from "next/link";
import { pauseTrack, resumeTrack } from "@/app/_actions/tracks";
import { QuestionModeForm } from "@/components/tracks/QuestionModeForm";
import { PageHeader } from "@/components/PageHeader";
import { GoalProgress } from "@/components/TrackBars";
import { coverageOf } from "@/domain/goals";
import { inSentence } from "@/domain/examMix";
import { examLabel } from "@/domain/testPrep";
import { markedPaperHref, trackWords, tracksHref, updateHref, type TrackAudience } from "@/domain/trackView";
import { ArchiveButton, DeleteTrackButton, RestoreButton } from "@/components/ArchiveButton";
import type { TopicWithStrength } from "@/server/progress";
import type { Track } from "@/server/tracks";

const statusWord: Record<string, string> = { active: "Active", paused: "Paused", goal_reached: "Goal reached · stopped", archived: "Archived" };

type Props = {
  audience: TrackAudience;
  studentId: string;
  track: Track;
  exams: { id: string; number: number; testPrepRound: number | null; testPrepKind?: "practice" | "mock" | null; score: number; submittedAt: Date; strong: string[]; needsWork: string[]; /** Marks checked again, and how many went up. */ checked: number; raised: number }[];
  strengths: TopicWithStrength[];
  timeZone: string;
  /** Learn first, while it is on. */
  learn?: LearnInfo | null;
};

/** A track's exam history: the parent's 2h and the learner's sm-2g. */
export function TrackHistory({ audience, studentId, track, exams, strengths, timeZone, learn }: Props) {
  const strong = strengths.filter((t) => t.strength === "strong").length;
  const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(d);
  const names = (xs: string[]) => (xs.length ? xs.map((x, i) => (i === 0 ? x : inSentence(x))).join(", ") : "—");

  return (
    <>
      <PageHeader
        title={track.name ?? ""}
        subtitle={`${statusWord[track.status] ?? ""} · ${exams.length} ${exams.length === 1 ? "exam" : "exams"} taken · ${strong} of ${strengths.length} topics strong`}
      />
      <div className="max-w-[560px]">
        {learn ? <LearnBox learn={learn} /> : <GoalProgress threshold={track.goalThreshold ?? 8} runLength={track.goalRunLength ?? 3} progress={track.goalProgress} reached={track.status === "goal_reached"} topics={strengths} coverage={coverageOf(track)} />}
      </div>

      <div className="mt-6 overflow-x-auto rounded border border-line bg-card">
        <table className="w-full min-w-[640px] text-left text-[15px]">
          <caption className="sr-only">Exams in {track.name}, newest first</caption>
          <thead className="border-b border-line text-[13px] uppercase tracking-wider text-ink-muted">
            <tr>
              {["Exam", "Date", "Score", "Right", "Missed", "Marked paper"].map((h) => (
                <th key={h} scope="col" className="whitespace-nowrap px-5 py-3 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {exams.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-ink-muted">
                  No marked exams yet.
                </td>
              </tr>
            )}
            {exams.map((e) => (
              <tr key={e.id}>
                <th scope="row" className="whitespace-nowrap px-5 py-3 font-semibold">
                  {examLabel(e)}
                </th>
                <td className="whitespace-nowrap px-5 py-3">{day(e.submittedAt)}</td>
                <td className="whitespace-nowrap px-5 py-3 font-semibold">
                  {e.score} / 10
                  {e.checked > 0 && (
                    <span className="block text-[13px] font-normal text-ink-muted">
                      {e.checked} {e.checked === 1 ? "mark" : "marks"} checked again, {e.raised} raised
                    </span>
                  )}
                </td>
                <td className="px-5 py-3">{names(e.strong)}</td>
                <td className="px-5 py-3">{names(e.needsWork)}</td>
                <td className="whitespace-nowrap px-5 py-3">
                  <a href={markedPaperHref(audience, e.id)} className="link font-semibold" aria-label={`Marked paper for ${examLabel(e).toLowerCase()}`}>
                    Marked paper
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-5">
        {track.status !== "archived" && !track.sampleKey && (
          <Link href={updateHref(audience, track.id)} className="btn-outline">
            {track.status === "goal_reached" ? "Add topics to continue" : "Add material"}
          </Link>
        )}
        {track.status === "active" && (
          <form action={pauseTrack.bind(null, track.id, studentId)}>
            <button className="link min-h-touch font-semibold">Pause track</button>
          </form>
        )}
        {track.status === "paused" && (
          <form action={resumeTrack.bind(null, track.id, studentId)}>
            <button className="link min-h-touch font-semibold">Resume track</button>
          </form>
        )}
        {track.status === "archived" ? (
          <RestoreButton trackId={track.id} studentId={studentId} trackName={track.name ?? ""} />
        ) : (
          <ArchiveButton trackId={track.id} studentId={studentId} trackName={track.name ?? ""} question={trackWords(audience).archiveQuestion} examOpen={track.nextExam === "ready"} />
        )}
        <DeleteTrackButton trackId={track.id} studentId={studentId} trackName={track.name ?? ""} then={tracksHref(audience)} />
      </div>

      {!track.sampleKey && track.status !== "archived" && <QuestionModeForm trackId={track.id} studentId={studentId} mode={track.questionMode} />}
    </>
  );
}
