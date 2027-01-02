import { TRACK_TYPE, type TrackType } from "@/domain/trackType";

/** The track's type as a tag: on Today, and on Tracks while it can't be switched (owner, 2027-01-02). */
export function TypeTag({ type }: { type: TrackType }) {
  const { icon, name } = TRACK_TYPE[type];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-pale px-2 py-[3px] text-xs font-semibold leading-[18px] text-sidebar">
      <span aria-hidden="true">{icon}</span>
      <span>{name}</span>
    </span>
  );
}

const TONES = { plain: "bg-pale text-sidebar", good: "bg-ok-fill text-ok-text", note: "bg-[#FFF1CC] text-[#6B4E00]" };
/** A track's stage in one tag: "✓ Done for today", "Exam today", "Paused" (domain/trackTile.ts). */
export function StateTag({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-[3px] text-xs font-semibold leading-[18px] ${TONES[tone]}`}>{children}</span>;
}
