import Link from "next/link";
import { ExamIcon } from "@/components/ExamIcon";
import { learnGoalLabel, learnGoalStatus } from "@/domain/learnFirst";
import type { LearnInfo } from "@/server/learnFirst";

/** "Part 2 of 4" and what it is about, for a card. */
const partLine = (l: LearnInfo) => (l.weak ? `${l.practising ? "Taught, now practising" : "Weakest topics"}: ${l.topics.map((t) => t.name).join(" · ")}` : l.practising ? "Every part taught · practising the basics" : `Part ${l.part} of ${l.parts}: ${l.topics.map((t) => t.name).join(" · ")}`);

/** Opens the part's lessons; it takes the place of Start exam while they wait. `planFirst`: "Your plan" comes before them. */
export function LearnLink({ trackId, trackName, learn, primary = true, from, planFirst = false, className = "" }: { trackId: string; trackName: string; learn: LearnInfo; primary?: boolean; from?: "tracks"; planFirst?: boolean; className?: string }) {
  const label = `${learn.started ? "Continue" : "Start"} ${learn.weak ? "weak-topic" : `part ${learn.part}`} lessons`;
  return (
    <Link href={`/${planFirst ? "plan" : "learn"}/${trackId}${from ? `?from=${from}` : ""}`} className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} ${className}`} aria-label={`${label}: ${trackName}`}>
      <ExamIcon kind="lessons" />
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
