"use client";

import { useState, useTransition } from "react";
import { unlockLearnExam } from "@/app/_actions/learnFirst";

type Props = { trackId: string; studentId: string; trackName: string };

/** A link-style button that explains itself and asks once more before acting. */
function Ask({ label, ariaLabel, question, confirm, act }: { label: string; ariaLabel: string; question: string; confirm: string; act: () => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <button type="button" className="link min-h-touch text-left font-semibold" aria-label={ariaLabel} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <div role="group" aria-label={label} className="my-1 w-full rounded border border-line bg-page px-3.5 py-3">
      <p className="text-[15px]">{question}</p>
      {failed && (
        <p role="alert" className="mt-1 text-sm font-semibold text-danger-text">
          That didn&apos;t work. Reload the page and try again.
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="btn-primary h-11 px-4"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (await act()) setOpen(false);
              else setFailed(true);
            })
          }
        >
          {pending ? "One moment…" : confirm}
        </button>
        <button type="button" className="link min-h-touch font-semibold" disabled={pending} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** For a parent: open the part's exam without its lessons. */
export function UnlockExamButton({ trackId, studentId, trackName, childName }: Props & { childName: string }) {
  return (
    <Ask
      label="Unlock exam now"
      ariaLabel={`Unlock exam now: ${trackName}`}
      question={`The exam opens once ${childName} has done its lessons. Unlock it now?`}
      confirm="Unlock exam now"
      act={() => unlockLearnExam(trackId, studentId)}
    />
  );
}
