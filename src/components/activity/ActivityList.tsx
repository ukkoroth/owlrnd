"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { loadActivity, markActivitySeen } from "@/app/_actions/activity";
import { ACTIVITY_GROUPS, GROUP_NAME, type ActivityGroup } from "@/domain/activityLog";
import type { ActivityLine, ActivityPage } from "@/server/activity";
import { StudentsIcon } from "../icons";
import { MathText } from "../MathText";
import { TrackMark } from "../tracks/TrackPicture";

const Chevron = ({ open }: { open: boolean }) => (
  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 text-ink-muted ${open ? "rotate-180" : ""}`}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);

/**
 * The lines, by day. What was new when the page was opened stays marked until the next visit: `since` and the first
 * lines are kept from then, though opening the page clears the menu's count.
 */
export function ActivityList({ first, since: sinceNow, openedAt: openedNow, students }: { first: ActivityPage; since: string; openedAt: string; students: { id: string; name: string }[] }) {
  const [since] = useState(sinceNow);
  const [openedAt] = useState(openedNow);
  const [page, setPage] = useState(first);
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const [studentId, setStudentId] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, start] = useTransition();
  const asked = useRef(0);

  useEffect(() => {
    markActivitySeen(openedAt).catch(() => {});
  }, [openedAt]);

  const load = (g: ActivityGroup | null, s: string | null, more: boolean) => {
    const ask = ++asked.current;
    setGroup(g);
    setStudentId(s);
    setFailed(false);
    start(async () => {
      try {
        const got = await loadActivity({ group: g, studentId: s }, more ? page.next : null, since);
        // A later press has its own answer coming.
        if (ask === asked.current) setPage(more ? { lines: [...page.lines, ...got.lines], next: got.next } : got);
      } catch {
        if (ask === asked.current) setFailed(true);
      }
    });
  };

  const days: [string, ActivityLine[]][] = [];
  for (const l of page.lines) {
    if (days.at(-1)?.[0] === l.day) days.at(-1)![1].push(l);
    else days.push([l.day, [l]]);
  }
  const chip = (on: boolean) => `min-h-touch rounded border px-3.5 text-[15px] font-semibold ${on ? "border-brand bg-brand text-white" : "border-line bg-card hover:border-brand"}`;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
          {[null, ...ACTIVITY_GROUPS].map((g) => (
            <button key={g ?? "all"} type="button" aria-pressed={group === g} onClick={() => load(g, studentId, false)} className={chip(group === g)}>
              {g ? GROUP_NAME[g] : "Everything"}
            </button>
          ))}
        </div>
        {students.length > 1 && (
          <select aria-label="Student" value={studentId ?? ""} onChange={(e) => load(group, e.target.value || null, false)} className="min-h-touch max-w-full rounded border border-line bg-card px-3 text-[15px] font-semibold md:ml-auto">
            <option value="">All students</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div aria-busy={loading} className={loading ? "opacity-60" : ""}>
        {failed && (
          <p role="alert" className="mt-6 font-semibold text-danger-text">
            That didn&apos;t load. Please try again.
          </p>
        )}
        {days.length === 0 && <p className="mt-8 text-ink-muted">{group || studentId ? "Nothing of this kind yet." : "Nothing yet. Exams, goals and changes to tracks show here."}</p>}
        {days.map(([day, lines]) => (
          <section key={day} aria-label={day} className="mt-7">
            <h2 className="mb-2.5 text-lg">{day}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded border border-line bg-card">
              {lines.map((l) => (
                <Line key={l.id} l={l} />
              ))}
            </ul>
          </section>
        ))}
        {page.next && (
          <div className="mt-5 flex justify-center">
            <button type="button" disabled={loading} onClick={() => load(group, studentId, true)} className="btn-outline border-brand px-5 text-brand">
              {loading ? "Loading…" : "Show earlier"}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function Line({ l }: { l: ActivityLine }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="relative">
      {l.isNew && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-brand" />}
      <button type="button" aria-expanded={open} aria-controls={`line-${l.id}`} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-page sm:gap-5 sm:px-5">
        <span className="w-11 shrink-0 text-[15px] text-ink-muted">{l.time}</span>
        {l.track ? (
          <TrackMark {...l.track} />
        ) : (
          <span className="flex h-9 w-12 shrink-0 items-center justify-center rounded bg-pale text-sidebar">
            <StudentsIcon />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="font-semibold">{l.title}</span>
          {l.isNew && <span className="ml-2 rounded-full bg-pale-2 px-2 py-0.5 text-[13px] font-semibold text-sidebar">New</span>}
          <span className="block break-words text-[15px] text-ink-muted">
            <MathText text={l.line} />
          </span>
        </span>
        <Chevron open={open} />
      </button>
      {open && (
        <div id={`line-${l.id}`} className="px-4 pb-5 sm:pl-[148px] sm:pr-5">
          <dl className="grid gap-x-5 gap-y-2 border-t border-line pt-4 text-[15px] sm:grid-cols-[130px_1fr]">
            {[["When", l.when] as [string, string], ...l.details].map(([label, text]) => (
              <div key={label} className="contents">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="-mt-1.5 sm:mt-0">
                  <MathText text={text} />
                </dd>
              </div>
            ))}
          </dl>
          {l.links.length > 0 && (
            <p className="mt-4 flex flex-wrap gap-2.5">
              {l.links.map((a) => (
                <Link key={a.href} href={a.href} className={a.primary ? "btn-primary" : "btn-outline border-brand text-brand"}>
                  {a.label}
                </Link>
              ))}
            </p>
          )}
        </div>
      )}
    </li>
  );
}
