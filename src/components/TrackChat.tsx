"use client";

import Link from "next/link";
import { Fragment, useEffect, useState, useTransition } from "react";
import { createTrack, sendTurn, startOver } from "@/app/_actions/tracks";
import { rules } from "@/config/rules";
import { canCreateTrack, formatTestDate, goalLabel, missingForTrack, type StoredPreview } from "@/domain/tracks";
import { isTrackType, suggestedType, timeOf, TRACK_TYPE, TRACK_TYPES, typeIsFor, type TrackType } from "@/domain/trackType";
import { tracksHref, trackWords, type TrackAudience } from "@/domain/trackView";
import type { ChatMessage } from "@/server/tracks";
import { ChatThread, MobileActionBar, SIDE_CARD, SIDE_CARD_BODY, SIDE_CARD_FOOT } from "./chat/ChatThread";

type Props = {
  /** The learner the track is for (the learner themselves, when self-managed). */
  studentId: string;
  audience: TrackAudience;
  /** First name of whoever is chatting: the parent, or the learner. */
  firstName: string;
  isFirst: boolean;
  initialMessages: ChatMessage[];
  initialPreview: StoredPreview;
  /** Today where the learner is, for "test today or tomorrow". */
  today: string;
};

/** The starters that also choose a track with lessons (owner, 2026-12-30). */
const NOT_TAUGHT = ["A chapter not taught in class yet", "A chapter I haven't learned yet"];

const PARENT_STARTERS = [
  ["A chapter for an upcoming unit test", "Unit test on <date>. Subject: <subject>. Chapter: <chapter and its topics>."],
  ["Revision for the half-yearly exams", "Half-yearly exams start on <date>. Subject: <subject>. Revise: <chapters>."],
  ["Practice from textbook pages I will attach", "Subject: <subject>. Practice from the attached textbook pages."],
  [NOT_TAUGHT[0]!, "Not taught in class yet. Subject: <subject>. Chapter: <chapter and its topics>."],
] as const;

/** sm-2d. */
const LEARNER_STARTERS = [
  ["A chapter from my exam syllabus", "Exam: <exam and date>. Subject: <subject>. Chapter: <chapter and its topics>."],
  ["Revision before a mock test", "Mock test on <date>. Subject: <subject>. Revise: <chapters>."],
  ["Practice from notes I will attach", "Exam: <exam>. Subject: <subject>. Practice from the attached notes."],
  [NOT_TAUGHT[1]!, "I haven't learned this yet. Subject: <subject>. Chapter: <chapter and its topics>."],
] as const;

