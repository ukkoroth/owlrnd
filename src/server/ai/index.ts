import "server-only";
import { fakeDrawVisuals, fakeFindMissingPiece, fakeMarkAnswers, fakeTrackChat, fakeTrackUpdate, fakeWriteFlashcards, fakeWriteQuestions } from "./fake";
import { drawVisuals } from "./drawVisuals";
import { findMissingPiece } from "./findMissingPiece";
import { trackUpdateChat } from "./trackUpdate";
import { markAnswers } from "./markAnswers";
import { trackChat } from "./trackChat";
import { writeQuestions } from "./writeQuestions";
import { writeFlashcards } from "./writeFlashcards";

/** The AI calls the app makes. OWLRND_FAKE_AI=1 swaps in the deterministic fake (automated tests). */
export function ai() {
  return process.env.OWLRND_FAKE_AI === "1"
    ? { trackChat: fakeTrackChat, writeQuestions: fakeWriteQuestions, markAnswers: fakeMarkAnswers, trackUpdate: fakeTrackUpdate, writeFlashcards: fakeWriteFlashcards, drawVisuals: fakeDrawVisuals, findMissingPiece: fakeFindMissingPiece }
    : { trackChat, writeQuestions, markAnswers, trackUpdate: trackUpdateChat, writeFlashcards, drawVisuals, findMissingPiece };
}

export { AiError } from "./client";
export type { TrackChatInput, ChatAttachmentInput } from "./trackChat";
export type { WriteQuestionsInput } from "./writeQuestions";
export type { WriteFlashcardsInput } from "./writeFlashcards";
export type { DrawVisualsInput, VisualItem } from "./drawVisuals";
export type { AnswerToMark, MarkedAnswer } from "./markAnswers";
export type { TrackUpdateInput } from "./trackUpdate";
export type { FindMissingPieceInput, FoundMissingPiece } from "./findMissingPiece";
