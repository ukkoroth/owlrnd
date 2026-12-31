"use server";

import { revalidatePath } from "next/cache";
import { requireActor, requirePractice } from "@/server/auth/current";
import * as learn from "@/server/learnFirst";

// Learn first (owner, 2026-12-30). Each call goes through the permission policy in the server functions.

export async function answerLessonCheck(lessonId: string, slot: number, choice: number) {
  const { actor } = await requirePractice();
  return learn.answerLessonCheck(actor, lessonId, slot, choice);
}

function refresh(studentId: string, trackId: string) {
  revalidatePath("/today");
  revalidatePath("/tracks");
  revalidatePath(`/tracks/${trackId}`);
  revalidatePath(`/students/${studentId}/tracks`);
  revalidatePath(`/students/${studentId}/tracks/${trackId}`);
}

/** What "Teach me this first" would do now, for its panel. */
export async function getLearnChoice(trackId: string): Promise<learn.LearnChoiceView | null> {
  const { actor } = await requireActor();
  return learn.getLearnChoice(actor, trackId);
}

export async function startLearnFirst(trackId: string, studentId: string, whole = false): Promise<boolean> {
  const { actor } = await requireActor();
  const ok = await learn.startLearnFirst(actor, trackId, whole === true);
  refresh(studentId, trackId);
  return ok;
}

export async function taughtInClass(trackId: string, studentId: string): Promise<boolean> {
  const { actor } = await requireActor();
  const ok = await learn.taughtInClass(actor, trackId);
  refresh(studentId, trackId);
  return ok;
}

export async function unlockLearnExam(trackId: string, studentId: string): Promise<boolean> {
  const { actor } = await requireActor();
  const ok = await learn.unlockLearnExam(actor, trackId);
  refresh(studentId, trackId);
  return ok;
}
