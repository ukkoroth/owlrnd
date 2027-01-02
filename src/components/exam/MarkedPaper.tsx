"use client";

import { TrackMark } from "@/components/tracks/TrackPicture";
import { MathText } from "@/components/MathText";
import { useMemo, useRef, useState } from "react";
import type { MarkedQuestion } from "@/server/results";
import { SceneView } from "@/components/visuals/SceneView";
import { FigureView } from "@/components/visuals/FigureView";
import { COLUMN_GAP, QUESTION_GAP, sectionHeadings, usePaging } from "./usePaging";
import { longLabel } from "@/domain/checkpoint";
import type { Cover } from "@/domain/trackCover";
import { noteParts } from "@/domain/subjectStyle";
import { RecheckDialog, RecheckLine, useRecheckPolling } from "./Recheck";

type Props = {
  paper: { id: string; number: number; score: number; trackName: string; colorIndex: number; cover: Cover | null; language?: { code: string } | null; questions: MarkedQuestion[] };
  /** Defaults are for the student; the parent's view (from exam history) links back there. */
  backHref?: string;
  backLabel?: string;
  doneHref?: string;
  doneLabel?: string;
  /** Where a written answer's photos are served from: the learner's own route, or the parent's. */
  photoBase?: string;
  /** The learner is reading it, not their parent. */
  mine?: boolean;
};

/**
 * 4.1f. Every question with a tick or cross, the correct option filled, the student's wrong option ringed red,
 * and a one-line reason for each miss. A miss with a picture shows it under the reason, playing when its page comes
 * up (docs/plan-wrong-answer-visuals.md). Paged like the exam, picture included, so it never scrolls either (rules §5).
 */
