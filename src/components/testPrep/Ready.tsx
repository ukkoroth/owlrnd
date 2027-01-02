import { trackColor } from "@/domain/trackColors";
import type { TestPrepReady } from "@/server/testPrep";

/**
 * "Ready for your test" (owner, 2026-12-10, preview D): once a finished track's latest mock test reaches the goal, its card
 * gets the certificate stripes (`card-ready`) and this stamp with the mock test's mark, at the left of its picture in the
 * track's own colour (owner, 2027-01-02).
 */
export function ReadyStamp({ score, colorIndex }: { score: number; colorIndex: number }) {
  const c = trackColor(colorIndex);
  return (
    <span
      role="img"
      aria-label={`Ready for the test: mock test ${score} out of 10`}
      className="absolute left-3.5 top-[18px] flex h-[68px] w-[68px] rotate-[-10deg] flex-col items-center justify-center rounded-full border-2 bg-card text-center font-bold uppercase leading-[1.1]"
      style={{ borderColor: c.border, color: c.text }}
    >
      <span className="text-[8px]">Ready for</span>
      <span className="text-[17px]">{score}/10</span>
      <span className="text-[8px]">the test</span>
    </span>
  );
}

/** `parent`: the parent's card names it "Ready for the test", not "your". */
export function ReadyLine({ ready, timeZone, parent = false, className = "" }: { ready: TestPrepReady; timeZone: string; parent?: boolean; className?: string }) {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const when = day(ready.at) === day(new Date()) ? "today" : `on ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone }).format(ready.at)}`;
  return (
    <p className={`flex items-start gap-2.5 rounded border-[1.5px] border-brand bg-card px-3 py-2.5 text-sm ${className}`} role="status">
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="mt-px shrink-0 text-brand">
        <circle cx="10" cy="10" r="9" fill="currentColor" opacity=".18" />
        <path d="M5.5 10.5l3 3 6-7" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>
        <strong>{parent ? "Ready for the test." : "Ready for your test."}</strong> Mock test {ready.score} / 10 {when}
        {ready.score < 10 ? (parent ? ". Practising for full marks." : ". Next: full marks.") : ": full marks."}
      </span>
    </p>
  );
}
