import type { TestPrepReady } from "@/server/testPrep";

/**
 * "Ready for your test" (owner, 2026-12-10, preview D): once a finished track's latest mock test reaches the goal,
 * its card gets the certificate stripes (`card-ready`), this stamp in the top right corner with the mock test's mark,
 * and the line below.
 */
export function ReadyStamp({ score }: { score: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute right-4 top-4 flex h-[60px] w-[60px] rotate-[-10deg] flex-col items-center justify-center rounded-full border-2 border-brand bg-card text-center font-bold uppercase leading-[1.05] text-brand"
    >
      <span className="text-[9px]">Ready</span>
      <span className="text-[16px] normal-case">{score}/10</span>
      <span className="text-[8px]">for the test</span>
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
