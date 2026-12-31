"use server";

import { requireActor } from "@/server/auth/current";
import { askRecheck, type AskRecheckResult } from "@/server/recheck";

/** "Check this mark again" (rules §6a), from the learner's or the parent's marked paper. */
export async function checkMarkAgain(examId: string, questionId: string, note: string): Promise<AskRecheckResult> {
  const { actor } = await requireActor();
  return askRecheck(actor, String(examId), String(questionId), String(note ?? ""));
}
