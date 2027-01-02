import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { rules } from "@/config/rules";
import { closeTestPrep, reopenTestPrep, retryTestPrep, startNewTestPrep, startNextRound, startTestPrep } from "@/app/_actions/testPrep";
import { Breadcrumb } from "@/components/Breadcrumb";
import { ExamIcon } from "@/components/ExamIcon";
import { ExamLink } from "@/components/exam/ExamLink";
import { MathText } from "@/components/MathText";
import { Preparing } from "@/components/Preparing";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { PrintButton } from "@/components/testPrep/PrintButton";
import { requirePractice } from "@/server/auth/current";
import { getTestPrepView, type TestPrepView } from "@/server/testPrep";

export const metadata: Metadata = { title: "Test prep · owlrnd" };
export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Test prep (owner, 2026-12-10; docs/plan-test-prep.md): papers on a finished track's hardest topics, practice rounds
// until every weak topic is cleared, then mock tests until one gets full marks, and "Before your test", one page of
// the points most often got wrong.
export default async function TestPrepPage({ params }: { params: Promise<{ trackId: string }> }) {
  const { actor } = await requirePractice();
  const { trackId } = await params;
  const view = await getTestPrepView(actor, trackId);
  if (!view) notFound();
  const { track, prep } = view;
  const waiting = !!prep && ((prep.writingRound !== null && !prep.hold && !prep.writeFailed) || prep.sheetState === "writing" || prep.rounds.some((r) => r.status === "marking" || r.status === "submitted"));

  return (
    <>
      {waiting && <RefreshWhileWaiting />}
      <div className="print:hidden">
        <Breadcrumb items={[{ label: "Tracks", href: "/tracks" }, { label: track.name }, { label: "Test prep" }]} />
      </div>
      <h1 className="text-[32px] leading-tight">Test prep</h1>
      <p className="mt-1 max-w-[760px] text-[17px] text-ink-muted print:hidden">
        {track.name}. Practice on the topics you found hardest until each one is cleared, then a mock test like the real one, and a sheet to read
        before your test. Your goal stays reached whatever you score.
      </p>

      {!prep ? (
        <section className="card mt-6 max-w-[640px]" aria-label="Start test prep">
          <ul className="list-disc space-y-1.5 pl-5 text-[16px]">
            <li>Round 1: {rules.testPrep.questions} questions, most on the topics you missed most often</li>
            <li>Then short rounds until each of those topics is right {rules.testPrep.clearStreak} times in a row</li>
            <li>Then a mock test on all your topics: {track.goalScore} / 10 or more and you&apos;re ready</li>
            <li>Before your test: the points you most often get wrong, on one page</li>
          </ul>
          <form action={startTestPrep.bind(null, track.id)} className="mt-5">
            <button className="btn-primary h-12 px-6">Start test prep</button>
          </form>
        </section>
      ) : (
        // On paper the rounds are left off, so the sheet takes the whole page instead of the first grid column.
        <div className="mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] print:mt-4 print:block">
          <Rounds trackId={track.id} prep={prep} canStartNew={view.canStartNew} canContinue={view.canContinue} goalScore={track.goalScore} />
          <Sheet prep={prep} />
        </div>
      )}
    </>
  );
}

