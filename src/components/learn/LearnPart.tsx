"use client";

import Link from "next/link";
import { TrackMark } from "@/components/tracks/TrackPicture";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { answerLessonCheck } from "@/app/_actions/learnFirst";
import { rules } from "@/config/rules";
import { ExamIcon } from "@/components/ExamIcon";
import { ExamLink } from "@/components/exam/ExamLink";
import { MathText } from "@/components/MathText";
import { Preparing } from "@/components/Preparing";
import { Recall } from "./Recall";
import { useLearnTime } from "./useLearnTime";
import { SceneStepper } from "@/components/visuals/SceneStepper";
import type { AskedQuestion } from "@/domain/learnFirst";
import { usesOwnScript } from "@/domain/subjectStyle";
import type { LearnView, LessonView } from "@/server/learnFirst";

const LETTERS = "ABCD";

/** `lang` for a text wholly in the track's language ("राम ने रोटी खाई।"), so it is read out right; lessons mix it with English. */
const langOf = (text: string, code?: string) => (code && usesOwnScript(code) && !/[a-z]/i.test(text) && /\p{L}/u.test(text) ? code : undefined);

/**
 * Learn first (owner, 2026-12-30): a part's lessons one after another. Each topic is a page to read, then two quick
 * checks. A miss brings the idea again in simpler words and one more question, then the learner moves on. The part's
 * exam opens at the end.
 *
 * Around them, answers from memory (owner, 2027-01-02): first what was missed on earlier days, then one question per topic
 * to see what is known already, and after the lessons a round where a miss comes back. Answers are marked on the server; the right option is only sent after a choice.
 */
