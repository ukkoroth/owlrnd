import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LearnPart } from "@/components/learn/LearnPart";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { requirePractice } from "@/server/auth/current";
import { getLearnView } from "@/server/learnFirst";

export const metadata: Metadata = { title: "Learn first · owlrnd" };
export const dynamic = "force-dynamic";

// Learn first (owner, 2026-12-30): a part's short lessons before its exam, full screen like the exam paper.
export default async function LearnPage({ params, searchParams }: { params: Promise<{ trackId: string }>; searchParams: Promise<{ from?: string; part?: string; round?: string }> }) {
  const { actor } = await requirePractice();
  const { trackId } = await params;
  const { from, part, round } = await searchParams;
  const back = from === "tracks" ? "/tracks" : "/today";
  const view = await getLearnView(actor, trackId, part ? Number(part) : undefined, round ? Number(round) : undefined);
  // Not written yet, or not a track that is learning: the cards say what is happening.
  if (!view) redirect(back);
  return (
    <>
      {(view.examWriting || view.lessons.some((l) => l.drawing)) && <RefreshWhileWaiting />}
      <LearnPart key={`${view.weak ? round ?? "now" : ""}${view.part}`} view={view} back={back} from={from === "tracks" ? "tracks" : undefined} />
    </>
  );
}
