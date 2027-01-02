import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import type { Actor } from "@/domain/permissions";
import type { TrackType } from "@/domain/trackType";
import { record } from "./activity";
import { queueCover } from "./covers";
import { db } from "./db";
import { attachments, exams, flashcards, topics, trackMessages, tracks } from "./db/schema";
import { enqueue } from "./jobs/queue";
import { beginLearning } from "./learnFirst";
import { ownLiveTrack } from "./trackUpdates";

/**
 * Restart (owner, 2027-01-02; rules §2): the track begins again at exam 1, as the type picked now. A new track takes
 * over the name, topics, goal, test date, material, chat, drawing and flashcards; the old one is archived with its exams
 * and scores, as Archive does, so nothing of it is lost and work still going on for it (an exam being marked or written)
 * can't land in the new one. Points stay. Returns the new track's id, or null when it can't be restarted.
 */
export async function restartTrack(actor: Actor, trackId: string, type: TrackType): Promise<string | null> {
  const own = await ownLiveTrack(actor, trackId);
  if (!own) return null;
  const newId = await db.transaction(async (tx) => {
    // Locked, so pressing twice can't make two.
    const [old] = await tx.select().from(tracks).where(eq(tracks.id, trackId)).for("update");
    if (!old || old.status === "draft" || old.status === "archived") return null;
    // A sample track's questions are written in advance: no lessons.
    const to: TrackType = rules.learnFirst.enabled && !old.sampleKey ? type : "fast";
    const now = new Date();
    const id = randomUUID();
    await tx.insert(tracks).values({
      id,
      studentId: old.studentId,
      name: old.name,
      status: "active",
      testDate: old.testDate,
      testLabel: old.testLabel,
      goalThreshold: old.goalThreshold,
      goalRunLength: old.goalRunLength,
      goalCoverage: old.goalCoverage,
      focusNotes: old.focusNotes,
      subjectStyle: old.subjectStyle,
      questionMode: old.questionMode,
      colorIndex: old.colorIndex,
      cover: old.cover,
      coverDrawnAt: old.coverDrawnAt,
      sampleKey: old.sampleKey,
      nextExam: "writing",
      activatedAt: now,
    });

    const messages = await tx.select().from(trackMessages).where(eq(trackMessages.trackId, trackId)).orderBy(asc(trackMessages.createdAt));
    const newMessage = new Map(messages.map((m) => [m.id, randomUUID() as string]));
    if (messages.length) {
      await tx.insert(trackMessages).values(messages.map((m) => ({ ...m, id: newMessage.get(m.id)!, trackId: id })));
      // The uploaded files are shared by both tracks; a file is deleted once nothing refers to it (jobs/files.ts).
      const files = await tx.select().from(attachments).where(inArray(attachments.trackMessageId, [...newMessage.keys()]));
      if (files.length) await tx.insert(attachments).values(files.map((f) => ({ ...f, id: randomUUID(), trackMessageId: newMessage.get(f.trackMessageId!)! })));
    }

    const tps = await tx.select().from(topics).where(eq(topics.trackId, trackId)).orderBy(asc(topics.position));
    const newTopic = new Map(tps.map((t) => [t.id, randomUUID() as string]));
    if (tps.length) {
      await tx.insert(topics).values(tps.map((t) => ({ ...t, id: newTopic.get(t.id)!, trackId: id, learnPart: null, addedInMessageId: t.addedInMessageId && (newMessage.get(t.addedInMessageId) ?? null) })));
    }
    // The deck goes on where it was: which cards are known is not part of the exams.
    const cards = await tx.select().from(flashcards).where(eq(flashcards.trackId, trackId));
    if (cards.length) await tx.insert(flashcards).values(cards.map((c) => ({ ...c, id: randomUUID(), trackId: id, topicId: newTopic.get(c.topicId)!, sourceQuestionId: null })));

    const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`count(*)::int` }).from(exams).where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["submitted", "marking", "marked"])));
    await tx.delete(exams).where(and(eq(exams.trackId, trackId), inArray(exams.status, ["ready", "in_progress"])));
    await tx.update(tracks).set({ status: "archived", archivedFrom: old.status, archivedAt: now, nextExam: "none", nextExamHold: null }).where(eq(tracks.id, trackId));

    if (to === "fast") await enqueue("write_exam", { trackId: id }, { tx });
    else await beginLearning(id, tx, to);
    await record({ kind: "track_restarted", student: own.student, by: actor.kind, track: { ...old, id }, data: { to, kept: n } }, tx);
    return id;
  });
  if (newId) {
    // Cards for topics that had none yet; topics with cards are left as they are.
    await enqueue("write_flashcards", { trackId: newId, reason: "starter" });
    await queueCover(newId);
  }
  return newId;
}