export function MarkedPaper({ paper, backHref, backLabel = "Back to result", doneHref = "/today", doneLabel = "Back to dashboard", photoBase, mine = true }: Props) {
  const qs = paper.questions;
  const { areaRef, measureRef, pages, columns, page, setPage, pageCount, noteCurrent } = usePaging(qs.length, { version: qs.map((q) => `${q.awarded}/${q.marks}${q.recheck?.status ?? ""}`).join(" ") });
  // "Check this mark again" (owner, 2026-12-31; rules §6a).
  useRecheckPolling(qs);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [asking, setAsking] = useState<number | null>(null);
  const ask = (i: number) => {
    noteCurrent(i);
    setAsking(i);
    dialogRef.current?.showModal();
  };
  const headings = useMemo(() => sectionHeadings(qs.map((q) => q.type)), [qs]);
  const isLast = page >= pageCount - 1;
  const noteLabels = [...new Set(qs.flatMap((q) => (q.textbookNote ? [noteParts(q.textbookNote).label] : [])))];

  const photos = photoBase ?? `/api/exam/${paper.id}/photos`;
  const render = (i: number, measure: boolean) =>
    qs[i]!.type === "long" ? (
      <MarkedWritten key={i} index={i} q={qs[i]!} heading={headings[i]} lang={paper.language?.code} measure={measure} photoBase={photos} onAsk={ask} />
    ) : (
      <Marked key={i} index={i} q={qs[i]!} heading={headings[i]} lang={paper.language?.code} measure={measure} onAsk={ask} />
    );

  return (
    <div className="flex h-dvh flex-col overflow-hidden">
      <header className="flex h-[60px] shrink-0 items-center justify-between gap-3 border-b border-paper-rule px-4 font-sans md:px-10">
        <div className="flex min-w-0 items-center gap-3">
          <TrackMark name={paper.trackName} colorIndex={paper.colorIndex} cover={paper.cover} />
          <h1 className="truncate text-[17px] font-semibold">
            {paper.trackName}
            <span className="ml-3 font-normal text-paper-muted">Marked paper · {paper.score} / 10</span>
          </h1>
        </div>
        <a href={backHref ?? `/exam/${paper.id}/result`} className="flex min-h-touch shrink-0 items-center gap-2 whitespace-nowrap text-[15px] hover:underline">
          <span aria-hidden="true">←</span> {backLabel}
        </a>
      </header>

      <main className="relative mx-4 flex min-h-0 flex-1 flex-col md:mx-[58px]">
        <div ref={areaRef} className="relative min-h-0 flex-1 overflow-hidden pt-6" style={{ paddingBottom: 12 }}>
          {pages && (
            <div className="grid h-full" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, columnGap: COLUMN_GAP }} role="group" aria-label={`Page ${page + 1} of ${pageCount}`}>
              {(pages[page] ?? []).map((col, c) => (
                <div key={c} data-paper-column className="flex min-h-0 flex-col" style={{ gap: QUESTION_GAP }}>
                  {col.map((i) => render(i, false))}
                </div>
              ))}
            </div>
          )}
        </div>
        <div ref={measureRef} aria-hidden="true" inert className="pointer-events-none invisible absolute left-0 top-0 -z-10">
          {qs.map((_, i) => render(i, true))}
        </div>

        <footer className="flex h-[84px] shrink-0 items-center justify-between gap-3 border-t border-paper-ink/80 font-sans">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[15px]">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="h-4 w-4 rounded-full bg-paper-select" /> Correct answer
            </span>
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="h-4 w-4 rounded-full border-2 border-paper-wrong" /> Your wrong answer
            </span>
            {noteLabels.map((label) => (
              <span key={label} className="flex items-center gap-2">
                <span aria-hidden="true" className="h-4 w-4 rounded-sm border-2 border-note-line bg-note-fill" /> {label}
              </span>
            ))}
            {pageCount > 1 && <span className="font-semibold">Page {page + 1} of {pageCount}</span>}
          </div>
          <div className="flex items-center gap-3">
            {page > 0 && (
              <button type="button" aria-label="Previous page" className="btn whitespace-nowrap border border-paper-ink bg-white px-4 text-paper-ink hover:bg-black/5" onClick={() => setPage(page - 1)}>
                ← <span className="hidden md:inline">Previous</span>
              </button>
            )}
            {!isLast ? (
              <button type="button" aria-label="Next page" className="btn whitespace-nowrap border border-paper-ink bg-white px-4 text-paper-ink hover:bg-black/5" onClick={() => setPage(page + 1)}>
                <span className="hidden md:inline">Next</span> →
              </button>
            ) : (
              <a href={doneHref} className="btn whitespace-nowrap bg-paper-select px-6 text-white hover:opacity-90">
                {doneLabel}
              </a>
            )}
          </div>
        </footer>
      </main>
      <RecheckDialog dialogRef={dialogRef} examId={paper.id} index={asking ?? 0} q={asking === null ? null : qs[asking]!} mine={mine} />
    </div>
  );
}

