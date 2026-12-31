"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type RefObject } from "react";
import { checkMarkAgain } from "@/app/_actions/recheck";
import { MathText } from "@/components/MathText";
import { rules } from "@/config/rules";
import { canRecheck, recheckTitle } from "@/domain/recheck";
import type { MarkedQuestion } from "@/server/results";

const POLL_MS = 2_500;

/** While a mark is being checked, the paper is read again every few seconds until the result is there. */
export function useRecheckPolling(qs: MarkedQuestion[]) {
  const router = useRouter();
  const checking = qs.some((q) => q.recheck?.status === "checking");
  useEffect(() => {
    if (!checking) return;
    const t = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(t);
  }, [checking, router]);
}

/** Under a question that lost marks: the button, that it is being checked, or how it came out (rules §6a). */
export function RecheckLine({ index, q, onAsk }: { index: number; q: MarkedQuestion; onAsk: (index: number) => void }) {
  const r = q.recheck;
  const offered = canRecheck({ ...q, answered: q.chosenOption !== null || !!q.text?.trim() || q.photos.length > 0 });
  return (
    <div className="font-sans" role="status">
      {r?.status === "checking" && <p className="mt-2.5 text-[15px] text-paper-muted">Checking this mark again… It takes a few moments. You can leave this page.</p>}
      {r?.status === "failed" && <p className="mt-2.5 text-[15px] text-paper-wrong">That check didn&apos;t work. Please try again.</p>}
      {(r?.status === "raised" || r?.status === "kept") && (
        <div className="mt-2.5 rounded border border-paper-circle bg-white px-3 py-2 text-[15px]">
          <p className={`font-bold ${r.status === "raised" ? "text-paper-select" : ""}`}>{recheckTitle(r)}</p>
          {r.message && (
            <p className="mt-0.5">
              <MathText text={r.message} />
            </p>
          )}
        </div>
      )}
      {offered && (
        <button type="button" className="link mt-1 min-h-touch text-left text-[15px] font-semibold" aria-label={`Check this mark again: question ${index + 1}`} onClick={() => onAsk(index)}>
          Check this mark again
        </button>
      )}
    </div>
  );
}

/** Asks for the check, with room to say why. `mine`: the learner is asking, not their parent. */
export function RecheckDialog({ dialogRef, examId, index, q, mine }: { dialogRef: RefObject<HTMLDialogElement | null>; examId: string; index: number; q: MarkedQuestion | null; mine: boolean }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current === (q?.id ?? null)) return;
    shown.current = q?.id ?? null;
    setNote("");
    setError(null);
  }, [q]);

  return (
    <dialog ref={dialogRef} aria-labelledby="recheck-title" className="m-auto w-[min(520px,calc(100vw-32px))] rounded bg-white p-7 font-sans text-paper-ink backdrop:bg-black/45">
      {q && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const res = await checkMarkAgain(examId, q.id, note).catch(() => ({ ok: false as const, message: "That didn't work. Please try again." }));
              if (!res.ok) return setError(res.message);
              dialogRef.current?.close();
              router.refresh();
            });
          }}
        >
          <h2 id="recheck-title" className="text-[22px] font-semibold">
            Check question {index + 1} again?
          </h2>
          <p className="mt-3 text-paper-muted">owlrnd looks at the question, the answer and the book&apos;s pages once more. The mark can go up or stay the same, never down. Each question can be checked once.</p>
          <label htmlFor="recheck-note" className="mt-5 block font-semibold">
            {mine ? "Why do you think it's right?" : "Why do you think the answer is right?"} <span className="font-normal text-paper-muted">(optional)</span>
          </label>
          <textarea id="recheck-note" rows={3} maxLength={rules.recheck.maxNote} value={note} onChange={(e) => setNote(e.target.value)} className="mt-2 w-full rounded border border-paper-circle bg-white px-3 py-2 text-[16px]" />
          {error && (
            <p role="alert" className="mt-2 text-[15px] font-semibold text-paper-wrong">
              {error}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button type="button" className="btn border border-paper-ink bg-white px-5" disabled={pending} onClick={() => dialogRef.current?.close()}>
              Cancel
            </button>
            <button type="submit" className="btn bg-paper-select px-5 text-white hover:opacity-90" disabled={pending}>
              {pending ? "One moment…" : "Check again"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
