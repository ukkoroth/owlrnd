import { InfoTip } from "@/components/InfoTip";
import type { ExpectedScore as Score } from "@/domain/expectedScore";

/** What the learner would get if the exam on this chapter were now (owner, 2027-01-02; rules §4a). Nothing before the first marked exam. */
export function ExpectedScore({ score, trackName, className = "" }: { score: Score | null; trackName: string; className?: string }) {
  if (!score) return null;
  const { percent, change } = score;
  return (
    <div className={`relative ${className}`} role="group" aria-label={`Expected score in ${trackName}`}>
      <div className="flex items-center gap-2">
        <span className="-mr-3 flex items-center whitespace-nowrap text-sm font-semibold">
          Expected score
          <span className="-ml-1.5 inline-flex">
            <InfoTip label="About the expected score">An estimate of what you would get if the exam on this chapter were now. It uses only this chapter&apos;s answers and the material given, so your real score can be higher or lower.</InfoTip>
          </span>
        </span>
        <span className="ml-auto flex items-baseline gap-1.5 whitespace-nowrap">
          {!!change && (
            <span className={`text-[13px] font-semibold ${change > 0 ? "text-ok-text" : "text-ink-muted"}`}>
              <span aria-hidden="true">{change > 0 ? "▲" : "▼"} </span>
              <span className="sr-only">{change > 0 ? "up" : "down"} </span>
              {Math.abs(change)}
            </span>
          )}
          <span className="text-[30px] font-bold leading-none tracking-tight">{percent}%</span>
        </span>
      </div>
      <div aria-hidden="true" className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-pale-2">
        <div className="h-full rounded-full bg-brand" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
