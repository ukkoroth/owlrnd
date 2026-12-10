import { startTestPrep } from "@/app/_actions/testPrep";

/**
 * Test prep (owner, 2026-12-10): on a track that reached its goal. Nothing is written until it is pressed; it opens
 * the track's test prep page, starting one if none is open today.
 */
export function TestPrepButton({ trackId, trackName, label = "Test prep", className = "" }: { trackId: string; trackName: string; label?: string; className?: string }) {
  return (
    <form action={startTestPrep.bind(null, trackId)} className="contents">
      <button className={`btn-primary leading-tight ${className}`} aria-label={`${label}: ${trackName}`}>
        {label}
      </button>
    </form>
  );
}
