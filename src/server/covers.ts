import "server-only";
import { asc, eq } from "drizzle-orm";
import { rules } from "@/config/rules";
import { sampleTrack } from "@/content/samples";
import { solarSystemCover } from "@/content/covers/samples";
import { holderRef } from "@/domain/accounts";
import { ai } from "./ai";
import { allowanceOf, budgetLeft, withAiContext } from "./ai/usage";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { topics, tracks } from "./db/schema";
import { enqueue, trackJobPending } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { loadLearner } from "./learners";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The sample track's drawing was made by hand: no AI. */
export const coverOfSample = (key: string | null) => (key && sampleTrack(key)?.key === "solar_system" ? solarSystemCover : null);

/** Ask for a track's drawing (owner, 2027-01-02), once per track. Cards show a symbol until it is there. */
export async function queueCover(trackId: string, tx: typeof db | Tx = db) {
  if (!rules.covers.enabled) return;
  const [t] = await tx.select({ at: tracks.coverDrawnAt }).from(tracks).where(eq(tracks.id, trackId));
  if (!t || t.at || (await trackJobPending("draw_cover", trackId, tx))) return;
  await enqueue("draw_cover", { trackId }, { tx, maxAttempts: 2 });
}

/** Job "draw_cover": payload { trackId }. */
export async function drawCoverJob(payload: unknown, ctx: JobContext) {
  const { trackId } = payload as { trackId: string };
  const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
  // An archived track keeps its symbol; restoring it asks again.
  if (!track || track.coverDrawnAt || track.status === "draft" || track.status === "archived") return;
  const save = (cover: typeof track.cover) => db.update(tracks).set({ cover, coverDrawnAt: new Date() }).where(eq(tracks.id, trackId));
  if (track.sampleKey) return void (await save(coverOfSample(track.sampleKey)));
  const learner = await loadLearner(track.studentId);
  if (!learner) return;
  const { student, holder } = learner;
  if (!(await budgetLeft()) || (await allowanceOf(holder)).usedUp || !(await learnerConsent(student)).practiseAllowed) {
    // Nice to have: tomorrow, rather than spend what exams need.
    await enqueue("draw_cover", payload, { runAt: new Date(Date.now() + 24 * 3_600_000), maxAttempts: 2 });
    return;
  }
  const tps = await db.select({ name: topics.name }).from(topics).where(eq(topics.trackId, trackId)).orderBy(asc(topics.position));
  try {
    await save(
      await withAiContext({ purpose: "draw_visuals", holder: holderRef(holder), studentId: student.id }, () => ai().drawCover({ trackName: track.name ?? "", topics: tps.map((t) => t.name) })),
    );
  } catch (err) {
    if (ctx.isLastAttempt) await save(null); // the symbol stays, rather than paying again
    throw err;
  }
}
