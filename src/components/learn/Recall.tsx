"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { answerRecallQuestion } from "@/app/_actions/learnFirst";
import { MathText } from "@/components/MathText";
import { useHindiTyping } from "@/components/exam/useHindiTyping";
import { rules } from "@/config/rules";
import type { RecallMode, RecallQuestion, RecallView } from "@/server/learnRecall";

type Reply = { correct: boolean; answer: string; reason: string | null; known: boolean };

/**
 * Questions answered from memory, one at a time (owner, 2027-01-02): the answer is typed and marked on the server, and
 * the right one is shown after it. In the sort before the lessons it isn't shown: the lesson teaches it.
 */
export function Recall({ trackId, mode, start, moved, onAnswered, onDone, lang }: {
  trackId: string;
  mode: RecallMode;
  /** The round or the facts due, as they stood when the page opened; the sort gives its questions in `list`. */
  start: { view: RecallView } | { list: RecallQuestion[] };
  moved: () => void;
  onAnswered?: (q: RecallQuestion, correct: boolean) => void;
  onDone: (view: RecallView | null) => void;
  lang?: string;
}) {
  const [view, setView] = useState<RecallView | null>("view" in start ? start.view : null);
  // Kept from the first render: the page's own copy refreshes while the questions are being answered.
  const [list] = useState("list" in start ? start.list : []);
  const [at, setAt] = useState(0);
  const [reply, setReply] = useState<Reply | null>(null);
  const [after, setAfter] = useState<RecallView | null>(null);
  const [text, setText] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, run] = useTransition();
  const next = useRef<HTMLButtonElement>(null);
  const q = mode === "sort" ? list[at] : view?.next;
  useEffect(() => {
    if (reply) next.current?.focus();
    else document.getElementById("recall")?.focus();
  }, [reply, q?.lessonId, q?.index]);
  if (!q) return null;

  const nextSort = () => {
    if (at + 1 < list.length) setAt(at + 1);
    else onDone(null);
  };
  const send = (typed: string) =>
    run(async () => {
      setFailed(false);
      const r = await answerRecallQuestion(trackId, mode, q.lessonId, q.index, typed).catch(() => null);
      moved();
      if (r?.ok) {
        setReply({ correct: r.correct, answer: r.answer, reason: r.reason, known: !!typed.trim() });
        setAfter(r.view);
        onAnswered?.(q, r.correct);
      } else if (r?.stale) {
        // Answered in another tab: on with what is asked now.
        setText("");
        if (mode === "sort") nextSort();
        else if (r.view?.next) setView(r.view);
        else onDone(r.view);
      } else setFailed(true);
    });
  const goOn = () => {
    setReply(null);
    setText("");
    window.scrollTo(0, 0);
    if (mode === "sort") return nextSort();
    if (after?.next) setView(after);
    else onDone(after);
  };
  const last = mode === "sort" ? at + 1 >= list.length : !after?.next;

  return (
    <div className="card mt-5">
      <p className="text-[13px] font-semibold text-ink-muted">
        {q.topicName}
        {mode === "sort" ? ` · ${at + 1} of ${list.length}` : ` · ${view!.left} to go`}
        {mode === "round" && q.back && " · back again"}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim() && !reply && !pending) send(text);
        }}
      >
        <label htmlFor="recall" className="my-2 block font-paper text-xl">
          <MathText text={q.question} />
        </label>
        <AnswerBox key={`${q.lessonId}-${q.index}-${q.back}-${view?.left}-${at}`} question={q.question} value={text} onText={setText} locked={!!reply || pending} lang={lang} />
        {!reply && (
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button type="submit" className="btn-primary h-12 px-6" disabled={pending || !text.trim()}>
              {pending ? "Checking…" : "Check"}
            </button>
            <button type="button" className="btn-outline h-12 px-5" disabled={pending} onClick={() => send("")}>
              I don&apos;t know
            </button>
          </div>
        )}
      </form>
      <div aria-live="polite">
        {failed && <p className="mt-3 text-sm font-semibold text-danger-text">Your answer couldn&apos;t be checked. Please try again.</p>}
        {reply && (
          <div className={`mt-4 rounded px-3.5 py-3 text-[16px] ${reply.correct ? "bg-ok-fill text-ok-text" : "bg-danger-fill text-danger-text"}`}>
            {mode === "sort" ? (
              <p>{reply.correct ? "✓ You know this already. Its lesson will be short." : "Not yet. The lesson teaches it."}</p>
            ) : (
              <>
                <p className="font-semibold">
                  {reply.correct ? "✓ " : "✗ "}
                  <MathText text={reply.answer} />
                </p>
                {reply.reason && (
                  <p className="mt-1">
                    <MathText text={reply.reason} />
                  </p>
                )}
                {!reply.correct && !last && <p className="mt-1">It comes back in a little while.</p>}
              </>
            )}
          </div>
        )}
      </div>
      {reply && (
        <button ref={next} type="button" className="btn-primary mt-4 h-12 px-6" onClick={goOn}>
          {last ? "Go on" : "Next question"}
        </button>
      )}
    </div>
  );
}

/** The typed answer, with Hindi typing on a Hindi track as on the exam paper. */
function AnswerBox({ question, value, onText, locked, lang }: { question: string; value: string; onText: (t: string) => void; locked: boolean; lang?: string }) {
  const hindi = useHindiTyping({ on: lang === "hi", prompt: question, value, maxLength: rules.learnFirst.recall.maxTyped, measure: false, onText, onBlurText: () => {} });
  return (
    <>
      <input
        id="recall"
        type="text"
        {...hindi.box}
        value={value}
        maxLength={rules.learnFirst.recall.maxTyped}
        placeholder={hindi.placeholder}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        readOnly={locked}
        className="h-12 w-full rounded border border-line-input bg-card px-3.5 font-paper text-lg read-only:bg-page"
      />
      {!locked && hindi.strip}
    </>
  );
}
