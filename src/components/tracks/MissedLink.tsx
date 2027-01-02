import Link from "next/link";

/** What was missed in the lessons' answers from memory and comes back now. */
export function MissedLink({ trackId, trackName, count, button = false, className = "" }: { trackId: string; trackName: string; count: number; button?: boolean; className?: string }) {
  if (!count) return null;
  const label = `Answer ${count} missed ${count === 1 ? "question" : "questions"}`;
  return (
    <Link href={`/learn/${trackId}?recall=1`} className={`${button ? "btn-outline border-brand text-brand" : "link flex min-h-touch items-center justify-center font-semibold"} ${className}`} aria-label={`${label}: ${trackName}`}>
      {label}
    </Link>
  );
}
