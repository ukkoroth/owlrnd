import type { TrackStep } from "@/domain/trackType";

const MARK = { done: "✓", now: "›", later: "" };
const SAID = { done: "done", now: "now", later: "later" };

/** Where a track with lessons stands: its parts, then the exams to the goal (owner, 2027-01-02). */
export function TrackSteps({ steps }: { steps: TrackStep[] }) {
  return (
    <ol className="rounded bg-page px-3 py-2.5 text-sm leading-snug" aria-label="Steps">
      {steps.map((s) => (
        <li key={s.label} aria-current={s.state === "now" ? "step" : undefined} className={`flex gap-2 py-1 ${s.state === "now" ? "font-semibold" : ""}`}>
          <span aria-hidden="true" className={`w-3.5 shrink-0 ${s.state === "done" ? "text-ok-text" : "text-brand"}`}>
            {MARK[s.state]}
          </span>
          <span className={`flex-1 ${s.state === "later" ? "text-ink-muted" : ""}`}>
            {s.label}
            <span className="sr-only"> ({SAID[s.state]})</span>
          </span>
          <span className="whitespace-nowrap text-right font-normal text-ink-muted">{s.note}</span>
        </li>
      ))}
    </ol>
  );
}
