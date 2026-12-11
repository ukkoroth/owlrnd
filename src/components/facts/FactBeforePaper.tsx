import { flagFact } from "@/app/_actions/facts";
import { ExamLink } from "@/components/exam/ExamLink";
import { TrackTag } from "@/components/TrackTag";
import { FactScene } from "./FactScene";
import { trackColor } from "@/domain/trackColors";
import type { ShownFact } from "@/server/facts";

/**
 * A fact from history before the paper (owner, 2026-12-11; preview tmp/history-facts-preview): one short story behind
 * a topic in this exam, with its picture and the credit its licence asks for. One button opens the paper; the exam's
 * time starts only then. Never marked, never a question.
 */
export function FactBeforePaper({ fact, examId, examNumber }: { fact: ShownFact; examId: string; examNumber: number }) {
  const photo = fact.picture?.kind === "photo" ? fact.picture : null;
  const drawn = fact.picture?.kind === "drawn" ? fact.picture.scene : null;
  return (
    <div className="flex min-h-dvh flex-col bg-page font-sans text-ink">
      <header className="flex h-[60px] items-center justify-between border-b border-line bg-card px-4 md:px-10">
        <p className="truncate font-semibold">
          {fact.trackName} <span className="ml-2 font-normal text-ink-muted">Exam {examNumber}</span>
        </p>
        <a href="/today" className="flex min-h-touch shrink-0 items-center gap-2 text-[15px] hover:underline">
          <span aria-hidden="true">←</span> Back to dashboard
        </a>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <article
          aria-labelledby="fact-h"
          className={`relative grid w-full max-w-[880px] overflow-hidden rounded border border-line bg-card shadow-[0_12px_40px_rgba(19,44,107,0.12)] ${fact.picture ? "md:grid-cols-[minmax(0,320px)_1fr]" : ""}`}
        >
          <span aria-hidden="true" className="absolute inset-y-0 left-0 z-10 w-1.5" style={{ background: trackColor(fact.colorIndex).border }} />
          {fact.picture && (
            <figure className="m-0 flex flex-col bg-pale-2">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element -- our own stored file, sized by its box
                <img src={`/api/facts/${fact.id}/picture`} alt={fact.title} className="h-[260px] w-full object-contain md:h-full md:max-h-[460px] md:min-h-[320px]" />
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
              <TrackTag name={fact.trackName} colorIndex={fact.colorIndex} /> Before you begin · a story from history
            </p>
            <p className="text-sm font-bold text-brand">
              {fact.kind} · {fact.when}
            </p>
            <h1 id="fact-h" className="mt-1 text-[23px] leading-snug">
              {fact.title}
            </h1>
            <p className="mt-2 text-[17px] leading-relaxed">{fact.body}</p>
            <p className="mt-4 border-t border-line pt-3 text-[15px] text-ink-muted">
              In this paper: <strong className="text-ink">{fact.topic}</strong>
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
              <ExamLink href={`/exam/${examId}?go=1`} className="btn-primary h-[52px] px-8 text-base">
                Start exam
              </ExamLink>
              <span className="text-sm text-ink-muted">Your time starts when you press Start.</span>
            </div>
            <form action={flagFact.bind(null, fact.id, examId)} className="mt-3">
              <button className="flex min-h-touch items-center text-sm text-ink-muted underline underline-offset-2 hover:text-ink">That doesn&apos;t look right</button>
            </form>
          </div>
        </article>
      </main>
    </div>
  );
}
