"use client";

import { MathText } from "@/components/MathText";
import Link from "next/link";
import { useState, useTransition } from "react";
import { answerPieceCheck, nextPieceQuestion } from "@/app/_actions/missingPiece";
import { ExamLink } from "@/components/exam/ExamLink";
import { BulbIcon } from "@/components/icons";
import { SceneStepper } from "@/components/visuals/SceneStepper";
import type { PieceView, SlotView } from "@/server/missingPieces";

const LETTERS = "ABCD";

/**
 * The missing piece (owner, 2026-12-02), full screen like an exam: 1 the idea and the learner's own wrong answers,
 * 2 the key idea with a step-through picture, 3 four check questions (all four right, a miss brings a new question
 * on the same idea), 4 the exam opens. Answers are marked on the server; the right option is only sent after a choice.
 */
export function PieceLesson({ piece, back }: { piece: PieceView; back: string }) {
  const [step, setStep] = useState(piece.passed ? 4 : 1);
  const [slots, setSlots] = useState<SlotView[]>(piece.slots);
  const [passed, setPassed] = useState(piece.passed);
  const examNo = piece.exam?.number;
  const go = (n: number) => {
    setStep(n);
    window.scrollTo(0, 0);
  };
  const right = slots.filter((s) => s.done).length;
  const extra = slots.reduce((a, s) => a + s.misses, 0);
  const examWords = examNo ? `exam ${examNo}` : "your next exam";

  return (
    <div>
      <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-line bg-card px-4 md:px-8">
        <div className="flex min-w-0 items-center gap-3.5 font-semibold">
          <Link href={back} className="flex min-h-touch shrink-0 items-center text-brand">
            ← Exams
          </Link>
          <span className="truncate">{piece.trackName} · The missing piece</span>
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted" aria-label={`Step ${step} of 4`}>
          <span className="hidden sm:inline">{step} of 4</span>
          {[1, 2, 3, 4].map((i) => (
            <i key={i} className={`block h-1.5 w-7 rounded-full ${i <= step ? "bg-brand" : "bg-pale-2"}`} />
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-[860px] px-4 pb-16 pt-9 md:px-6">
        {step === 1 && (
          <section aria-labelledby="s1">
            <Kicker bulb>The missing piece · {piece.topicName}</Kicker>
            <h1 id="s1" className="mb-2.5 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              <MathText text={piece.lesson.title} />
            </h1>
            <p className="text-lg leading-relaxed"><MathText text={piece.lesson.lead} /></p>
            <div className="card mt-5">
              <ol className="list-decimal space-y-1.5 pl-5 text-[17px] leading-relaxed">
                {piece.lesson.points.map((p, i) => (
                  <li key={i}><MathText text={p} /></li>
                ))}
              </ol>
            </div>
            {piece.evidence.length > 0 && (
              <div className="card mt-5">
                <h2 className="mb-1.5 text-xl">Where it tripped you up</h2>
                <table className="w-full border-collapse text-[15px]">
                  <thead>
                    <tr className="text-left text-[13px] text-ink-muted">
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-semibold">Exam</th>
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-semibold">Question</th>
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-semibold">You wrote</th>
                      <th scope="col" className="border-b border-line px-2 py-2.5 font-semibold">Right answer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {piece.evidence.map((e, i) => (
                      <tr key={i} className="align-top">
                        <td className="border-b border-line px-2 py-2.5 font-semibold text-ink-muted">{e.exam}</td>
                        <td className="border-b border-line px-2 py-2.5"><MathText text={e.question} /></td>
                        <td className="border-b border-line px-2 py-2.5 text-danger-text">{e.given ? <MathText text={e.given} /> : "(left blank)"}</td>
                        <td className="border-b border-line px-2 py-2.5">
                          <span className="font-semibold text-paper-select"><MathText text={e.expected} /></span>
                          {e.fix && <span className="mt-1 block text-sm text-ink-muted"><MathText text={e.fix} /></span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Nav next={() => go(2)} nextLabel="Next: the key idea" />
          </section>
        )}

        {step === 2 && (
          <section aria-labelledby="s2">
            <Kicker>The key idea</Kicker>
            <h1 id="s2" className="mb-2.5 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              <MathText text={piece.lesson.keyIdea.title} />
            </h1>
            <p className="text-lg leading-relaxed"><MathText text={piece.lesson.keyIdea.lead} /></p>
            <div className="card mt-5">
              {piece.scene ? (
                <SceneStepper scene={piece.scene} />
              ) : (
                <ol className="list-decimal space-y-1.5 pl-5 text-[17px] leading-relaxed">
                  {piece.lesson.points.map((p, i) => (
                    <li key={i}><MathText text={p} /></li>
                  ))}
                </ol>
              )}
            </div>
            <Nav back={() => go(1)} next={() => go(3)} nextLabel="Next: check it" />
          </section>
        )}

        {step === 3 && (
          <section aria-labelledby="s3">
            <Kicker>Check it</Kicker>
            <h1 id="s3" className="mb-2.5 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              Get all four right to open {examWords}.
            </h1>
            <p className="text-lg leading-relaxed">These don&apos;t count towards your score. Miss one and you&apos;ll get a new question on the same idea.</p>
            <div className="card mt-5">
              {slots.map((s, i) => (
                <Slot
                  key={`${i}-${s.question}`}
                  index={i}
                  slot={s}
                  pieceId={piece.id}
                  onChange={(next, nowPassed) => {
                    setSlots((all) => all.map((x, j) => (j === i ? next : x)));
                    if (nowPassed) setPassed(true);
                  }}
                />
              ))}
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="btn-outline h-[52px] px-6" onClick={() => go(2)}>
                Back
              </button>
              <span className="font-semibold" aria-live="polite">
                {right} of 4 right
              </span>
              <button type="button" className="btn-primary h-[52px] px-6" disabled={!passed} onClick={() => go(4)}>
                Open {examWords}
              </button>
            </div>
          </section>
        )}

        {step === 4 && (
          <section aria-labelledby="s4">
            <Kicker>{examNo ? `Exam ${examNo} is open` : "Done"}</Kicker>
            <h1 id="s4" className="mb-2.5 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              All four right.
            </h1>
            <p className="text-lg leading-relaxed">
              {extra === 0
                ? `First try on every one. Your next exam has questions on ${piece.topicName}, so you can show it there.`
                : `You needed ${extra} extra question${extra === 1 ? "" : "s"} to get there, and that's how it should work. Your next exam has questions on ${piece.topicName}.`}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <button type="button" className="btn-outline h-[52px] px-6" onClick={() => go(1)}>
                See it again
              </button>
              {piece.exam ? (
                <ExamLink href={`/exam/${piece.exam.id}`} className="btn-primary h-[52px] px-6">
                  Start exam {piece.exam.number}
                </ExamLink>
              ) : (
                <Link href={back} className="btn-primary h-[52px] px-6">
                  Back to exams
                </Link>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function Kicker({ children, bulb }: { children: React.ReactNode; bulb?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 text-[13px] font-bold uppercase tracking-[0.06em] text-ink-muted">
      {bulb && (
        <span className="text-piece">
          <BulbIcon size={16} />
        </span>
      )}
      {children}
    </div>
  );
}

function Nav({ back, next, nextLabel }: { back?: () => void; next: () => void; nextLabel: string }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      {back ? (
        <button type="button" className="btn-outline h-[52px] px-6" onClick={back}>
          Back
        </button>
      ) : (
        <span />
      )}
      <button type="button" className="btn-primary h-[52px] px-6" onClick={next}>
        {nextLabel}
      </button>
    </div>
  );
}

function Slot({ index, slot, pieceId, onChange }: { index: number; slot: SlotView; pieceId: string; onChange: (s: SlotView, passed: boolean) => void }) {
  const [pending, start] = useTransition();
  const answered = !!slot.result;
  const qid = `cq${index}`;
  return (
    <div className="border-t border-line py-5 first:border-t-0 first:pt-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-semibold text-ink-muted">
          {index + 1} · {slot.about}
        </span>
        <span className={`whitespace-nowrap text-[13px] font-bold ${slot.done ? "text-ok-text" : "text-ink-muted"}`}>{slot.done ? "✓ Done" : slot.misses ? `Try ${slot.misses + 1}` : "To do"}</span>
      </div>
      <p id={qid} className="my-1.5 font-paper text-lg">
        <MathText text={slot.question} />
      </p>
      <div role="group" aria-labelledby={qid}>
        {slot.options.map((o, j) => {
          const isRight = answered && j === slot.result!.rightIndex;
          const isWrong = answered && j === slot.result!.chose && !isRight;
          return (
            <button
              key={j}
              type="button"
              disabled={answered || pending}
              onClick={() =>
                start(async () => {
                  const res = await answerPieceCheck(pieceId, index, j);
                  if (res) onChange(res.slot, res.passed);
                })
              }
              className="my-0.5 flex min-h-[48px] w-full items-center gap-3 rounded border border-transparent px-2.5 py-1.5 text-left font-paper text-[17px] text-paper-ink hover:enabled:border-line-input focus-visible:border-line-input disabled:cursor-default"
            >
              <span
                className={`flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full border-[1.5px] font-sans text-sm font-semibold ${
                  isRight ? "border-paper-select bg-paper-select text-white" : isWrong ? "border-paper-wrong bg-paper-wrong text-white" : "border-paper-circle text-paper-muted"
                }`}
              >
                {LETTERS[j]}
              </span>
              <span><MathText text={o} /></span>
            </button>
          );
        })}
      </div>
      {answered && (
        <p className={`mt-2 rounded px-3 py-2.5 text-[15px] ${slot.done ? "bg-ok-fill text-ok-text" : "bg-danger-fill text-danger-text"}`} aria-live="polite">
          {slot.done ? "✓" : "✗"} <MathText text={slot.result!.why} />
        </p>
      )}
      {answered && !slot.done && (
        <button
          type="button"
          className="btn-outline mt-2.5 min-h-touch border-brand px-4 text-brand"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await nextPieceQuestion(pieceId, index);
              if (res) onChange(res.slot, false);
            })
          }
        >
          Try a new question on this
        </button>
      )}
    </div>
  );
}
