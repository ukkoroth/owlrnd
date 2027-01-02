import Link from "next/link";
import { learnGoalLabel, learnGoalStatus } from "@/domain/learnFirst";
import type { LearnInfo } from "@/server/learnFirst";

const Book = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14" />
  </svg>
);

/** "Part 2 of 4" and what it is about, for a card. */
export const partLine = (l: LearnInfo) => (l.weak ? `${l.practising ? "Taught, now practising" : "Weakest topics"}: ${l.topics.map((t) => t.name).join(" · ")}` : l.practising ? "Every part taught · practising the basics" : `Part ${l.part} of ${l.parts}: ${l.topics.map((t) => t.name).join(" · ")}`);

/** Opens the part's lessons; it takes the place of Start exam while they wait. `planFirst`: "Your plan" comes before them. */
export function LearnLink({ trackId, trackName, learn, primary = true, from, planFirst = false, className = "" }: { trackId: string; trackName: string; learn: LearnInfo; primary?: boolean; from?: "tracks"; planFirst?: boolean; className?: string }) {
  const label = `${learn.started ? "Continue" : "Start"} ${learn.weak ? "weak-topic" : `part ${learn.part}`} lessons`;
  return (
    <Link href={`/${planFirst ? "plan" : "learn"}/${trackId}${from ? `?from=${from}` : ""}`} className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} ${className}`} aria-label={`${label}: ${trackName}`}>
      <Book />
      {label}
    </Link>
  );
}

/** A round on weak topics: what it is on and how it ends. In the place of the track's goal. */
export function WeakRoundBox({ learn }: { learn: LearnInfo }) {
  return (
    <div className="rounded bg-page px-3 py-2.5 text-sm">
      <p>
        <strong>Working on the weakest topics.</strong> {learn.quick ? "After one exam on them, the Fast Track exams go on." : `Goal: ${learnGoalLabel()}. Then Fast Track exams come back by themselves.`}
      </p>
      {!learn.quick && <p className="mt-1 font-semibold text-ink-muted">{learnGoalStatus(learn)}</p>}
      <p className="mt-1.5 text-ink-muted">
        {partLine(learn)}
        {learn.step === "lessons" && ` · ${learn.topics.filter((t) => t.done).length} of ${learn.topics.length} learned`}
        {learn.recallLeft > 0 && ` · ${learn.recallLeft} ${learn.recallLeft === 1 ? "question" : "questions"} from memory to go`}
      </p>
    </div>
  );
}
