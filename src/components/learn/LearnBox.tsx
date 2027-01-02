import Link from "next/link";
import { rules } from "@/config/rules";
import { learnGoalLabel, learnGoalStatus } from "@/domain/learnFirst";
import type { LearnInfo } from "@/server/learnFirst";

const Book = () => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14" />
  </svg>
);

/** "Part 2 of 4" and what it is about, for a card. */
export const partLine = (l: LearnInfo) => (l.weak ? `${l.practising ? "Taught, now practising" : "Weakest topics"}: ${l.topics.map((t) => t.name).join(" · ")}` : l.practising ? "Every part taught · practising the basics" : `Part ${l.part} of ${l.parts}: ${l.topics.map((t) => t.name).join(" · ")}`);

/** Opens the part's lessons; it takes the place of Start exam while they wait. */
export function LearnLink({ trackId, trackName, learn, primary = true, from, className = "" }: { trackId: string; trackName: string; learn: LearnInfo; primary?: boolean; from?: "tracks"; className?: string }) {
  const label = learn.started ? "Continue learning" : learn.weak ? "Start the lessons" : `Learn part ${learn.part}`;
  return (
    <Link href={`/learn/${trackId}${from ? `?from=${from}` : ""}`} className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} ${className}`} aria-label={`${label}: ${trackName}`}>
      <Book />
      {label}
    </Link>
  );
}

/** Where a Learn first track stands: the part, its topics and the "Basics done" goal. In the place of the normal goal. */
export function LearnBox({ learn }: { learn: LearnInfo }) {
  const done = learn.state === "basics_done";
  return (
    <div className="rounded bg-page px-3 py-2.5 text-sm">
      <p>
        <strong>{done ? "Basics done." : learn.weak ? "Working on the weakest topics." : "Learning the basics."}</strong> {done ? "Normal exams can start now, or wait until class has covered the chapter." : `Goal: ${learnGoalLabel()}.${learn.weak ? " Then normal exams come back by themselves." : ""}`}
      </p>
      {!done && (
        <>
          <p className="mt-1 font-semibold text-ink-muted">{learnGoalStatus(learn)}</p>
          <p className="mt-1.5 text-ink-muted">
            {partLine(learn)}
            {learn.step === "lessons" && ` · ${learn.topics.filter((t) => t.done).length} of ${learn.topics.length} learned`}
            {learn.recallLeft > 0 && ` · ${learn.recallLeft} ${learn.recallLeft === 1 ? "question" : "questions"} from memory to go`}
            {learn.goodToday && " · today's good exam is done, the next one counts from tomorrow"}
          </p>
          {!learn.weak && <ul className="mt-2 flex gap-1" aria-hidden="true">
            {Array.from({ length: learn.parts }, (_, i) => (
              <li key={i} className={`h-2 flex-1 rounded ${i + 1 < learn.part || learn.practising ? "bg-brand" : "bg-pale-2"}`} />
            ))}
          </ul>}
        </>
      )}
    </div>
  );
}

/** The line under a card's title while its lessons wait. */
export const lessonsLine = (l: LearnInfo) => `${l.topics.length} short ${l.topics.length === 1 ? "lesson" : "lessons"} · about ${rules.learnFirst.minutesPerPart} minutes with questions from memory, then ${l.weak ? "an exam on them" : "an easier exam"}`;
