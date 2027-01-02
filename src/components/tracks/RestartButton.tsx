"use client";

import { useEffect, useRef, useState } from "react";
import { restart } from "@/app/_actions/tracks";
import { TRACK_TYPE, TRACK_TYPES, timeOf, type TrackType } from "@/domain/trackType";

/**
 * Restart (owner, 2027-01-02; rules §2): asks first, and as which track type. The type it has now is picked; a sample
 * track has only exams, so there is nothing to pick. Afterwards the new track's page opens.
 */
export function RestartButton({ trackId, studentId, trackName, type, topics, sample, examOpen, childName }: {
  trackId: string;
  studentId: string;
  trackName: string;
  type: TrackType;
  /** How many topics, for the times. */
  topics: number;
  sample: boolean;
  /** An exam is ready or started. */
  examOpen: boolean;
  childName?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [picked, setPicked] = useState<TrackType>(type);
  const panel = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (asking) panel.current?.focus();
  }, [asking]);
  if (!asking) {
    return (
      <button type="button" className="link min-h-touch font-semibold no-underline hover:underline" onClick={() => setAsking(true)} aria-label={`Restart ${trackName}`}>
        Restart
      </button>
    );
  }
  return (
    <form ref={panel} tabIndex={-1} action={restart.bind(null, trackId, studentId, picked, childName !== undefined)} className="my-2 w-full rounded border border-line bg-page p-4 outline-none" role="group" aria-label={`Restart ${trackName}?`}>
      <p className="font-semibold">Restart {trackName}?</p>
      <p className="mt-1 max-w-[640px] text-[15px] text-ink-muted">
        {childName ? `${childName} starts` : "You start"} again from exam 1, with every topic untested. The topics, material, goal, flashcards and points stay. The
        exams so far move to Archived tracks, where they can still be opened.
        {examOpen && " The exam that's waiting will be discarded."}
      </p>
      {!sample && (
        <fieldset className="mt-4">
          <legend className="mb-2 text-[15px] font-semibold">Restart as</legend>
          <div className="grid gap-2 md:grid-cols-3">
            {TRACK_TYPES.map((t) => {
              const time = timeOf(t, topics, "list");
              return (
                <label key={t} className={`flex min-h-touch cursor-pointer items-start gap-3 rounded border bg-card px-3 py-2.5 ${picked === t ? "border-brand" : "border-line-input hover:border-brand"}`}>
                  <input type="radio" name="type" value={t} checked={picked === t} onChange={() => setPicked(t)} className="mt-1 h-[18px] w-[18px] shrink-0 accent-brand" />
                  <span>
                    <span className="block text-[15px] font-semibold">
                      <span aria-hidden="true">{TRACK_TYPE[t].icon} </span>
                      {TRACK_TYPE[t].name}
                    </span>
                    <span className="block text-[13px] text-ink-muted">
                      {TRACK_TYPE[t].kind}
                      {time && ` · ${time}`}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button className="btn-primary px-4">{sample ? "Restart" : `Restart as ${TRACK_TYPE[picked].name}`}</button>
        <button
          type="button"
          className="link min-h-touch font-semibold"
          onClick={() => {
            setPicked(type);
            setAsking(false);
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
