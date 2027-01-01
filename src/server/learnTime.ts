import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import type { Actor } from "@/domain/permissions";
import { db } from "./db";
import { learnVisits } from "./db/schema";
import { authorizeTrack } from "./learners";

/**
 * Time spent on lessons (owner, 2027-01-01). A visit is one stretch with the lessons on screen: it starts when they are
 * opened or come back into view, and grows at each move (a page turned, a check answered, the lessons left). Each gap
 * between two moves counts up to rules.activity.writingGapMinutes, as on an exam paper. Time away is never counted.
 */

/** Starts a visit; null when `actor` may not practise on the track. */
export async function startLearnVisit(actor: Actor, trackId: string, now = new Date()): Promise<string | null> {
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own?.track.learnState) return null;
  const [v] = await db.insert(learnVisits).values({ studentId: own.track.studentId, trackId, startedAt: now, lastAt: now }).returning({ id: learnVisits.id });
  return v!.id;
}

/** A move in a visit: adds the time since the last one. */
export async function moveLearnVisit(actor: Actor, trackId: string, visitId: string, now = new Date()): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(visitId)) return;
  const own = await authorizeTrack(actor, "practise", trackId);
  if (!own) return;
  const at = sql`${now.toISOString()}::timestamptz`;
  const gap = sql`extract(epoch from ${at} - ${learnVisits.lastAt}) * 1000`;
  await db
    .update(learnVisits)
    .set({ ms: sql`${learnVisits.ms} + least(${rules.activity.writingGapMinutes * 60_000}, greatest(0, ${gap}))::int`, lastAt: sql`greatest(${learnVisits.lastAt}, ${at})` })
    .where(and(eq(learnVisits.id, visitId), eq(learnVisits.trackId, trackId), eq(learnVisits.studentId, own.track.studentId)));
}

/** The learner's visits with time in them, for the time learning each day (domain/activity.ts dailyLearningTime). */
export const learnVisitsOf = (studentId: string) =>
  db.select({ lastAt: learnVisits.lastAt, ms: learnVisits.ms }).from(learnVisits).where(and(eq(learnVisits.studentId, studentId), gt(learnVisits.ms, 0)));
