import { flagFact } from "@/app/_actions/facts";
import { TrackTag } from "@/components/TrackTag";
import { FactScene } from "./FactScene";
import { trackColor } from "@/domain/trackColors";
import type { ShownFact } from "@/server/facts";

/**
 * A fact from history while the paper is marked (owner, 2026-12-12; it came before the paper until then, and learners
 * skipped it to start): one short story behind a topic in the paper just handed in, with its picture and the credit its
 * licence asks for. Never marked, never a question.
 */
export function FactCard({ fact, examId }: { fact: ShownFact; examId: string }) {
  const photo = fact.picture?.kind === "photo" ? fact.picture : null;
  const drawn = fact.picture?.kind === "drawn" ? fact.picture.scene : null;
  return (
    <article
      aria-labelledby="fact-h"
      className={`relative grid w-full overflow-hidden rounded border border-line bg-card shadow-[0_12px_40px_rgba(19,44,107,0.12)] ${fact.picture ? "md:grid-cols-[minmax(0,320px)_1fr]" : ""}`}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 z-10 w-1.5" style={{ background: trackColor(fact.colorIndex).border }} />
      {fact.picture && (
        <figure className="m-0 flex flex-col bg-pale-2">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- our own stored file, sized by its box
            <img src={`/api/facts/${fact.id}/picture`} alt={fact.title} className="h-[240px] w-full object-contain md:h-full md:max-h-[420px] md:min-h-[300px]" />
          ) : (
            <div className="flex flex-1 items-center bg-card p-4">
              <FactScene scene={drawn!} />
            </div>
          )}
          <figcaption className="border-t border-line bg-card px-3 py-1.5 text-xs text-ink-muted">
            {photo ? (
              <>
                Picture: {photo.author} · {photo.licence} ·{" "}
                <a href={photo.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
                  Wikimedia Commons
                </a>
              </>
            ) : (
              "Picture: drawn by owlrnd"
            )}
          </figcaption>
        </figure>
      )}
      <div className="px-6 py-6 pl-8 md:px-8">
        <p className="mb-1.5 flex flex-wrap items-center gap-2.5 text-sm text-ink-muted">
          <TrackTag name={fact.trackName} colorIndex={fact.colorIndex} /> While we mark · a story from history
        </p>
        <p className="text-sm font-bold text-brand">
          {fact.kind} · {fact.when}
        </p>
        <h2 id="fact-h" className="mt-1 text-[23px] font-semibold leading-snug">
          {fact.title}
        </h2>
        <p className="mt-2 text-[17px] leading-relaxed">{fact.body}</p>
        <p className="mt-4 border-t border-line pt-3 text-[15px] text-ink-muted">
          From your paper: <strong className="text-ink">{fact.topic}</strong>
        </p>
        <form action={flagFact.bind(null, fact.id, examId)} className="mt-2">
          <button className="flex min-h-touch items-center text-sm text-ink-muted underline underline-offset-2 hover:text-ink">That doesn&apos;t look right</button>
        </form>
      </div>
    </article>
  );
}
