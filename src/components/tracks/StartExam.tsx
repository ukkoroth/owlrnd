import Link from "next/link";
import type { ReactNode } from "react";
import { ExamLink } from "@/components/exam/ExamLink";

/** Opens the exam, or "Your plan" before a track's first one (owner, 2027-01-02). */
export function StartExam({ trackId, examId, planFirst, from, className, label, children }: { trackId: string; examId: string; planFirst: boolean; from?: "tracks"; className?: string; label?: string; children: ReactNode }) {
  if (planFirst)
    return (
      <Link href={`/plan/${trackId}${from ? `?from=${from}` : ""}`} className={className} aria-label={label}>
        {children}
      </Link>
    );
  return (
    <ExamLink href={`/exam/${examId}`} className={className} aria-label={label}>
      {children}
    </ExamLink>
  );
}
