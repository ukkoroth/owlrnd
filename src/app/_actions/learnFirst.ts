"use server";

import { revalidatePath } from "next/cache";
import { requireActor, requirePractice } from "@/server/auth/current";
import * as learn from "@/server/learnFirst";
import { answerRecall, type RecallMode, type RecallReply } from "@/server/learnRecall";
import { moveLearnVisit, startLearnVisit } from "@/server/learnTime";

// Learn first (owner, 2026-12-30). Each call goes through the permission policy in the server functions.

export async function answerLessonCheck(lessonId: string, slot: number, choice: number) {
  const { actor } = await requirePractice();
  return learn.answerLessonCheck(actor, lessonId, slot, choice);
}

/** An answer from memory (owner, 2027-01-02): before the lessons, after them, or on a later day. */
export async function answerRecallQuestion(trackId: string, mode: RecallMode, lessonId: string, index: number, typed: string): Promise<RecallReply> {
  const { actor } = await requirePractice();
  return answerRecall(actor, trackId, mode, lessonId, index, typed);
}

/** Time on the lessons (owner, 2027-01-01): a visit starts when they come on screen, and grows at each move. */
export async function openLessons(trackId: string): Promise<string | null> {
  const { actor } = await requirePractice();
  return startLearnVisit(actor, trackId);
}
export async function moveInLessons(trackId: string, visitId: string): Promise<void> {
  const { actor } = await requirePractice();
  await moveLearnVisit(actor, trackId, visitId);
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
