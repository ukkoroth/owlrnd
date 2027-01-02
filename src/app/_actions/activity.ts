"use server";

import { revalidatePath } from "next/cache";
import { ACTIVITY_GROUPS } from "@/domain/activityLog";
import { activityPage, activitySeen, type ActivityCursor, type ActivityFilter, type ActivityPage } from "@/server/activity";
import { requireActor } from "@/server/auth/current";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const time = (s: unknown) => (typeof s === "string" && !Number.isNaN(Date.parse(s)) ? new Date(s) : null);

/** Lines for a filter, or the ones before `before` ("Show earlier"). `since`: newer lines that matter are marked New. */
export async function loadActivity(filter: ActivityFilter, before: ActivityCursor | null, since: string): Promise<ActivityPage> {
  const { actor } = await requireActor();
  const group = ACTIVITY_GROUPS.find((g) => g === filter?.group) ?? null;
  const studentId = typeof filter?.studentId === "string" && UUID.test(filter.studentId) ? filter.studentId : null;
  const cursor = before && time(before.at) && Number.isSafeInteger(before.seq) ? { at: before.at, seq: before.seq } : null;
  return (await activityPage(actor, { group, studentId }, { before: cursor, since: time(since) })) ?? { lines: [], next: null };
}

/** The page is open: the menu's count starts again from then. */
export async function markActivitySeen(openedAt: string): Promise<void> {
  const { actor } = await requireActor();
  const at = time(openedAt);
  if (!at) return;
  await activitySeen(actor, at);
  revalidatePath("/", "layout");
}
