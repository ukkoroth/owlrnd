import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { TracksOverview } from "@/components/tracks/TracksOverview";
import { PRACTISE_STATUSES } from "@/domain/flashcards";
import { requireShell } from "@/server/auth/current";
import { archivedTracks, getStudentTracks } from "@/server/exams";
import { deckCounts } from "@/server/flashcards";
import { getDraftChat } from "@/server/tracks";

export const metadata: Metadata = { title: "Your tracks · owlrnd" };
export const dynamic = "force-dynamic";

// sm-4.1a: a self-managed learner practises and manages here. A parent's child has their tracks on Exams, under All
// tracks (owner, 2027-01-02).
export default async function YourTracksPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const { user: { student }, actor } = await requireShell("learner");
  if (student.type !== "self_managed") redirect("/today?tab=tracks");
  const list = await getStudentTracks(student.id);
  const decks = await deckCounts(list.filter((t) => PRACTISE_STATUSES.includes(t.status)).map((t) => t.id));
  const refresh = list.some((t) => (t.preparing && !t.hold) || (t.testPrepWriting && !t.testPrepWriting.hold) || t.testPrepState?.step === "marking") && <RefreshWhileWaiting />;
  const draft = (await getDraftChat(actor, student.id))?.draft;
  const { created } = await searchParams;
  return (
    <>
      {refresh}
      <TracksOverview audience={{ kind: "learner" }} studentId={student.id} list={list} archived={await archivedTracks(actor, student.id)} hasDraft={!!draft} created={!!created} timeZone={student.timeZone} decks={decks} />
    </>
  );
}
