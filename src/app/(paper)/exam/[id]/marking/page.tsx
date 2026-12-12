import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requirePractice } from "@/server/auth/current";
import { getPaper } from "@/server/exams";
import { factForExam } from "@/server/facts";
import { FactCard } from "@/components/facts/FactCard";
import { MarkingProgress } from "./MarkingProgress";

export const metadata: Metadata = { title: "Marking · owlrnd" };
export const dynamic = "force-dynamic";

// 4.1d: shown after submitting while the answers are marked; moves on to the result by itself.
export default async function MarkingPage({ params }: { params: Promise<{ id: string }> }) {
  const { user: { student } } = await requirePractice();
  const { id } = await params;
  const paper = await getPaper(student.id, id);
  if (!paper) notFound();
  if (paper.status === "ready" || paper.status === "in_progress") redirect(`/exam/${id}`);
  // Every few exams, a fact from history fills the wait (owner, 2026-12-12). With one, the page waits for the learner
  // to finish reading instead of moving on to the result by itself.
  const fact = await factForExam(student.id, id);
  if (paper.status === "marked" && !fact) redirect(`/exam/${id}/result`);
  const mcq = paper.questions.filter((q) => q.type === "multiple_choice").length;
  const short = paper.questions.length - mcq;

  return (
    <div className="flex min-h-dvh flex-col font-sans">
      <header className="flex h-[60px] items-center justify-between border-b border-paper-rule px-4 md:px-10">
        <p className="truncate font-semibold">
          {paper.trackName} <span className="ml-2 font-normal text-paper-muted">Submitted</span>
        </p>
        {/* A full load, so the dashboard never comes from the client router cache. */}
        <a href="/today" className="flex min-h-touch shrink-0 items-center gap-2 text-[15px] hover:underline">
          <span aria-hidden="true">←</span> Back to dashboard
        </a>
      </header>
      {fact ? (
        // Wide: the marking steps beside the story. Narrow: the story comes before the steps and the result button.
        <main className="mx-auto grid w-full max-w-[1120px] flex-1 content-center gap-x-8 gap-y-6 px-4 py-8 md:px-8 lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
          <div className="lg:col-start-1 lg:row-start-1 lg:self-end">
            <h1 className="text-[26px] font-semibold">Marking your answers</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-paper-muted">
              {short > 0 ? "Written answers take up to a minute." : "This takes a few seconds."} Here&apos;s a story while you wait.
            </p>
          </div>
          <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
            <FactCard fact={fact} examId={id} />
          </div>
          <div className="lg:col-start-1 lg:row-start-2 [&>ol]:mt-0 lg:[&>ol]:mt-2">
            <MarkingProgress examId={id} mcq={mcq} short={short} stay initiallyDone={paper.status === "marked"} />
          </div>
        </main>
      ) : (
        <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col justify-center px-6 py-12">
          <h1 className="text-[28px] font-semibold">Marking your answers</h1>
          <p className="mt-2 text-[16px] leading-relaxed text-paper-muted">
            {short > 0 ? "The AI is reading your written answers. This usually takes less than a minute." : "This takes a few seconds."} You can leave this page;
            your result will be on your dashboard.
          </p>
          <MarkingProgress examId={id} mcq={mcq} short={short} />
        </main>
      )}
    </div>
  );
}
