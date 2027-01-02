import { startTestPrep } from "@/app/_actions/testPrep";
import { ExamIcon } from "@/components/ExamIcon";

/**
 * Test prep (owner, 2026-12-10): on a track that reached its goal. Nothing is written until it is pressed; it opens
 * the track's test prep page, starting one if none is open today.
 */
export function TestPrepButton({ trackId, trackName, label = "Test prep", primary = true, className = "" }: { trackId: string; trackName: string; label?: string; primary?: boolean; className?: string }) {
  return (
    <form action={startTestPrep.bind(null, trackId)} className="contents">
      <button className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} leading-tight ${className}`} aria-label={`${label}: ${trackName}`}>
        <ExamIcon kind="prep" />
        {label}
      </button>
    </form>
  );
}
