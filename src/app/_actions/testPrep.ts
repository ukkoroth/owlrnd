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
