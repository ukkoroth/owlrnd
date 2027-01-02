"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { askSwitch, switchTrack } from "@/app/_actions/learnFirst";
import { ExamIcon } from "@/components/ExamIcon";
import type { SwitchMessage } from "@/domain/trackSwitch";
import { TRACK_TYPE, TRACK_TYPES, timeOf, type TrackType } from "@/domain/trackType";

type Props = { trackId: string; studentId: string; trackName: string };

/**
 * The track's type at the top of its page (owner, 2027-01-02): its own type is selected, and picking another
 * says what will happen. Nothing changes until "Switch to …" is pressed.
 */
export function TypePicker({ trackId, studentId, trackName, type, topics, childName }: Props & { type: TrackType; /** How many topics, for the times. */ topics: number; childName?: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<TrackType | null>(null);
  const [message, setMessage] = useState<SwitchMessage | "loading" | "failed" | null>(null);
  const [pending, start] = useTransition();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("[aria-checked=true]")?.focus();
  }, [open]);
  const shown = TRACK_TYPE[picked ?? type];
  const cancel = () => {
    setPicked(null);
    setMessage(null);
    button.current?.focus();
  };
  const pick = async (to: TrackType) => {
    setOpen(false);
    if (to === type) return cancel();
    button.current?.focus();
    setPicked(to);
    setMessage("loading");
    setMessage((await askSwitch(trackId, to, childName).catch(() => null)) ?? "failed");
  };
  const go = (whole: boolean) =>
    start(async () => {
      if (await switchTrack(trackId, studentId, picked!, whole).catch(() => false)) {
        setPicked(null);
        setMessage(null);
      } else setMessage("failed");
    });
  const keys = (e: KeyboardEvent) => {
    const items = [...menu.current!.querySelectorAll<HTMLElement>("[role=menuitemradio]")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: (at + 1) % items.length, ArrowUp: (at + items.length - 1) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      items[to]!.focus();
    } else if (e.key === "Escape") {
      setOpen(false);
      button.current?.focus();
    }
  };
  const ready = typeof message === "object" ? message : null;
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-label={`Track type: ${shown.name}. Switch ${trackName}`}
        disabled={pending}
        onClick={() => setOpen(!open)}
        className={`flex min-h-touch w-full items-center justify-between rounded bg-card px-3 text-left text-[15px] font-semibold ${open ? "border-2 border-brand" : "border border-line-input hover:border-brand"}`}
      >
        <span>
          <span aria-hidden="true" className="mr-2">
            {shown.icon}
          </span>
          {shown.name}
        </span>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-ink-muted">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div ref={menu} id={`${id}-menu`} role="menu" aria-label="Track type" onKeyDown={keys} className="absolute left-0 top-full z-20 mt-1 w-[330px] max-w-[calc(100vw-2rem)] divide-y divide-line overflow-hidden rounded border border-line-input bg-card shadow-lg">
          {TRACK_TYPES.map((t) => {
            const time = timeOf(t, topics, "list");
            return (
              <button key={t} type="button" role="menuitemradio" aria-checked={t === type} tabIndex={-1} onClick={() => pick(t)} className={`block min-h-touch w-full px-3 py-2.5 text-left hover:bg-page focus-visible:-outline-offset-2 ${t === type ? "bg-page" : ""}`}>
                <span className="flex justify-between text-[15px] font-semibold">
                  <span>
                    <span aria-hidden="true" className="mr-2">
                      {TRACK_TYPE[t].icon}
                    </span>
                    {TRACK_TYPE[t].name}
                  </span>
                  {t === type && (
                    <span aria-hidden="true" className="text-brand">
                      ✓
                    </span>
                  )}
                </span>
                <span className="block text-[13px] text-ink-muted">
                  {TRACK_TYPE[t].kind}
                  {time && ` · ${time}`}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div aria-live="polite">
        {message && (
          <div role="group" aria-label={`Switch to ${shown.name}`} className="absolute left-0 top-full z-20 mt-1 w-[330px] max-w-[calc(100vw-2rem)] rounded border border-line-input bg-card p-3.5 text-[15px] shadow-lg">
            {message === "loading" && <p className="text-ink-muted">Looking at the track…</p>}
            {message === "failed" && <p className="text-sm font-semibold text-danger-text">That didn&apos;t work. Reload the page and try again.</p>}
            {ready && (
              <p>
                {ready.text}
                {ready.topics.length > 0 && (
                  <>
                    {" "}
                    <strong>{ready.topics.join(", ")}</strong>.
                  </>
                )}
                {ready.after && ` ${ready.after}`}
              </p>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              {ready?.confirm && (
                <button type="button" className="btn-primary px-3.5" disabled={pending} onClick={() => go(false)}>
                  {pending ? "One moment…" : `Switch to ${shown.name}`}
                </button>
              )}
              {ready?.whole && (
                <button type="button" className="link min-h-touch text-left font-semibold" disabled={pending} onClick={() => go(true)}>
                  Teach the whole chapter instead
                </button>
              )}
              <button type="button" className="link min-h-touch font-semibold" disabled={pending} onClick={cancel}>
                {ready?.confirm ? "Cancel" : "Close"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Once the basics are done, the learner's next step (owner, 2027-01-01): one press on Today, on their track or on the
 * result that got them there, and the Fast Track exams start. `toToday`: then goes to Today, where the exam appears.
 */
export function SwitchToFastButton({ trackId, studentId, trackName, toToday = false, primary = true, className = "h-12 px-5" }: Props & { toToday?: boolean; primary?: boolean; className?: string }) {
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        className={`${primary ? "btn-primary" : "btn-outline border-brand text-brand"} ${className}`}
        disabled={pending}
        aria-label={`Switch to Fast Track: ${trackName}`}
        onClick={() =>
          start(async () => {
            const ok = await switchTrack(trackId, studentId, "fast").catch(() => false);
            setFailed(!ok);
            if (ok && toToday) router.push("/today");
          })
        }
      >
        {!pending && <ExamIcon kind="fast" />}
        {pending ? "One moment…" : "Switch to Fast Track"}
      </button>
      {failed && (
        <p role="alert" className="text-sm font-semibold text-danger-text">
          That didn&apos;t work. Reload the page and try again.
        </p>
      )}
    </>
  );
}