function Rounds({
  trackId,
  prep,
  canStartNew,
  canContinue,
  goalScore,
}: {
  trackId: string;
  prep: NonNullable<TestPrepView["prep"]>;
  canStartNew: boolean;
  canContinue: boolean;
  goalScore: number;
}) {
  const last = prep.rounds[prep.rounds.length - 1];
  const next = (last?.round ?? 0) + 1;
  const need = rules.testPrep.clearStreak;
  const open = prep.topics.filter((t) => !t.cleared);
  const roundName = (r: { round: number; kind: string }) => (r.kind === "mock" ? `Round ${r.round} · mock test` : `Round ${r.round}`);
  return (
    <div className="flex flex-col gap-8 print:hidden">
      {prep.ready && (
        <p className="rounded border-2 border-brand bg-pale-2 px-4 py-3 text-[16px] font-semibold text-brand" role="status">
          {prep.step === "full_marks"
            ? `Ready for your test: full marks on the mock test. Well done!`
            : `Ready for your test: mock test ${prep.ready.score} / 10. Keep going for full marks.`}
        </p>
      )}

      {prep.topics.length > 0 && (
        <section aria-labelledby="topics-h">
          <h2 id="topics-h" className="mb-1 text-xl">
            Your topics to clear
          </h2>
          <p className="mb-3 text-[15px] text-ink-muted">Each one is cleared when you get it right {need} times in a row. A miss starts it again.</p>
          <ul className="divide-y divide-line rounded border border-line bg-card">
            {prep.topics.map((t) => (
              <li key={t.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <span className="min-w-[180px] flex-1 font-semibold">{t.name}</span>
                {t.cleared ? (
                  <span className="text-sm font-semibold text-brand">✓ Cleared</span>
                ) : (
                  <span className="flex items-center gap-2 text-sm text-ink-muted">
                    <span aria-hidden="true" className="flex gap-1">
                      {Array.from({ length: need }, (_, i) => (
                        <span key={i} className={`h-3 w-3 rounded-full border-[1.5px] border-brand ${i < t.streak ? "bg-brand" : "bg-card"}`} />
                      ))}
                    </span>
                    <span>
                      {t.streak} of {need} right in a row{t.stuck ? " · with a How it works note next" : ""}
                    </span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="rounds-h">
        <h2 id="rounds-h" className="mb-3 text-xl">
          Your papers
        </h2>
        <ol className="divide-y divide-line rounded border border-line bg-card">
          {prep.rounds.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4">
              <span className="min-w-[200px] flex-1">
                <span className="block font-semibold">{roundName(r)}</span>
                <span className="block text-sm text-ink-muted">
                  {plural(r.questionCount, "question")} {r.kind === "mock" ? "on all your topics" : r.round === 1 ? "on your hardest topics" : "on topics not cleared yet"}
                </span>
              </span>
              {r.status === "marked" ? (
                <span className="flex flex-wrap items-center gap-x-4">
                  <span className="text-xl font-semibold">{r.score} / 10</span>
                  <Link href={`/exam/${r.id}/result`} className="link flex min-h-touch items-center text-sm font-semibold" aria-label={`Result of ${roundName(r).toLowerCase()}`}>
                    Result
                  </Link>
                  <a href={`/exam/${r.id}/marked`} className="link flex min-h-touch items-center text-sm font-semibold" aria-label={`Marked paper of ${roundName(r).toLowerCase()}`}>
                    Marked paper
                  </a>
                </span>
              ) : r.status === "ready" || r.status === "in_progress" ? (
                <ExamLink href={`/exam/${r.id}`} className="btn-primary h-12 px-6">
                  <ExamIcon kind={r.kind === "mock" ? "mock" : "round"} />
                  {`${r.status === "in_progress" ? "Continue" : "Start"} ${r.kind === "mock" ? "mock test" : `round ${r.round}`}`}
                </ExamLink>
              ) : (
                <span className="text-sm text-ink-muted">Marking…</span>
              )}
            </li>
          ))}
          {prep.writingRound !== null && (
            <li className="px-5 py-4">
              {prep.writeFailed ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="font-semibold">{roundName({ round: prep.writingRound, kind: prep.writingKind })} couldn&apos;t be written.</p>
                  <form action={retryTestPrep.bind(null, trackId, prep.id)}>
                    <button className="link min-h-touch font-semibold">Try again</button>
                  </form>
                </div>
              ) : (
                <Preparing
                  label={`${roundName({ round: prep.writingRound, kind: prep.writingKind })} being prepared…`}
                  note="Usually under a minute. This page updates by itself."
                  hold={prep.hold}
                  viewer="child"
                />
              )}
            </li>
          )}
        </ol>

        {prep.step === "practice" && !prep.closed && (
          <div className="mt-5">
            <p className="mb-3 text-[16px]">
              {open.length === 1 ? "1 topic is" : `${open.length} topics are`} not cleared yet. The next round asks {open.length === 1 ? "it" : "them"} again in new words.
            </p>
            <form action={startNextRound.bind(null, trackId, prep.id)}>
              <button className="btn-primary min-h-[48px] px-6 py-2 text-left leading-snug">
                <ExamIcon kind="round" />
                <span>Round {next}: topics not cleared yet · {plural(prep.nextRoundSize, "question")}</span>
              </button>
            </form>
          </div>
        )}
        {prep.step === "mock" && !prep.closed && (
          <div className="mt-5">
            <p className="mb-3 text-[16px]">
              {prep.ready
                ? "Try another mock test: aim for full marks."
                : `Every topic is cleared. Now a mock test on all your topics, like the real test: ${goalScore} / 10 or more and you're ready.`}
            </p>
            <form action={startNextRound.bind(null, trackId, prep.id)}>
              <button className="btn-primary min-h-[48px] px-6 py-2 text-left leading-snug">
                <ExamIcon kind="mock" />
                <span>Round {next}: mock test · {plural(prep.nextRoundSize, "question")}</span>
              </button>
            </form>
          </div>
        )}
        {/* Not while a round is being written, taken or marked (owner, 2026-12-11): only between rounds. */}
        {!prep.closed && prep.writingRound === null && !prep.rounds.some((r) => ["in_progress", "submitted", "marking"].includes(r.status)) && (
          // Until pressed, the track stays a card on Today (owner, 2026-12-11). Any stage: the real test may come first.
          <form action={closeTestPrep.bind(null, trackId, prep.id)} className="mt-5">
            <button className={`${prep.step === "full_marks" ? "btn-primary" : "btn-outline border-brand text-brand"} h-12 px-6`}>Mark as completed</button>
          </form>
        )}
        {canContinue && (
          // Marked as completed before full marks (owner, 2026-12-11): pick it up again, or start afresh for another test.
          <div className="mt-5 rounded border border-line bg-pale-2 px-4 py-3.5">
            <p className="text-[16px]">You marked this test prep as completed. Continue where you left off, or start a new one for another test.</p>
            <form action={reopenTestPrep.bind(null, trackId, prep.id)} className="mt-3">
              <button className="btn-primary h-12 px-6">Continue where you left off</button>
            </form>
          </div>
        )}
        {canStartNew && (
          <form action={startNewTestPrep.bind(null, trackId)} className="mt-5">
            <button className="btn-outline">Start a new test prep</button>
          </form>
        )}
      </section>
    </div>
  );
}

function Sheet({ prep }: { prep: NonNullable<TestPrepView["prep"]> }) {
  return (
    <section aria-labelledby="sheet-h" className="card print:border-0 print:p-0">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="sheet-h" className="text-xl">
          Before your test
        </h2>
        {prep.sheetState === "ready" && <PrintButton />}
      </div>
      {prep.sheetState === "writing" &&
        (prep.sheet ? (
          <p className="mb-3 text-sm text-ink-muted">Being updated with your latest misses…</p>
        ) : (
          <Preparing label="Your sheet is being written…" note="Usually about a minute." />
        ))}
      {prep.sheetState === "none" && <p className="text-ink-muted">No sheet this time: there are no missed questions in this track to build it from.</p>}
      {prep.sheetState === "failed" && <p className="text-ink-muted">Your sheet couldn&apos;t be written this time. The papers work as usual.</p>}
      {(prep.sheetState === "ready" || prep.sheetState === "writing") && prep.sheet && (
        <>
          <p className="text-[16px] leading-relaxed">{prep.sheet.intro}</p>
          <ol className="mt-4 flex flex-col gap-4">
            {prep.sheet.points.map((p, i) => (
              <li key={i} className="border-t border-line pt-4 [break-inside:avoid]">
                <p className="text-[13px] font-semibold uppercase tracking-wider text-ink-muted">{p.topic}</p>
                <h3 className="mt-0.5 text-[18px] font-semibold leading-snug">
                  {i + 1}. <MathText text={p.headline} />
                </h3>
                {p.mistake && (
                  <p className="mt-1.5 text-[15px]">
                    <span className="font-semibold text-danger-text">What goes wrong: </span>
                    <MathText text={p.mistake} />
                  </p>
                )}
                <p className="mt-1 text-[15px]">
                  <span className="font-semibold text-brand">The right way: </span>
                  <MathText text={p.rightWay} />
                </p>
                {p.example && (
                  <p className="mt-2 rounded bg-page px-3 py-2 text-[15px]">
                    <MathText text={p.example} />
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
