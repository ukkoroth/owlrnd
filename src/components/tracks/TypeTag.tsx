import { TRACK_TYPE, type TrackType } from "@/domain/trackType";

/** The track's type as a tag: on Today, and on Tracks while it can't be switched (owner, 2027-01-02). */
export function TypeTag({ type }: { type: TrackType }) {
  const { icon, name } = TRACK_TYPE[type];
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-pale px-2.5 py-0.5 text-[13px] font-semibold leading-5 text-sidebar">
      <span aria-hidden="true">{icon}</span>
      <span>{name}</span>
    </span>
  );
}

const TONES = { good: "bg-ok-fill text-ok-text", note: "bg-[#FFF1CC] text-[#6B4E00]" };
/** "✓ Done for today", "✓ Ready", "Exam today". */
export function StateTag({ tone, children }: { tone: keyof typeof TONES; children: string }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] font-semibold leading-5 ${TONES[tone]}`}>
      {tone === "good" && <span aria-hidden="true">✓</span>}
      <span>{children}</span>
    </span>
  );
}
