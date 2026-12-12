"use server";

import { redirect } from "next/navigation";
import { requirePractice } from "@/server/auth/current";
import { flagFact as flag } from "@/server/facts";

/** "That doesn't look right" (owner, 2026-12-11): the fact is hidden for good; back to the marking page. */
export async function flagFact(factId: string, examId: string) {
  const { actor } = await requirePractice();
  await flag(actor, factId);
  redirect(`/exam/${examId}/marking`);
}
