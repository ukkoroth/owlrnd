import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ExamPaper } from "@/components/exam/ExamPaper";
import { requirePractice } from "@/server/auth/current";
import { getPaper, rushGuard, startExam } from "@/server/exams";
import { learnGate } from "@/server/learnFirst";
import { examGate } from "@/server/missingPieces";

export const metadata: Metadata = { title: "Exam · owlrnd" };
export const dynamic = "force-dynamic";

// 4.1b (and 4.1c, 4.2b). Opening a ready exam starts it; a submitted one goes to its status page.
export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: { student } } = await requirePractice();
  const { id } = await params;
  const paper = await getPaper(student.id, id);
  if (!paper) notFound();
  if (paper.status === "marked") redirect(`/exam/${id}/result`);
  if (paper.status !== "ready" && paper.status !== "in_progress") redirect(`/exam/${id}/marking`);
  // The missing piece (owner, 2026-12-02): a waiting exam opens the lesson instead.
  const gate = await examGate(student.id, id);
  if (gate) redirect(`/missing-piece/${gate}`);
  // Learn first (owner, 2026-12-30): the exam waits for the part's lessons.
  const lessons = await learnGate(student.id, id);
  if (lessons) redirect(`/learn/${lessons}`);
  // A fact from history now comes while the paper is marked (owner, 2026-12-12), on the marking page.
  if (!(await startExam(student.id, id))) redirect("/today");
  // Just started: it started now (rules §5a times the paper from its start).
  return <ExamPaper paper={{ ...paper, status: "in_progress", startedAt: paper.startedAt ?? Date.now() }} rushGuard={rushGuard()} />;
}
