import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { TrackDetail } from "@/components/tracks/TrackDetail";
import { PRACTISE_STATUSES } from "@/domain/flashcards";
import { can } from "@/domain/permissions";
import { requireShell } from "@/server/auth/current";
import { getStudentTracks } from "@/server/exams";
import { deckCounts } from "@/server/flashcards";
import { examHistory } from "@/server/trackUpdates";

export const metadata: Metadata = { title: "Track · owlrnd" };
export const dynamic = "force-dynamic";

// sm-2g, and a parent's child's read-only page of a track (owner, 2027-01-02).
export default async function LearnerTrackPage({ params, searchParams }: { params: Promise<{ trackId: string }>; searchParams: Promise<{ from?: string }> }) {
  const { user: { student }, actor } = await requireShell("learner");
  const { trackId } = await params;
  const { from } = await searchParams;
  const h = await examHistory(actor, trackId);
  const manages = can(actor, "manageTracks", student);
  // An archived track is hidden from a child.
  if (!h || (h.track.status === "archived" && !manages)) notFound();
  const t = (await getStudentTracks(student.id, trackId))[0]!;
  const deck = PRACTISE_STATUSES.includes(t.status) ? (await deckCounts([trackId])).get(trackId) : undefined;

  return (
    <>
      {((t.preparing && !t.hold) || (t.testPrepWriting && !t.testPrepWriting.hold) || t.testPrepState?.step === "marking") && <RefreshWhileWaiting />}
      <Breadcrumb items={[from === "exams" ? { label: "Exams", href: "/today" } : { label: manages ? "Tracks" : "All tracks", href: manages ? "/tracks" : "/today?tab=tracks" }, { label: t.name }]} />
      <TrackDetail audience={{ kind: "learner" }} manages={manages} studentId={student.id} t={t} exams={h.exams} questionMode={h.track.questionMode} timeZone={student.timeZone} deck={deck} />
    </>
  );
}
