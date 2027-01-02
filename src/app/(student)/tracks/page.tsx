import type { Metadata } from "next";
import { PageHeader } from "@/components/PageHeader";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { TileGroups, TracksOverview } from "@/components/tracks/TracksOverview";
import { TileKey } from "@/components/tracks/TrackTile";
import { PRACTISE_STATUSES } from "@/domain/flashcards";
import { requireShell } from "@/server/auth/current";
import { archivedTracks, getStudentTracks } from "@/server/exams";
import { deckCounts } from "@/server/flashcards";
import { getDraftChat } from "@/server/tracks";

export const metadata: Metadata = { title: "Your tracks · owlrnd" };
export const dynamic = "force-dynamic";

// 4.1a. A self-managed learner practises and manages here (sm-4.1a); a child whose parent manages their tracks
// sees them read-only.
export default async function YourTracksPage({ searchParams }: { searchParams: Promise<{ created?: string }> }) {
  const { user: { student }, actor } = await requireShell("learner");
  const list = await getStudentTracks(student.id);
  const decks = await deckCounts(list.filter((t) => PRACTISE_STATUSES.includes(t.status)).map((t) => t.id));
  const refresh = list.some((t) => (t.preparing && !t.hold) || (t.testPrepWriting && !t.testPrepWriting.hold) || t.testPrepState?.step === "marking") && <RefreshWhileWaiting />;
  if (student.type === "self_managed") {
    const draft = (await getDraftChat(actor, student.id))?.draft;
    const { created } = await searchParams;
    return (
      <>
        {refresh}
        <TracksOverview audience={{ kind: "learner" }} studentId={student.id} list={list} archived={await archivedTracks(actor, student.id)} hasDraft={!!draft} created={!!created} timeZone={student.timeZone} decks={decks} />
      </>
    );
  }
  return (
    <>
      {refresh}
      <PageHeader title="Your tracks" subtitle="Each new exam is built from your last result in that track." />
      {list.length === 0 ? (
        <p className="text-ink-muted">Your parent hasn&apos;t set up a track yet.</p>
      ) : (
        <>
          <TileGroups tracks={list} audience={{ kind: "learner" }} selfManaged={false} studentId={student.id} timeZone={student.timeZone} decks={decks} />
          <TileKey tracks={list} />
          <p className="mt-3 text-sm text-ink-muted">A track stops when its goal is reached, until your parent adds topics.</p>
        </>
      )}
    </>
  );
}
