import { InfoTip } from "@/components/InfoTip";
import type { ExpectedScore as Score } from "@/domain/expectedScore";
import { ScoreRing } from "./TrackPicture";

/**
 * What the learner would get if the exam on this chapter were now (owner, 2027-01-02; rules §4a), with what it means: on a
 * track's page and an exam's result. Cards show only the ring. Nothing before the first marked exam.
 */
export function ExpectedScore({ score, trackName, colorIndex, className = "" }: { score: Score | null; trackName: string; colorIndex: number; className?: string }) {
  if (!score) return null;
  const { percent, change } = score;
  return (
    <div className={`relative flex items-center gap-4 ${className}`} role="group" aria-label={`Expected score in ${trackName}`}>
      <ScoreRing score={percent} colorIndex={colorIndex} className="shrink-0" />
      <div>
        <p className="flex items-center font-semibold">
          Expected score
          <span className="-ml-1.5 inline-flex">
            <InfoTip label="About the expected score">An estimate of what you would get if the exam on this chapter were now. It uses only this chapter&apos;s answers and the material given, so your real score can be higher or lower.</InfoTip>
          </span>
        </p>
        <p className="text-sm text-ink-muted">{change ? `Out of 100. ${change > 0 ? "Up" : "Down"} ${Math.abs(change)} since the exam before.` : "Out of 100."}</p>
      </div>
    </div>
  );
}
