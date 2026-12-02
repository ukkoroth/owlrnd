"use server";

import { revalidatePath } from "next/cache";
import { requireActor, requirePractice } from "@/server/auth/current";
import * as mp from "@/server/missingPieces";

// The missing piece (owner, 2026-12-02): the learner's check questions are marked on the server, and a parent can
// open the next exam without them. Each call goes through the permission policy in the server functions.

export async function answerPieceCheck(pieceId: string, slot: number, choice: number) {
  const { actor } = await requirePractice();
  return mp.answerPieceCheck(actor, pieceId, slot, choice);
}

export async function nextPieceQuestion(pieceId: string, slot: number) {
  const { actor } = await requirePractice();
  return mp.nextPieceQuestion(actor, pieceId, slot);
}

export async function unlockPiece(pieceId: string, path: string) {
  const { actor } = await requireActor();
  const ok = await mp.unlockPiece(actor, pieceId);
  if (ok) revalidatePath(path);
  return ok;
}