/** The track chat (2e start, 2f agreed): messages on the left, the track preview on the right. */
export function TrackChat({ studentId, audience, firstName, isFirst: isFirstProp, initialMessages, initialPreview, today }: Props) {
  const words = trackWords(audience);
  // Fixed at first render: once this track is created the student has a track, but this chat was still the first.
  const [isFirst] = useState(isFirstProp);
  const [messages, setMessages] = useState(initialMessages);
  const [preview, setPreview] = useState(initialPreview);
  const [createdTrackId, setCreatedTrackId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The track type (owner, 2027-01-02): the one picked, or, until one is, what the test date and a "not learned yet" starter suggest.
  const [choice, setChoiceState] = useState<TrackType | "untaught" | null>(null);
  // Kept for this tab, as the chat is kept through a reload: the choice must not change unnoticed.
  const choiceKey = `owlrnd-track-type-${studentId}`;
  useEffect(() => {
    const kept = sessionStorage.getItem(choiceKey);
    if (kept === "untaught" || isTrackType(kept)) setChoiceState(kept);
  }, [choiceKey]);
  const setChoice = (v: TrackType | "untaught" | null) => {
    setChoiceState(v);
    if (v) sessionStorage.setItem(choiceKey, v);
    else sessionStorage.removeItem(choiceKey);
  };
  const type = isTrackType(choice) ? choice : suggestedType(preview.testDate, today, choice === "untaught");
  const [creating, startCreating] = useTransition();

  const create = () =>
    startCreating(async () => {
      const res = await createTrack(studentId, type);
      if (res.ok) {
        setMessages(res.messages);
        setPreview(res.preview);
        setCreatedTrackId(res.trackId);
        sessionStorage.removeItem(choiceKey);
      } else setError(res.error);
    });

  // Owner, 2026-11-16: Create track works as soon as the minimum is in; the chat can keep refining until then.
  const ready = canCreateTrack(preview);

  return (
    <div className={`grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_290px] xl:grid-cols-[minmax(0,1fr)_340px] ${ready && !createdTrackId ? "pb-24 lg:pb-0" : ""}`}>
      <ChatThread
        greeting={
          <>
            <p className="font-semibold">
              Hi {firstName}. Let&apos;s create {isFirst ? words.firstTrack : words.newTrack}.
            </p>
            {audience.kind === "parent" ? (
              <p className="mt-2">
                Tell me what {audience.studentName} is studying: the subject, the chapter, and any test coming up with its date. If you have them, attach
                photos of the textbook pages or the syllabus. I will find the topics and suggest a goal for the track.
              </p>
            ) : (
              <p className="mt-2">
                Tell me which exam you are preparing for, the subject and chapters to start with, and your exam date. If you have them, attach the syllabus,
                your notes or a past paper. I will find the topics and suggest a goal for the track.
              </p>
            )}
          </>
        }
        starters={audience.kind === "parent" ? PARENT_STARTERS : LEARNER_STARTERS}
        onStarter={(label) => setChoice(NOT_TAUGHT.includes(label) ? "untaught" : null)}
        placeholder="Describe the track: a subject, a chapter, a test date"
        messages={messages}
        closed={!!createdTrackId}
        error={error}
        onSend={async (fd) => {
          const res = await sendTurn(studentId, fd);
          if (!res.ok) return res.error;
          setMessages(res.messages);
          setPreview(res.preview);
          return null;
        }}
      />

      <PreviewPanel
        preview={preview}
        ready={ready}
        created={!!createdTrackId}
        creating={creating}
        studentId={studentId}
        audience={audience}
        hasDraft={messages.length > 0}
        files={messages.reduce((n, m) => n + m.attachments.length, 0)}
        onCreate={create}
        type={type}
        onType={setChoice}
      />
    </div>
  );
}

function PreviewPanel(props: {
  preview: StoredPreview;
  ready: boolean;
  created: boolean;
  creating: boolean;
  studentId: string;
  audience: TrackAudience;
  hasDraft: boolean;
  /** Files attached in the chat so far. */
  files: number;
  onCreate: () => void;
  type: TrackType;
  onType: (v: TrackType | null) => void;
}) {
  const { preview: p, ready, created } = props;
  const [discarding, startDiscard] = useTransition();
  const parent = props.audience.kind === "parent";
  const childName = props.audience.kind === "parent" ? props.audience.studentName : undefined;
  const missing: string[] = props.hasDraft && !created ? missingForTrack(p) : [];
  const { threshold, exams } = rules.learnFirst.goal;
  const goal = p.goal ? goalLabel(p.goal, rules.goal.newTrackCoverage) : null;
  const facts: { label: string; value: string | null; missing?: boolean }[] = [
    { label: parent ? "Test date" : "Exam date", value: p.testDate ? formatTestDate(p.testDate) : null },
    // On a Learner Track, both stages (owner, 2026-12-30).
    { label: "Goal", value: goal && props.type === "learner" ? `First the basics: ${threshold} / 10 on ${exams} days. Then ${goal}` : goal, missing: missing.includes("Goal") },
    { label: "Material", value: props.files ? `${props.files} ${props.files === 1 ? "file" : "files"}` : null },
    { label: "Each exam", value: `Up to ${rules.exam.maxQuestions} questions` },
  ];
  return (
    <aside aria-label="New track preview" className={SIDE_CARD}>
      <div className="mb-3 flex shrink-0 items-start justify-between gap-3">
        <h2 className={`min-w-0 text-[19px] leading-snug [overflow-wrap:anywhere] ${missing.includes("Name") ? "text-danger-text" : ""}`}>{p.name || (missing.includes("Name") ? "Name still needed" : "New track")}</h2>
        <span className={`shrink-0 rounded px-2 py-1 text-xs font-bold ${ready || created ? "bg-brand text-white" : "bg-pale text-ink-muted"}`}>
          {ready || created ? "Ready" : "Draft"}
        </span>
      </div>
      {!props.hasDraft && <p className="mb-2 shrink-0 text-sm text-ink-muted">Fills in as you chat.</p>}
      <div className={SIDE_CARD_BODY}>
        {/* First, so it shows without scrolling even in a short window; Create track stays below (owner, 2026-11-16). */}
        {rules.learnFirst.enabled && !created && (
          <div className="mb-4 border-b border-line pb-4" role="radiogroup" aria-labelledby="type-q">
            <h3 id="type-q" className="text-sm">
              {childName ? `How should ${childName} start?` : "How do you want to start?"}
            </h3>
            {TRACK_TYPES.map((t) => {
              const on = props.type === t;
              const time = timeOf(t, p.topics.length);
              return (
                <label key={t} className={`mt-2 flex min-h-touch cursor-pointer items-center gap-2 rounded border-2 px-2.5 py-2 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand ${on ? "border-brand bg-page" : "border-line-input"}`}>
                  <span aria-hidden="true" className="w-9 shrink-0 whitespace-nowrap text-center text-[15px] tracking-[-2px]">
                    {TRACK_TYPE[t].icon}
                  </span>
                  <span className="min-w-0 flex-1 text-[13px] leading-snug">
                    <strong className="text-[15px]">{TRACK_TYPE[t].name}</strong> <span className="whitespace-nowrap text-ink-muted">· {TRACK_TYPE[t].kind}</span>
                    <span className="block">
                      {typeIsFor(t, childName)}
                      {time && ` (${time})`}
                    </span>
                  </span>
                  <input type="radio" name="trackType" checked={on} onChange={() => props.onType(t)} className="h-[18px] w-[18px] shrink-0 accent-brand" />
                </label>
              );
            })}
          </div>
        )}
        {/* Owner, 2026-12-11: questions come only from the uploaded pages, so say when some seem to be missing. */}
        {p.materialWarning && !created && (
          <div role="note" className="mb-3 border-l-[3px] border-note-line bg-note-fill px-3 py-2 text-[13px] leading-snug text-note-text">
            <p className="font-bold">Some pages may be missing</p>
            <p className="mt-0.5">{p.materialWarning}</p>
          </div>
        )}
        <dl className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
          {facts.map((f) => (
            <Fragment key={f.label}>
              <dt className={f.missing ? "font-semibold text-danger-text" : "text-ink-muted"}>{f.label}</dt>
              <dd className={`font-semibold ${f.missing ? "text-danger-text" : f.value ? "" : "text-ink-muted"}`}>{f.missing ? (f.value ? `${f.value} (check this)` : "Still needed") : (f.value ?? "—")}</dd>
            </Fragment>
          ))}
        </dl>
        {/* Every topic, scrolling with the rest of the details when the list is long (owner, 2026-12-30). */}
        <div className="mt-3.5 border-t border-line pt-3">
          <h3 className={`text-sm ${missing.includes("Topics found") ? "text-danger-text" : ""}`}>{p.topics.length ? `${p.topics.length} ${p.topics.length === 1 ? "topic" : "topics"}` : "Topics"}</h3>
          {p.topics.length ? (
            <ol className="mt-1 text-sm leading-snug">
              {p.topics.map((t, i) => (
                <li key={i} className="flex gap-2.5 py-1">
                  <span aria-hidden="true" className="w-5 shrink-0 text-right tabular-nums text-ink-muted">
                    {i + 1}
                  </span>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{t.name}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={`text-sm font-semibold ${missing.includes("Topics found") ? "text-danger-text" : "text-ink-muted"}`}>{missing.includes("Topics found") ? "Still needed" : "—"}</p>
          )}
        </div>
      </div>
      <div className={SIDE_CARD_FOOT}>
      {created ? (
        <Link href={`${tracksHref(props.audience)}?created=1`} className="btn-primary mt-4 w-full">
          {trackWords(props.audience).openTracks}
        </Link>
      ) : (
        <>
          <button type="button" className="btn-primary mt-4 w-full" disabled={!ready || props.creating} onClick={props.onCreate}>
            {props.creating ? "Creating…" : "Create track"}
          </button>
          {!ready && props.hasDraft && (
            <p className="mt-2 text-[13px] font-semibold text-danger-text">
              Still needed: {missingForTrack(p).map((m) => (m === "Topics found" ? "topics" : m.toLowerCase())).join(", ")}. Add them in the chat.
            </p>
          )}
          {props.hasDraft && (
            <div className="mt-1 flex items-center justify-between gap-3">
              <span className="text-[13px] text-ink-muted">{ready && !props.creating ? "Or keep changing it in the chat" : ""}</span>
              <button
                type="button"
                className="link min-h-touch shrink-0 text-sm"
                disabled={discarding}
                onClick={() =>
                  startDiscard(async () => {
                    await startOver(props.studentId);
                    props.onType(null);
                    window.location.reload();
                  })
                }
              >
                Start over
              </button>
            </div>
          )}
          {ready && <MobileActionBar label={p.name ?? "New track"} action={props.creating ? "Creating…" : "Create track"} busy={props.creating} onClick={props.onCreate} />}
        </>
      )}
      </div>
    </aside>
  );
}
