import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PlanRoute, TimeBar } from "@/components/tracks/PlanRoute";
import { StartPlan } from "@/components/tracks/StartPlan";
import { TypeTag } from "@/components/tracks/TypeTag";
import { rules } from "@/config/rules";
import { coverageOf } from "@/domain/goals";
import { trackPlan } from "@/domain/trackPlan";
import { requirePractice } from "@/server/auth/current";
import { getPlanTrack } from "@/server/trackExtras";

export const metadata: Metadata = { title: "Your plan · owlrnd" };
export const dynamic = "force-dynamic";

// "Your plan" (owner, 2027-01-02): what the track's steps are, once, between its first button and the first exam or lesson.
export default async function PlanPage({ params, searchParams }: { params: Promise<{ trackId: string }>; searchParams: Promise<{ from?: string }> }) {
  const { actor } = await requirePractice();
  const { trackId } = await params;
  const tracks = (await searchParams).from === "tracks";
  const back = tracks ? "/tracks" : "/today";
  const view = await getPlanTrack(actor, trackId);
  if (!view) redirect(back);
  const { track: t, parts, lessons, exam, planFirst } = view;
  const href = lessons ? `/learn/${t.id}${tracks ? "?from=tracks" : ""}` : `/exam/${exam}`;
  // Seen already (an old page's button): straight on.
  if (!planFirst) redirect(href);
  const topics = view.topics;
  const mastery = coverageOf(t) === "all_mastered";
  const plan = trackPlan({ type: t.trackType, parts, topics: topics.length, threshold: t.goalThreshold ?? 8, runLength: t.goalRunLength ?? 3, mastery, checkpoints: !t.sampleKey && rules.checkpoint.enabled });
  return (
    <div>
      <header className="flex min-h-16 items-center gap-4 border-b border-line bg-card px-4 text-[15px] font-semibold md:px-6">
        <Link href={back} className="flex min-h-touch shrink-0 items-center text-brand">
          ← {tracks ? "Tracks" : "Today"}
        </Link>
        <span className="truncate">{t.name}</span>
      </header>
      <main className="mx-auto max-w-[920px] px-4 pb-9 pt-6 md:px-6 md:pt-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <TypeTag type={t.trackType} />
            <h1 className="mt-2 text-[25px] leading-tight md:text-[30px]">Your plan</h1>
          </div>
          <StartPlan trackId={t.id} href={href} exam={!lessons} />
        </div>

        <section className="card mt-5" aria-labelledby="steps-h">
          <h2 id="steps-h" className="mb-3 text-lg">
            {plan.steps.title}
          </h2>
          <PlanRoute steps={plan.steps.steps} first />
          {plan.clock && <TimeBar {...plan.clock} />}
        </section>

        {plan.then ? (
          <section className="card mt-5" aria-labelledby="then-h">
            <h2 id="then-h" className="mb-3 text-lg">
              Then <span aria-hidden="true">⚡ </span>Fast Track, until you&apos;re ready for the exam
            </h2>
            <PlanRoute steps={plan.then} />
          </section>
        ) : (
          <section className="card mt-5" aria-labelledby="topics-h">
            <h2 id="topics-h" className="mb-3 text-lg">
              {topics.length} {topics.length === 1 ? "topic" : "topics"} to master
            </h2>
            <ul className="grid grid-cols-2 gap-2 md:grid-cols-4">
              {topics.map((name, i) => (
                <li key={i} className="rounded border-l-4 border-line-input bg-page px-2.5 py-2 text-sm leading-snug [overflow-wrap:anywhere]">
                  {name}
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[13px] text-ink-muted">Each one turns {mastery ? "green when you master it" : "blue when it is strong"}.</p>
          </section>
        )}

        <section className="card mt-5" aria-labelledby="finish-h">
          <h2 id="finish-h" className="mb-1 text-lg">
            How you finish
          </h2>
          <p>{plan.finish}</p>
          <p className="mt-2">
            Your card shows your <strong>expected score</strong> after every exam. You can stop earlier, when you&apos;re happy with it.
          </p>
        </section>
      </main>
    </div>
  );
}