function Marked({ index, q, heading, lang, measure, onAsk }: { index: number; q: MarkedQuestion; heading?: string; lang?: string; measure: boolean; onAsk: (i: number) => void }) {
  // Humanities short answers asking for several things are marked part by part (owner, 2026-12-15).
  const parts = q.type === "short" && q.points?.length ? q.points : null;
  const partly = !q.correct && q.awarded > 0;
  return (
    <div data-measure={measure ? index : undefined} data-question={measure ? undefined : index} className="font-paper">
      {heading && <h2 className="mb-3 text-[15px] font-bold uppercase tracking-wide">{heading}</h2>}
      <div className="flex gap-3 text-[17px] leading-snug">
        <span className={`w-5 shrink-0 font-sans text-lg font-bold ${q.correct ? "text-paper-select" : "text-paper-wrong"}`} aria-hidden="true">
          {q.correct ? "✓" : partly ? "½" : "✗"}
        </span>
        <span className="w-7 shrink-0 font-semibold">{index + 1}.</span>
        <p className="whitespace-pre-line" lang={lang}>
          <span className="sr-only">{q.correct ? "Correct. " : partly ? "Partly correct. " : "Wrong. "}</span>
          <MathText text={q.prompt} />
        </p>
      </div>
      {q.figure && <FigureView scene={q.figure} className="mt-3 pl-[72px]" />}

      <div className="mt-3 pl-[72px]">
        {q.type === "multiple_choice" ? (
          <ul className="flex flex-wrap gap-x-7 gap-y-3">
            {q.options.map((opt, o) => {
              const isCorrect = o === q.correctOption;
              const wrongPick = !q.correct && o === q.chosenOption;
              return (
                <li key={o} className={`flex items-center gap-2.5 text-[17px] ${isCorrect ? "font-bold" : wrongPick ? "font-bold text-paper-wrong" : ""}`}>
                  <span
                    aria-hidden="true"
                    className={`flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full border font-sans text-[12px] font-semibold ${
                      isCorrect ? "border-paper-select bg-paper-select text-white" : wrongPick ? "border-2 border-paper-wrong bg-danger-fill text-paper-wrong" : "border-paper-circle"
                    }`}
                  >
                    {"ABCD"[o]}
                  </span>
                  <span className="sr-only">{isCorrect ? "Correct answer: " : wrongPick ? "Your answer: " : ""}</span>
                  <MathText text={opt} />
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="text-[17px]">
            <p className="text-paper-muted">
              Your answer: <span className={`font-bold ${q.correct ? "text-paper-select" : "text-paper-wrong"}`}>{q.text?.trim() ? <MathText text={q.text.trim()} /> : "(blank)"}</span>
            </p>
            {!q.correct && (
              <p className="mt-1 text-paper-muted">
                Answer: <span className="font-bold text-paper-select"><MathText text={q.expectedAnswer} /></span>
              </p>
            )}
            {parts && (
              <>
                <p className={`mt-1.5 font-sans text-[15px] font-bold ${q.correct ? "text-paper-select" : "text-paper-wrong"}`}>{longLabel(q.awarded, q.marks)}</p>
                <ul className="mt-1 space-y-1" aria-label="Parts">
                  {parts.map((p, i) => (
                    <li key={i} className="flex gap-2.5 text-[16px]">
                      <span aria-hidden="true" className={`w-4 shrink-0 font-sans font-bold ${p.met ? "text-paper-select" : "text-paper-wrong"}`}>
                        {p.met ? "✓" : "✗"}
                      </span>
                      <span>
                        <span className="sr-only">{p.met ? "Given: " : "Missed: "}</span>
                        <MathText text={p.text} />
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {q.textbookNote && <TextbookNote text={q.textbookNote} />}
        {!q.correct && (
          <p className="mt-2.5 text-[16px]">
            <strong>Why:</strong> {q.reason ? <><MathText text={q.reason} />{" "}</> : ""}
            <MathText text={q.explanation} />
          </p>
        )}
        {q.correct && q.chosenOption !== null && q.chosenOption !== q.correctOption && (
          <p className="mt-2.5 text-[16px]">
            Your answer, <span className="font-bold"><MathText text={q.options[q.chosenOption] ?? ""} /></span>, was given the mark too.
          </p>
        )}
        <RecheckLine index={index} q={q} onAsk={onAsk} />
        {!q.correct && q.visual && <SceneView scene={q.visual} still={measure} className="mt-3" />}
      </div>
    </div>
  );
}

/**
 * Humanities (owner, 2026-12-15): marks were given for the idea, and this is how the textbook puts it. Languages
 * (owner, 2026-12-26): marks were given, and this is how the answer is written correctly. Amber, so it
 * reads apart from the ticks and crosses.
 */
function TextbookNote({ text }: { text: string }) {
  const note = noteParts(text);
  return (
    <p className="mt-2.5 rounded border-l-4 border-note-line bg-note-fill px-3 py-2 text-[16px] text-note-text">
      <span className="font-sans text-[12px] font-bold uppercase tracking-wider">{note.label}</span>
      <span className="mt-0.5 block">
        <MathText text={note.text} />
      </span>
    </p>
  );
}

/**
 * A checkpoint's written answer, marked (owner, 2026-12-12): the marks, the learner's answer and photos, what was read
 * from the photos, and each marking point met or missed with its topic. Then the model answer.
 */
function MarkedWritten({ index, q, heading, lang, measure, photoBase, onAsk }: { index: number; q: MarkedQuestion; heading?: string; lang?: string; measure: boolean; photoBase: string; onAsk: (i: number) => void }) {
  const full = q.awarded >= q.marks;
  const tone = full ? "text-paper-select" : "text-paper-wrong";
  return (
    <div data-measure={measure ? index : undefined} data-question={measure ? undefined : index} className="font-paper">
      {heading && <h2 className="mb-3 text-[15px] font-bold uppercase tracking-wide">{heading}</h2>}
      <div className="flex gap-3 text-[17px] leading-snug">
        <span className={`w-5 shrink-0 font-sans text-lg font-bold ${tone}`} aria-hidden="true">
          {full ? "✓" : q.awarded > 0 ? "½" : "✗"}
        </span>
        <span className="w-7 shrink-0 font-semibold">{index + 1}.</span>
        <p className="whitespace-pre-line" lang={lang}>
          <MathText text={q.prompt} />
        </p>
      </div>
      <div className="mt-2 pl-[72px] text-[16px]">
        <p className={`font-sans text-[15px] font-bold ${tone}`}>{longLabel(q.awarded, q.marks)}</p>
        <p className="mt-2 text-paper-muted">Your answer:</p>
        <p className="mt-0.5 line-clamp-4 whitespace-pre-line">{q.text?.trim() ? <MathText text={q.text.trim()} /> : q.photos.length ? "(on your photos)" : "(blank)"}</p>
        {q.photos.length > 0 && (
          <div className="mt-2 flex h-16 gap-2">
            {q.photos.map((id, i) => (
              <a key={id} href={`${photoBase}/${id}`} target="_blank" rel="noreferrer" className="block h-16 w-16 shrink-0" aria-label={`Open photo ${i + 1} of your working`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- a private photo served by our own route */}
                {!measure && <img src={`${photoBase}/${id}`} alt="" className="h-16 w-16 rounded border border-paper-circle object-cover" />}
              </a>
            ))}
          </div>
        )}
        {q.readFromPhoto && (
          <p className="mt-2 rounded border border-paper-circle bg-white px-3 py-2 text-[15px]">
            <span className="font-sans text-[12px] font-bold uppercase tracking-wider">What owlrnd read from your photo</span>
            <span className="mt-1 line-clamp-3 block whitespace-pre-line">
              <MathText text={q.readFromPhoto} />
            </span>
          </p>
        )}
        <ul className="mt-3 space-y-1.5" aria-label="Marking points">
          {(q.points ?? []).map((p, i) => (
            <li key={i} className="flex gap-2.5">
              <span aria-hidden="true" className={`w-4 shrink-0 font-sans font-bold ${p.met ? "text-paper-select" : "text-paper-wrong"}`}>
                {p.met ? "✓" : "✗"}
              </span>
              <span>
                <span className="sr-only">{p.met ? "Met: " : "Missed: "}</span>
                <MathText text={p.text} />
                {p.topic && <span className="ml-2 whitespace-nowrap font-sans text-[13px] text-paper-muted">{p.topic}</span>}
              </span>
            </li>
          ))}
        </ul>
        {q.reason && <p className="mt-2.5"><MathText text={q.reason} /></p>}
        {!full && (
          <div className="mt-2.5">
            <p className="text-paper-muted">A full-marks answer:</p>
            <p className="mt-0.5 whitespace-pre-line font-bold text-paper-select">
              <MathText text={q.expectedAnswer} />
            </p>
          </div>
        )}
        <RecheckLine index={index} q={q} onAsk={onAsk} />
      </div>
    </div>
  );
}
