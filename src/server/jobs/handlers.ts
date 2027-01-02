import "server-only";
import { writeExamJob } from "../examWriter";
import { consentOverdueJob, consentReminderJob } from "../consent";
import { markExamJob } from "../marking";
import { missingPiecesJob } from "../missingPieces";
import { writeFlashcardsJob } from "../flashcards";
import { writePoolJob } from "../questionPool";
import { drawVisualsJob } from "../visuals";
import { drawCoverJob } from "../covers";
import { writeTestPrepJob, writeTestSheetJob } from "../testPrep";
import { deleteFilesJob } from "./files";
import { dailyEmailTickJob, sendDailyEmailJob } from "../dailyEmail";
import { factPicturesJob, writeFactsJob } from "../facts";
import { writeLessonsJob } from "../learnFirst";
import { writeRecallJob } from "../learnRecall";
import { recheckMarkJob } from "../recheck";
import { registerHandler } from "./worker";

/** Every background job type, registered once per server process (src/instrumentation.ts). */
export function registerAllHandlers() {
  registerHandler("write_exam", writeExamJob);
  registerHandler("mark_exam", (payload) => markExamJob(payload));
  registerHandler("recheck_mark", recheckMarkJob);
  registerHandler("delete_files", deleteFilesJob);
  registerHandler("write_flashcards", (payload) => writeFlashcardsJob(payload));
  registerHandler("write_pool", (payload) => writePoolJob(payload));
  registerHandler("draw_visuals", drawVisualsJob);
  registerHandler("draw_cover", drawCoverJob);
  registerHandler("consent_reminder", (payload) => consentReminderJob(payload));
  registerHandler("consent_overdue", (payload) => consentOverdueJob(payload));
  registerHandler("missing_pieces", async (payload, ctx) => void (await missingPiecesJob(payload, ctx)));
  registerHandler("write_test_prep", writeTestPrepJob);
  registerHandler("write_test_sheet", writeTestSheetJob);
  registerHandler("write_facts", writeFactsJob);
  registerHandler("fact_pictures", factPicturesJob);
  registerHandler("write_lessons", writeLessonsJob);
  registerHandler("write_recall", writeRecallJob);
  registerHandler("daily_email_tick", dailyEmailTickJob);
  registerHandler("send_daily_email", sendDailyEmailJob);
}
