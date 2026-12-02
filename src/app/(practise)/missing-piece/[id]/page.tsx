import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PieceLesson } from "@/components/missingPiece/PieceLesson";
import { requirePractice } from "@/server/auth/current";
import { getPieceView } from "@/server/missingPieces";

export const metadata: Metadata = { title: "The missing piece · owlrnd" };
export const dynamic = "force-dynamic";

// The missing piece (owner, 2026-12-02): the lesson before the next exam, full screen like the exam paper.
export default async function MissingPiecePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string }> }) {
  const { actor } = await requirePractice();
  const { id } = await params;
  const { from } = await searchParams;
  const piece = await getPieceView(actor, id);
  if (!piece) notFound();
  return <PieceLesson piece={piece} back={from === "tracks" ? "/tracks" : "/today"} />;
}
