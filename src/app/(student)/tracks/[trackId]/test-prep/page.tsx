import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { rules } from "@/config/rules";
import { retryTestPrep, startNextRound, startTestPrep } from "@/app/_actions/testPrep";
import { Breadcrumb } from "@/components/Breadcrumb";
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

// Test prep (owner, 2026-12-10; docs/plan-test-prep.md): papers on a finished track's hardest topics, round after
// round on what was missed, and "Before your test", one page of the points most often got wrong.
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
        {track.name}. A paper on the topics you found hardest in this track, then shorter rounds on anything you miss, and a sheet to read before
        your test. Your goal stays reached whatever you score.
      </p>

      {!prep ? (
        <section className="card mt-6 max-w-[640px]" aria-label="Start test prep">
          <ul className="list-disc space-y-1.5 pl-5 text-[16px]">
            <li>Round 1: {rules.testPrep.questions} questions, most on the topics you missed most often</li>
            <li>Then up to {rules.testPrep.maxRounds - 1} more short rounds on just what you missed</li>
            <li>Before your test: the points you most often get wrong, on one page</li>
          </ul>
          <form action={startTestPrep.bind(null, track.id)} className="mt-5">
            <button className="btn-primary h-12 px-6">Start test prep</button>
          </form>
        </section>
      ) : (
        <div className="mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <Rounds trackId={track.id} prep={prep} canStartNew={view.canStartNew} />
          <Sheet prep={prep} />
        </div>
      )}
    </>
  );
}

function Rounds({ trackId, prep, canStartNew }: { trackId: string; prep: NonNullable<TestPrepView["prep"]>; canStartNew: boolean }) {
  const last = prep.rounds[prep.rounds.length - 1];
  return (
    <section aria-labelledby="rounds-h" className="print:hidden">
      <h2 id="rounds-h" className="mb-3 text-xl">
        Your papers
      </h2>
      <ol className="divide-y divide-line rounded border border-line bg-card">
        {prep.rounds.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-4">
            <span className="min-w-[200px] flex-1">
              <span className="block font-semibold">Round {r.round}</span>
              <span className="block text-sm text-ink-muted">
                {r.round === 1 ? `${plural(r.questionCount, "question")} on your hardest topics` : `${plural(r.questionCount, "question")} on what you missed`}
              </span>
            </span>
            {r.status === "marked" ? (
              <span className="flex flex-wrap items-center gap-x-4">
                <span className="text-xl font-semibold">{r.score} / 10</span>
                <Link href={`/exam/${r.id}/result`} className="link flex min-h-touch items-center text-sm font-semibold" aria-label={`Result of round ${r.round}`}>
                  Result
                </Link>
                <a href={`/exam/${r.id}/marked`} className="link flex min-h-touch items-center text-sm font-semibold" aria-label={`Marked paper of round ${r.round}`}>
                  Marked paper
                </a>
              </span>
            ) : r.status === "ready" || r.status === "in_progress" ? (
              <ExamLink href={`/exam/${r.id}`} className="btn-primary h-12 px-6">
                {r.status === "in_progress" ? `Continue round ${r.round}` : `Start round ${r.round}`}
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
                <p className="font-semibold">Round {prep.writingRound} couldn&apos;t be written.</p>
                <form action={retryTestPrep.bind(null, trackId, prep.id)}>
                  <button className="link min-h-touch font-semibold">Try again</button>
                </form>
              </div>
            ) : (
              <Preparing label={`Round ${prep.writingRound} being prepared…`} note="Usually under a minute. This page updates by itself." hold={prep.hold} viewer="child" />
            )}
          </li>
        )}
      </ol>

      {prep.step === "next_round" && last && (
        <div className="mt-5">
          <p className="mb-3 text-[16px]">
            You missed {plural(last.missed, "question")} in round {last.round}. The next round asks the same ideas again in new words.
          </p>
          <form action={startNextRound.bind(null, trackId, prep.id)}>
            <button className="btn-primary min-h-[48px] px-6 py-2 text-left leading-snug">
              Round {last.round + 1}: only what you missed · {plural(prep.nextRoundSize, "question")}
            </button>
          </form>
        </div>
      )}
      {prep.step === "ready" && last && (
        <p className="mt-5 rounded border-2 border-brand bg-pale-2 px-4 py-3 text-[16px] font-semibold text-brand" role="status">
          Ready for your test: nothing missed in round {last.round}. Well done!
        </p>
      )}
      {prep.step === "all_rounds" && (
        <p className="mt-5 text-[16px]">That&apos;s all {rules.testPrep.maxRounds} rounds. Read the sheet once more and look over what you missed in the marked papers.</p>
      )}
      {canStartNew && (
        <form action={startTestPrep.bind(null, trackId)} className="mt-5">
          <button className="btn-outline">Start a new test prep</button>
        </form>
      )}
    </section>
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
      {prep.sheetState === "writing" && <Preparing label="Your sheet is being written…" note="Usually about a minute." />}
      {prep.sheetState === "none" && <p className="text-ink-muted">No sheet this time: there are no missed questions in this track to build it from.</p>}
      {prep.sheetState === "failed" && <p className="text-ink-muted">Your sheet couldn&apos;t be written this time. The papers work as usual.</p>}
      {prep.sheetState === "ready" && prep.sheet && (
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
