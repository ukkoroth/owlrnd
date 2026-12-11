"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePractice } from "@/server/auth/current";
import * as tp from "@/server/testPrep";

// Test prep (owner, 2026-12-10): only the learner starts it, by pressing Test prep. Each call goes through the
// permission policy in the server functions.

export async function startTestPrep(trackId: string) {
  const { actor } = await requirePractice();
  const id = await tp.startTestPrep(actor, trackId);
  redirect(id ? `/tracks/${trackId}/test-prep` : "/today");
}

/** "Start a new test prep", even when the last one was marked as completed early and could be continued. */
export async function startNewTestPrep(trackId: string) {
  const { actor } = await requirePractice();
  await tp.startTestPrep(actor, trackId, new Date(), { fresh: true });
  revalidatePath(`/tracks/${trackId}/test-prep`);
  revalidatePath("/today");
}

/** "Continue where you left off" (owner, 2026-12-11): undo Mark as completed. */
export async function reopenTestPrep(trackId: string, testPrepId: string) {
  const { actor } = await requirePractice();
  await tp.reopenTestPrep(actor, testPrepId);
  revalidatePath(`/tracks/${trackId}/test-prep`);
  revalidatePath("/today");
}

export async function startNextRound(trackId: string, testPrepId: string) {
  const { actor } = await requirePractice();
  await tp.startNextRound(actor, testPrepId);
  revalidatePath(`/tracks/${trackId}/test-prep`);
  revalidatePath("/today");
}

export async function closeTestPrep(trackId: string, testPrepId: string) {
  const { actor } = await requirePractice();
  await tp.closeTestPrep(actor, testPrepId);
  revalidatePath(`/tracks/${trackId}/test-prep`);
  revalidatePath("/today");
}

export async function retryTestPrep(trackId: string, testPrepId: string) {
  const { actor } = await requirePractice();
  await tp.retryTestPrep(actor, testPrepId);
  revalidatePath(`/tracks/${trackId}/test-prep`);
  revalidatePath("/today");
}
