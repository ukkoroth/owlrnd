import { learnInfoFor } from "@/server/learnFirst";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";
import { TrackHistory } from "@/components/tracks/TrackHistory";
import { requireShell } from "@/server/auth/current";
import { topicStrengths } from "@/server/progress";
import { trackExtras } from "@/server/trackExtras";
import { examHistory } from "@/server/trackUpdates";

export const metadata: Metadata = { title: "Exam history · owlrnd" };
export const dynamic = "force-dynamic";

// sm-2g. Only for a self-managed learner: a child's track history is their parent's page.
export default async function LearnerExamHistoryPage({ params }: { params: Promise<{ trackId: string }> }) {
  const { user: { student }, actor } = await requireShell("learner");
  if (student.type !== "self_managed") notFound();
  const { trackId } = await params;
  const h = await examHistory(actor, trackId);
  if (!h) notFound();
  const byTrack = await topicStrengths(student.id, [trackId]);
  const strengths = byTrack.get(trackId) ?? [];
  const learning = await learnInfoFor([trackId]);

  return (
    <>
      <Breadcrumb items={[{ label: "Tracks", href: "/tracks" }, { label: h.track.name ?? "" }]} />
      <TrackHistory audience={{ kind: "learner" }} studentId={student.id} track={h.track} exams={h.exams} strengths={strengths} timeZone={student.timeZone} learn={learning.get(trackId) ?? null} extras={(await trackExtras(student.id, [h.track], learning, byTrack)).get(trackId)!} />
    </>
  );
}