export function LearnPart({ view, back, from, dueOnly = false }: { view: LearnView; back: string; from?: string; /** Only what comes back today. */ dueOnly?: boolean }) {
  const router = useRouter();
  const live = view.live;
  const [dueDone, setDueDone] = useState(!(dueOnly || live) || !view.due.left);
  const unsorted = live && !view.weak ? view.lessons.filter((l) => l.sort && !l.sort.result && !l.done && l.checks.every((c) => c.asked.length < 2 && !c.asked[0]?.result)) : [];
  const [toSort] = useState(unsorted);
  const [sortDone, setSortDone] = useState(!toSort.length);
  const [sorted, setSorted] = useState<Record<string, boolean>>({});
  const [full, setFull] = useState<Record<string, boolean>>({});
  const [roundDone, setRoundDone] = useState(false);
  // Answers given here win over the page's copy, which refreshes while the exam or a picture is on its way.
  const [answered, setAnswered] = useState<Record<string, LessonView>>({});
  const lessons = view.lessons.map((l) => (answered[l.id] ? { ...answered[l.id]!, scene: l.scene, drawing: l.drawing } : l));
  const firstOpen = view.lessons.findIndex((l) => !l.done);
  // Two steps per topic (read, check), then the end.
  const [step, setStep] = useState(firstOpen < 0 ? view.lessons.length * 2 : firstOpen * 2);
  const end = step >= lessons.length * 2;
  const lesson = lessons[Math.floor(step / 2)];
  const checking = step % 2 === 1;
  const moved = useLearnTime(view.trackId);
  const go = (n: number) => {
    moved();
    setStep(n);
    window.scrollTo(0, 0);
  };
  const shelfHref = (s: LearnView["shelf"][number]) => `/learn/${view.trackId}?${s.round ? `round=${s.round}` : `part=${s.part}`}${from ? `&from=${from}` : ""}`;
  const title = view.weak ? "Your weak topics" : `Part ${view.part} of ${view.parts}`;
  const leaveDue = () => {
    if (!dueOnly) return setDueDone(true);
    // The cards there were drawn with the questions still to answer.
    router.push(back);
    router.refresh();
  };
  const allDone = lessons.every((l) => l.done);
  const phase = !dueDone ? "due" : !sortDone && !end ? "sort" : end && allDone && live && !roundDone && view.recall && view.recall.left > 0 ? "round" : end ? "end" : "lesson";
  const known = (l: LessonView) => sorted[l.id] ?? l.sort?.result === "right";

  return (
    <div>
      <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-line bg-card px-4 md:px-8">
        <div className="flex min-w-0 items-center gap-3.5 font-semibold">
          <Link href={back} className="flex min-h-touch shrink-0 items-center text-brand">
            ← {from === "tracks" ? "Tracks" : "Today"}
          </Link>
          <TrackMark name={view.trackName} colorIndex={view.colorIndex} cover={view.cover} />
          <span className="truncate">
            {view.trackName} · {title}
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-ink-muted" aria-label={phase === "due" || phase === "sort" || phase === "round" ? "Answers from memory" : end ? "All topics" : `Topic ${Math.floor(step / 2) + 1} of ${lessons.length}`}>
          <span className="hidden sm:inline">{phase === "due" || phase === "sort" || phase === "round" ? "From memory" : end ? "Done" : `Topic ${Math.floor(step / 2) + 1} of ${lessons.length}`}</span>
          {lessons.map((l, i) => (
            <i key={l.id} className={`block h-1.5 w-7 rounded-full ${i * 2 <= step ? "bg-brand" : "bg-pale-2"}`} />
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-[860px] px-4 pb-16 pt-9 md:px-6">
        {phase === "due" && (
          <section aria-labelledby="due-h">
            <Kicker>{view.quick ? "From memory" : "From earlier days"}</Kicker>
            <h1 id="due-h" className="mb-2 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              First, what you missed before
            </h1>
            <p className="text-lg leading-relaxed">{view.quick ? "Answer from memory. A miss comes back until you get it right." : "Answer from memory. What you get right comes back later, after a longer gap."}</p>
            <Recall trackId={view.trackId} mode="due" start={{ view: view.due }} moved={moved} lang={view.language?.code} onDone={leaveDue} />
            {!dueOnly && (
              <button type="button" className="link mt-4 min-h-touch font-semibold" onClick={() => setDueDone(true)}>
                Skip to the lessons
              </button>
            )}
          </section>
        )}

        {phase === "sort" && (
          <section aria-labelledby="sort-h">
            <Kicker>{title}</Kicker>
            <h1 id="sort-h" className="mb-2 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              What do you know already?
            </h1>
            <p className="text-lg leading-relaxed">One question on each topic before its lesson. It&apos;s fine not to know. These don&apos;t count towards any score.</p>
            <Recall
              trackId={view.trackId}
              mode="sort"
              start={{ list: toSort.map((l) => ({ lessonId: l.id, index: 0, topicName: l.topicName, question: l.sort!.question, back: false })) }}
              moved={moved}
              lang={view.language?.code}
              onAnswered={(q, correct) => setSorted((all) => ({ ...all, [q.lessonId]: correct }))}
              onDone={() => setSortDone(true)}
            />
          </section>
        )}

        {phase === "round" && (
          <section aria-labelledby="round-h">
            <Kicker>{title}</Kicker>
            <h1 id="round-h" className="mb-2 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              Now from memory
            </h1>
            <p className="text-lg leading-relaxed">Type each answer without looking back. A miss comes back until you get it right twice. Then the exam opens.</p>
            <Recall trackId={view.trackId} mode="round" start={{ view: view.recall! }} moved={moved} lang={view.language?.code} onDone={() => { setRoundDone(true); router.refresh(); }} />
          </section>
        )}

        {phase === "lesson" && lesson && !checking && (
          <section aria-labelledby="lesson-h">
            <Kicker lang={langOf(lesson.topicName, view.language?.code)}>{lesson.topicName}</Kicker>
            <h1 id="lesson-h" className="mb-4 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              <MathText text={lesson.lesson.idea} />
            </h1>
            {known(lesson) && !full[lesson.id] && (
              <p className="text-lg leading-relaxed">
                You knew this one, so here is the short version.{" "}
                <button type="button" className="link min-h-touch font-semibold" onClick={() => setFull((all) => ({ ...all, [lesson.id]: true }))}>
                  Show the full lesson
                </button>
              </p>
            )}
            {(!known(lesson) || full[lesson.id]) && <div className="space-y-3.5 text-lg leading-relaxed">
              {lesson.lesson.explain.map((p, i) => (
                <p key={i}>
                  <MathText text={p} />
                </p>
              ))}
            </div>}
            {lesson.scene ? (
              <div className="card mt-5">
                <SceneStepper scene={lesson.scene} />
              </div>
            ) : (
              lesson.drawing && <p className="mt-4 text-sm text-ink-muted">A picture for this topic is being drawn. It appears here by itself.</p>
            )}
            <div className="card mt-5">
              <h2 className="text-lg">For example</h2>
              <p className="mt-1 text-[17px] leading-relaxed">
                <MathText text={lesson.lesson.example} />
              </p>
            </div>
            <div className="card mt-5">
              <h2 className="text-lg">Three things to remember</h2>
              <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[17px] leading-relaxed">
                {lesson.lesson.remember.map((p, i) => (
                  <li key={i}>
                    <MathText text={p} />
                  </li>
                ))}
              </ol>
            </div>
            <Nav back={step > 0 ? () => go(step - 1) : undefined} next={() => go(step + 1)} nextLabel="Next: two quick checks" />
          </section>
        )}

        {phase === "lesson" && lesson && checking && (
          <section aria-labelledby="check-h">
            <Kicker lang={langOf(lesson.topicName, view.language?.code)}>{lesson.topicName}</Kicker>
            <h1 id="check-h" className="mb-2 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              Two quick checks
            </h1>
            <p className="text-lg leading-relaxed">These don&apos;t count towards any score.</p>
            <div className="card mt-5">
              {lesson.checks.map((c, i) => (
                <div key={i} className="border-t border-line py-5 first:border-t-0 first:pt-1">
                  <p className="text-[13px] font-semibold text-ink-muted">
                    {i + 1} · {c.about}
                  </p>
                  {c.asked.map((q, k) => (
                    <div key={k}>
                      {k === 1 && lesson.simpler && (
                        <div className="my-3 border-l-[3px] border-note-line bg-note-fill px-3.5 py-3 text-[16px] leading-relaxed">
                          <p className="font-semibold">Put another way</p>
                          <p>
                            <MathText text={lesson.simpler} />
                          </p>
                        </div>
                      )}
                      <Question
                        id={`c${i}-${k}`}
                        q={q}
                        lang={view.language?.code}
                        onChoose={async (choice) => {
                          const next = await answerLessonCheck(lesson.id, i, choice);
                          moved();
                          if (next) setAnswered((all) => ({ ...all, [lesson.id]: next }));
                        }}
                      />
                    </div>
                  ))}
                </div>
              ))}
            </div>
            <Nav back={() => go(step - 1)} next={() => go(step + 1)} disabled={!lesson.done} nextLabel={step + 1 >= lessons.length * 2 ? view.weak ? "Finish" : "Finish this part" : `Next: ${lessons[(step + 1) / 2]!.topicName}`} />
            {!lesson.done && <p className="mt-2 text-right text-sm text-ink-muted">Answer both checks to go on.</p>}
          </section>
        )}

        {phase === "end" && (
          <section aria-labelledby="end-h">
            <Kicker>{title}</Kicker>
            <h1 id="end-h" className="mb-3 mt-1.5 text-[23px] leading-tight md:text-[28px]">
              {allDone ? view.weak ? "You've learned these topics." : "You've learned this part." : "Some checks are still to do."}
            </h1>
            <div className="card">
              <h2 className="text-lg">In one line each</h2>
              <ul className="mt-2 space-y-2 text-[17px] leading-relaxed">
                {lessons.map((l, i) => (
                  <li key={l.id}>
                    <button type="button" className="link min-h-touch text-left font-semibold" onClick={() => go(i * 2)}>
                      {l.topicName}
                    </button>
                    <span className="block">
                      <MathText text={l.lesson.idea} />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {live && allDone && view.recallWriting && !view.recall && <Preparing className="mt-6 max-w-[420px]" label="Questions from memory are being prepared" note="Usually ready within a minute. They appear here by themselves." />}
            {live && allDone && !(view.recallWriting && !view.recall) && (
              <div className="mt-6">
                {view.exam ? (
                  <>
                    <p className="mb-3 text-lg">{view.weak ? "Now an exam on these topics, mostly typed answers." : view.quick ? "Now a short exam on what you've learned." : "Now an easier exam on what you've learned."} It doesn&apos;t need to be perfect: {rules.learnFirst.goal.threshold} out of 10 is a good start.</p>
                    <ExamLink href={`/exam/${view.exam.id}`} className="btn-primary h-[52px] px-6">
                      <ExamIcon kind="easier" />
                      Start exam {view.exam.number}
                    </ExamLink>
                  </>
                ) : view.examWriting ? (
                  <Preparing className="max-w-[420px]" label="Your exam is being prepared" note="Usually ready within a minute. It appears here by itself." />
                ) : (
                  <p className="text-ink-muted">Your exam isn&apos;t ready yet. It will be on Today when it is.</p>
                )}
              </div>
            )}
            {view.shelf.length > 1 && (
              <nav aria-label="Lessons so far" className="mt-7 flex flex-wrap items-center gap-x-4">
                <span className="text-sm text-ink-muted">Read again:</span>
                {view.shelf.map((s) =>
                  s.here ? (
                    <span key={s.label} aria-current="page" className="flex min-h-touch items-center font-semibold">
                      {s.label}
                    </span>
                  ) : (
                    <Link key={s.label} href={shelfHref(s)} className="link flex min-h-touch items-center font-semibold">
                      {s.label}
                    </Link>
                  ),
                )}
              </nav>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

const Kicker = ({ children, lang }: { children: React.ReactNode; lang?: string }) => <div lang={lang} className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-muted">{children}</div>;

function Nav({ back, next, nextLabel, disabled = false }: { back?: () => void; next: () => void; nextLabel: string; disabled?: boolean }) {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
      {back ? (
        <button type="button" className="btn-outline h-[52px] px-6" onClick={back}>
          Back
        </button>
      ) : (
        <span />
      )}
      <button type="button" className="btn-primary min-h-[52px] px-6" disabled={disabled} onClick={next}>
        {nextLabel}
      </button>
    </div>
  );
}

function Question({ id, q, lang, onChoose }: { id: string; q: AskedQuestion; lang?: string; onChoose: (choice: number) => Promise<void> }) {
  const [pending, start] = useTransition();
  const right = q.result && q.result.chose === q.result.rightIndex;
  return (
    <div>
      <p id={id} lang={langOf(q.question, lang)} className="my-1.5 font-paper text-lg">
        <MathText text={q.question} />
      </p>
      <div role="group" aria-labelledby={id}>
        {q.options.map((o, j) => {
          const isRight = q.result && j === q.result.rightIndex;
          const isWrong = q.result && j === q.result.chose && !isRight;
          return (
            <button
              key={j}
              type="button"
              disabled={!!q.result || pending}
              onClick={() => start(() => onChoose(j))}
              className="my-0.5 flex min-h-[48px] w-full items-center gap-3 rounded border border-transparent px-2.5 py-1.5 text-left font-paper text-[17px] text-paper-ink hover:enabled:border-line-input focus-visible:border-line-input disabled:cursor-default"
            >
              <span
                className={`flex h-[30px] w-[30px] flex-none items-center justify-center rounded-full border-[1.5px] font-sans text-sm font-semibold ${
                  isRight ? "border-paper-select bg-paper-select text-white" : isWrong ? "border-paper-wrong bg-paper-wrong text-white" : "border-paper-circle text-paper-muted"
                }`}
              >
                {LETTERS[j]}
              </span>
              <span lang={langOf(o, lang)}>
                <MathText text={o} />
              </span>
            </button>
          );
        })}
      </div>
      {q.result && (
        <p className={`mt-2 rounded px-3 py-2.5 text-[15px] ${right ? "bg-ok-fill text-ok-text" : "bg-danger-fill text-danger-text"}`} aria-live="polite">
          {right ? "✓" : "✗"} <MathText text={q.result.why} />
        </p>
      )}
    </div>
  );
}
