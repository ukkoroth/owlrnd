import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { answerFiles, attachments, exams, students, trackFacts, trackMessages, tracks } from "../db/schema";
import { fileStore } from "../files";
import { enqueue } from "./queue";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Deletes uploaded files in the background, with retries, after their database rows are gone
 * (account deletion, removing a student, "Start over", discarding an update chat).
 * Pass the transaction that deletes the rows, so the job is queued only if the delete commits.
 * The job row lives outside the deleted data, so it survives the cascade.
 */
export async function discardFiles(keys: string[], tx?: Tx) {
  const unique = [...new Set(keys)];
  if (unique.length) await enqueue("delete_files", { keys: unique }, { maxAttempts: 8, tx });
}

/** A restarted track shares its uploaded files with the old one (trackRestart.ts), so a file still referred to stays. */
export async function deleteFilesJob(payload: unknown) {
  const { keys } = payload as { keys: string[] };
  if (!keys.length) return;
  const used = new Set((await db.select({ key: attachments.fileKey }).from(attachments).where(inArray(attachments.fileKey, keys))).map((r) => r.key));
  const gone = keys.filter((k) => !used.has(k));
  if (gone.length) await fileStore().delete(gone);
}

async function keysWhere(tx: Tx, where: ReturnType<typeof eq>) {
  const uploads = await tx
    .select({ key: attachments.fileKey })
    .from(attachments)
    .innerJoin(trackMessages, eq(trackMessages.id, attachments.trackMessageId))
    .innerJoin(tracks, eq(tracks.id, trackMessages.trackId))
    .innerJoin(students, eq(students.id, tracks.studentId))
    .where(where);
  // Pictures copied for facts from history (owner, 2026-12-11) go with their track too.
  const pictures = await tx
    .select({ picture: trackFacts.picture })
    .from(trackFacts)
    .innerJoin(tracks, eq(tracks.id, trackFacts.trackId))
    .innerJoin(students, eq(students.id, tracks.studentId))
    .where(where);
  // Photos of working on checkpoint answers (owner, 2026-12-12) go with their exam's track.
  const photos = await tx
    .select({ key: answerFiles.fileKey })
    .from(answerFiles)
    .innerJoin(exams, eq(exams.id, answerFiles.examId))
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .innerJoin(students, eq(students.id, tracks.studentId))
    .where(where);
  return [...uploads.map((r) => r.key), ...photos.map((r) => r.key), ...pictures.flatMap((r) => (r.picture?.kind === "photo" ? [r.picture.fileKey] : []))];
}

/** Every uploaded file belonging to a parent's children (all their tracks). */
export const fileKeysForParent = (tx: Tx, parentId: string) => keysWhere(tx, eq(students.parentId, parentId));
/** Every uploaded file belonging to one child. */
export const fileKeysForStudent = (tx: Tx, studentId: string) => keysWhere(tx, eq(students.id, studentId));
/** Every uploaded file belonging to one track (deleting the track, roadmap 22). */
export const fileKeysForTrack = (tx: Tx, trackId: string) => keysWhere(tx, eq(tracks.id, trackId));
