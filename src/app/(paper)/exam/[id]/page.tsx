import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ExamPaper } from "@/components/exam/ExamPaper";
import { requirePractice } from "@/server/auth/current";
import { getPaper, rushGuard, startExam } from "@/server/exams";
import { examGate } from "@/server/missingPieces";
import { factForExam } from "@/server/facts";
import { FactBeforePaper } from "@/components/facts/FactBeforePaper";

export const metadata: Metadata = { title: "Exam · owlrnd" };
export const dynamic = "force-dynamic";

// 4.1b (and 4.1c, 4.2b). Opening a ready exam starts it; a submitted one goes to its status page.
export default async function ExamPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ go?: string }> }) {
  const { user: { student } } = await requirePractice();
  const { id } = await params;
  const paper = await getPaper(student.id, id);
  if (!paper) notFound();
  if (paper.status === "marked") redirect(`/exam/${id}/result`);
  if (paper.status !== "ready" && paper.status !== "in_progress") redirect(`/exam/${id}/marking`);
  // The missing piece (owner, 2026-12-02): a waiting exam opens the lesson instead.
  const gate = await examGate(student.id, id);
  if (gate) redirect(`/missing-piece/${gate}`);
  // A fact from history first, every few exams (owner, 2026-12-11); "Start exam" comes back with ?go=1.
  if (paper.status === "ready" && !(await searchParams).go) {
    const fact = await factForExam(student.id, id);
    if (fact) return <FactBeforePaper fact={fact} examId={id} examNumber={paper.number} />;
  }
  if (!(await startExam(student.id, id))) redirect("/today");
  // Just started: it started now (rules §5a times the paper from its start).
  return <ExamPaper paper={{ ...paper, status: "in_progress", startedAt: paper.startedAt ?? Date.now() }} rushGuard={rushGuard()} />;
}
