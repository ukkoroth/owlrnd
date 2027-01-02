"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { getLearnChoice, startLearnFirst, taughtInClass, unlockLearnExam } from "@/app/_actions/learnFirst";
import type { LearnChoiceView } from "@/server/learnFirst";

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

/**
 * "Teach me this first" (the learner) or "Teach this first" (their parent). Pressed, it says what was picked from the
 * track's progress (owner, 2026-12-31): the weakest topics, the whole chapter, or on where the lessons stopped.
 */
export function LearnFirstButton({ trackId, studentId, trackName, childName, label }: Props & { childName?: string; label?: string }) {
  const [choice, setChoice] = useState<LearnChoiceView | "loading" | "failed" | null>(null);
  const [pending, start] = useTransition();
  const name = label ?? (childName ? "Teach this first" : "Teach me this first");
  const open = async () => {
    setChoice("loading");
    setChoice((await getLearnChoice(trackId).catch(() => null)) ?? "failed");
  };
  if (!choice)
    return (
      <button type="button" className="link min-h-touch text-left font-semibold" aria-label={`${name}: ${trackName}`} onClick={open}>
        {name}
      </button>
    );
  const go = (whole: boolean) =>
    start(async () => {
      if (await startLearnFirst(trackId, studentId, whole).catch(() => false)) setChoice(null);
      else setChoice("failed");
    });
  const ready = typeof choice === "object" ? choice : null;
  const text = ready && panelText(ready, childName);
  return (
    <div role="group" aria-label={name} className="my-1 w-full rounded border border-line bg-page px-3.5 py-3">
      <div aria-live="polite">
        {choice === "loading" && <p className="text-[15px] text-ink-muted">Looking at the track…</p>}
        {choice === "failed" && <p className="text-sm font-semibold text-danger-text">That didn&apos;t work. Reload the page and try again.</p>}
        {text && (
          <div className="text-[15px]">
            <p>{text.intro}</p>
            {ready.topics.length > 0 && (
              <ul className="my-1.5 list-disc pl-5 font-semibold">
                {ready.topics.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
            {text.after && <p>{text.after}</p>}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {text?.confirm && (
          <button type="button" className="btn-primary min-h-[44px] px-4" disabled={pending} onClick={() => go(false)}>
            {pending ? "One moment…" : text.confirm}
          </button>
        )}
        {ready?.whole && (
          <button type="button" className="link min-h-touch text-left font-semibold" disabled={pending} onClick={() => go(true)}>
            Teach the whole chapter instead
          </button>
        )}
        <button type="button" className="link min-h-touch font-semibold" disabled={pending} onClick={() => setChoice(null)}>
          {text && !text.confirm ? "Close" : "Cancel"}
        </button>
      </div>
    </div>
  );
}

const KEPT = "An exam waiting now is replaced. Scores so far stay.";
/** What the panel says for each choice. `confirm` is null when there is nothing to start. */
function panelText(c: LearnChoiceView, childName?: string): { intro: string; after?: string; confirm: string | null } {
  const [who, gets, whose] = childName ? [childName, "gets", `${childName}'s`] : ["You", "get", "Your"];
  switch (c.kind) {
    case "weak":
      return {
        intro: `${whose} weakest ${c.topics.length === 1 ? "topic" : "topics"} now, from the exams so far:`,
        after: `${who} ${gets} a short lesson on each, then exams, mostly typed, on ${c.topics.length === 1 ? "it" : "them"}. Normal exams then come back by themselves.${c.more ? ` ${c.more} more weak ${c.more === 1 ? "topic" : "topics"} can follow after that.` : ""} ${KEPT}`,
        confirm: c.topics.length === 1 ? "Teach this topic" : `Teach these ${c.topics.length} topics`,
      };
    case "resume":
      return c.topics.length
        ? { intro: "Back to the lessons and easier exams on these topics, from where they stopped:", after: KEPT, confirm: "Back to the lessons" }
        : { intro: `Back to the basics, from where the lessons stopped. ${KEPT}`, confirm: "Back to the basics" };
    case "whole":
      return {
        intro: `${c.noneWeak ? "No topic is weak right now. The whole chapter can still be taught: " : "Not taught in class yet? "}${c.noneWeak && !childName ? "you" : who} ${gets} short lessons, a few topics at a time, each part followed by an easier exam. ${c.begun ? "The lessons go on where they stopped. " : ""}${KEPT}`,
        confirm: c.begun ? "Back to the basics" : "Start with the basics",
      };
    case "none":
      return { intro: "No topic is weak right now, and the whole chapter has been taught. Normal exams are the best practice.", confirm: null };
  }
}

/**
 * Once the basics are done, the learner's next step (owner, 2027-01-01): one press on Today, on their track or on the
 * result that got them there, and normal exams start. `toToday`: then goes to Today, where the exam appears.
 */
export function StartNormalButton({ trackId, studentId, trackName, toToday = false, primary = true, className = "h-12 px-5" }: Props & { toToday?: boolean; primary?: boolean; className?: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} ${className}`}
        disabled={pending}
        aria-label={`Start normal exams: ${trackName}`}
        onClick={() =>
          start(async () => {
            const ok = await taughtInClass(trackId, studentId).catch(() => false);
            setFailed(!ok);
            if (ok && toToday) router.push("/today");
          })
        }
      >
        {pending ? "One moment…" : "Start normal exams"}
      </button>
      {failed && (
        <p role="alert" className="text-sm font-semibold text-danger-text">
          That didn&apos;t work. Reload the page and try again.
        </p>
      )}
    </>
  );
}

export function TaughtButton({ trackId, studentId, trackName, basicsDone, weak = false }: Props & { basicsDone: boolean; /** A round on weak topics, not the whole chapter. */ weak?: boolean }) {
  const label = weak ? "Back to normal exams" : basicsDone ? "Start normal exams" : "Taught in class now";
  return (
    <Ask
      label={label}
      ariaLabel={`${label}: ${trackName}`}
      question={weak ? "The lessons on these topics stop and normal exams start. You can come back to them." : basicsDone ? "Normal exams start, with the track's normal goal." : "The lessons stop and normal exams start, with the track's normal goal."}
      confirm="Start normal exams"
      act={() => taughtInClass(trackId, studentId)}
    />
  );
}

/** For a parent: open the part's exam without its lessons. */
export function UnlockExamButton({ trackId, studentId, trackName, childName }: Props & { childName: string }) {
  return (
    <Ask
      label="Open the exam without the lessons"
      ariaLabel={`Open the exam without the lessons: ${trackName}`}
      question={`The exam opens once ${childName} has done its lessons. Open it now anyway?`}
      confirm="Open the exam"
      act={() => unlockLearnExam(trackId, studentId)}
    />
  );
}
