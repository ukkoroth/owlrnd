import "server-only";
import { fakeDrawCover, fakeDrawVisuals, fakeFindMissingPiece, fakeMarkAnswers, fakeWritePieceLesson, fakeTrackChat, fakeTrackUpdate, fakeWriteFlashcards, fakeWriteQuestions, fakeWriteTestSheet, fakeWriteFacts, fakePickFactPicture, fakeWriteLongQuestions, fakeMarkLongAnswers, fakeWriteLessons, fakeWriteRecall, fakeRecheckMark } from "./fake";
import { markLongAnswers, writeLongQuestions } from "./checkpoint";
import { drawCover } from "./drawCover";
import { drawVisuals } from "./drawVisuals";
import { findMissingPiece, writePieceLesson } from "./findMissingPiece";
import { trackUpdateChat } from "./trackUpdate";
import { markAnswers } from "./markAnswers";
import { trackChat } from "./trackChat";
import { writeQuestions } from "./writeQuestions";
import { writeFlashcards } from "./writeFlashcards";
import { recheckMark } from "./recheckMark";
import { writeLessons } from "./writeLessons";
import { writeRecall } from "./writeRecall";
import { writeTestSheet } from "./writeTestSheet";
import { pickFactPicture, writeFacts } from "./writeFacts";

/** The AI calls the app makes. OWLRND_FAKE_AI=1 swaps in the deterministic fake (automated tests). */
export function ai() {
  return process.env.OWLRND_FAKE_AI === "1"
    ? { trackChat: fakeTrackChat, writeQuestions: fakeWriteQuestions, markAnswers: fakeMarkAnswers, trackUpdate: fakeTrackUpdate, writeFlashcards: fakeWriteFlashcards, drawVisuals: fakeDrawVisuals, drawCover: fakeDrawCover, findMissingPiece: fakeFindMissingPiece, writePieceLesson: fakeWritePieceLesson, writeTestSheet: fakeWriteTestSheet, writeFacts: fakeWriteFacts, pickFactPicture: fakePickFactPicture, writeLongQuestions: fakeWriteLongQuestions, markLongAnswers: fakeMarkLongAnswers, writeLessons: fakeWriteLessons, writeRecall: fakeWriteRecall, recheckMark: fakeRecheckMark }
    : { trackChat, writeQuestions, markAnswers, trackUpdate: trackUpdateChat, writeFlashcards, drawVisuals, drawCover, findMissingPiece, writePieceLesson, writeTestSheet, writeFacts, pickFactPicture, writeLongQuestions, markLongAnswers, writeLessons, writeRecall, recheckMark };
}

export { AiError } from "./client";
export type { TrackChatInput, ChatAttachmentInput } from "./trackChat";
export type { WriteQuestionsInput } from "./writeQuestions";
export type { WriteFlashcardsInput } from "./writeFlashcards";
export type { WriteTestSheetInput } from "./writeTestSheet";
export type { Fact, PictureCandidate, WriteFactsInput } from "./writeFacts";
export type { DrawVisualsInput, VisualItem } from "./drawVisuals";
export type { AnswerToMark, MarkedAnswer } from "./markAnswers";
export type { LongAnswerToMark, MarkedLongAnswer, WriteLongQuestionsInput } from "./checkpoint";
export type { TrackUpdateInput } from "./trackUpdate";
export type { FindMissingPieceInput, FoundMissingPiece, WritePieceLessonInput, WrittenPieceLesson } from "./findMissingPiece";
export type { RecheckMarkInput } from "./recheckMark";
export type { PractisedTopic, WriteLessonsInput, WrittenLesson } from "./writeLessons";
