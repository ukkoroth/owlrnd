import { MathText } from "@/components/MathText";
import Link from "next/link";
import { BulbIcon } from "@/components/icons";

/** The violet "The missing piece" button (owner, 2026-12-02): it takes the place of Start exam while the exam waits. */
export function PieceButton({ pieceId, className = "", label = "The missing piece", ariaLabel, from }: { pieceId: string; className?: string; label?: string; ariaLabel?: string; from?: string }) {
  return (
    <Link href={`/missing-piece/${pieceId}${from ? `?from=${from}` : ""}`} className={`btn-piece ${className}`} aria-label={ariaLabel}>
      <BulbIcon />
      <span>{label}</span>
    </Link>
  );
}

/** The amber note on a track card: the slip, in a sentence or two, to the learner. */
export function PieceNote({ note, className = "" }: { note: string; className?: string }) {
  return <p className={`border-l-[3px] border-note-line bg-note-fill px-3.5 py-3 text-sm leading-snug text-ink ${className}`}><MathText text={note} /></p>;
}
