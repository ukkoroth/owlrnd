import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { ParentPieceNote } from "@/components/missingPiece/ParentPieceNote";
import { RefreshWhileWaiting } from "@/components/RefreshWhileWaiting";
import { TrackDetail } from "@/components/tracks/TrackDetail";
import { can } from "@/domain/permissions";
import { requireShell } from "@/server/auth/current";
import { getStudentTracks } from "@/server/exams";
import { flashcardActivity } from "@/server/flashcards";
import { trackPiece } from "@/server/missingPieces";
import { examHistory } from "@/server/trackUpdates";

export const metadata: Metadata = { title: "Track · owlrnd" };
export const dynamic = "force-dynamic";

// 2h, a track's own page for the parent (owner, 2027-01-02).
export default async function ParentTrackPage({ params }: { params: Promise<{ id: string; trackId: string }> }) {
  const { actor } = await requireShell("parent");
  const { id, trackId } = await params;
  const h = await examHistory(actor, trackId);
  if (!h || h.student.id !== id) notFound();
  const { student } = h;
  const t = (await getStudentTracks(id, trackId))[0]!;
  const piece = await trackPiece(trackId);

  return (
    <>
      {t.preparing && !t.hold && <RefreshWhileWaiting />}
      <Breadcrumb items={[{ label: "Students", href: "/students" }, { label: student.name }, { label: "Tracks", href: `/students/${id}/tracks` }, { label: t.name }]} />
      {piece && <ParentPieceNote piece={piece} studentName={student.name} path={`/students/${id}/tracks/${trackId}`} />}
      <TrackDetail
        audience={{ kind: "parent", studentId: id, studentName: student.name }}
        manages={can(actor, "manageTracks", student)}
        studentId={id}
        t={t}
        exams={h.exams}
        questionMode={h.track.questionMode}
        timeZone={student.timeZone}
        cardsActivity={(await flashcardActivity(id)).perTrack.get(trackId)}
      />
    </>
  );
}
