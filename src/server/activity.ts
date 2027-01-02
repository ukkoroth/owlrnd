import "server-only";
import { and, count, desc, eq, gt, inArray, isNull, lt, max, or, sql, type SQL } from "drizzle-orm";
import { rules } from "@/config/rules";
import { examWritingTime } from "@/domain/activity";
import { COUNTED_KINDS, describe, groupOf, kindsOf, matters, type ActivityData, type ActivityGroup, type ActivityKind } from "@/domain/activityLog";
import { can, type Actor } from "@/domain/permissions";
import type { Cover } from "@/domain/trackCover";
import { todayIn } from "@/domain/tracks";
import { db } from "./db";
import { activityEvents, exams, parents, students, tracks } from "./db/schema";
import { examSpans } from "./results";

// The Activity page (owner, 2027-01-02; rules §10a): recording what happens, and reading it back. There is no way to
// change or delete a line here; they go with the student or the account.

type Tx = Pick<typeof db, "insert">;
type Learner = { id: string; parentId: string | null };
type Recorded = {
  kind: ActivityKind;
  /** Whose it is. Null: the parent's own account, with `parentId`. */
  student: Learner | null;
  parentId?: string;
  by?: Actor["kind"] | null;
  track?: { id: string; name: string | null; colorIndex: number } | null;
  examId?: string | null;
  data?: ActivityData;
};

/** Writes one line, in the caller's transaction when it has one. */
export async function record(e: Recorded, tx: Tx = db) {
  await tx.insert(activityEvents).values({
    kind: e.kind,
    parentId: e.student ? e.student.parentId : e.parentId!,
    studentId: e.student?.id ?? null,
    trackId: e.track && e.kind !== "track_deleted" ? e.track.id : null,
    examId: e.examId ?? null,
    doneBy: e.by ?? null,
    data: { ...(e.track ? { track: e.track.name ?? "", color: e.track.colorIndex } : {}), ...e.data },
    at: new Date(),
  });
}

/** The account's own lines, or null for an actor without the page (a parent-managed child). */
function ownedBy(actor: Actor): SQL | null {
  if (!can(actor, "viewActivity")) return null;
  return actor.kind === "parent" ? eq(activityEvents.parentId, actor.parentId) : and(eq(activityEvents.studentId, actor.studentId), isNull(activityEvents.parentId))!;
}

async function account(actor: Actor) {
  const [row] =
    actor.kind === "parent"
      ? await db.select({ seenAt: parents.activitySeenAt, timeZone: parents.timeZone }).from(parents).where(eq(parents.id, actor.parentId))
      : await db.select({ seenAt: students.activitySeenAt, timeZone: students.timeZone }).from(students).where(eq(students.id, actor.studentId));
  return row ?? null;
}

/** New things that matter since the page was last opened, for the menu. */
export async function activityCount(actor: Actor): Promise<number> {
  const mine = ownedBy(actor);
  const me = mine && (await account(actor));
  if (!mine || !me) return 0;
  const counted = or(inArray(activityEvents.kind, COUNTED_KINDS), and(eq(activityEvents.kind, "mark_checked"), sql`${activityEvents.data}->>'raised' = 'true'`));
  const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(activityEvents).where(and(mine, gt(activityEvents.at, me.seenAt), counted));
  return n;
}

/** The page was opened at `openedAt`: what happened up to then is no longer counted. */
export async function activitySeen(actor: Actor, openedAt: Date): Promise<void> {
  if (!can(actor, "viewActivity") || Number.isNaN(openedAt.getTime())) return;
  const upTo = new Date(Math.min(openedAt.getTime(), Date.now()));
  if (actor.kind === "parent") await db.update(parents).set({ activitySeenAt: upTo }).where(and(eq(parents.id, actor.parentId), lt(parents.activitySeenAt, upTo)));
  else await db.update(students).set({ activitySeenAt: upTo }).where(and(eq(students.id, actor.studentId), lt(students.activitySeenAt, upTo)));
}

export type ActivityLine = {
  id: string;
  /** "Today", "Yesterday" or the date: the heading it goes under. */
  day: string;
  time: string;
  when: string;
  title: string;
  line: string;
  details: [string, string][];
  isNew: boolean;
  /** The track's drawing; null for what isn't about a track. */
  track: { name: string; colorIndex: number; cover: Cover | null } | null;
  links: { href: string; label: string; primary: boolean }[];
};
/** Where "Show earlier" goes on from. */
export type ActivityCursor = { at: string; seq: number };
export type ActivityPage = { lines: ActivityLine[]; next: ActivityCursor | null };
export type ActivityFilter = { group?: ActivityGroup | null; studentId?: string | null };

/** A page of lines, newest first. `since`: what is newer and matters is marked New. */
export async function activityPage(actor: Actor, filter: ActivityFilter = {}, opts: { before?: ActivityCursor | null; since?: Date | null; now?: Date } = {}): Promise<ActivityPage | null> {
  const mine = ownedBy(actor);
  const me = mine && (await account(actor));
  if (!mine || !me) return null;
  const size = rules.activity.logPage;
  const { before } = opts;
  const at = before && new Date(before.at);
  const rows = await db
    .select({ e: activityEvents, student: { id: students.id, name: students.name }, track: { id: tracks.id, name: tracks.name, status: tracks.status, colorIndex: tracks.colorIndex, cover: tracks.cover, goalReachedAt: tracks.goalReachedAt, sampleKey: tracks.sampleKey }, exam: { id: exams.id, studentId: exams.studentId } })
    .from(activityEvents)
    .leftJoin(students, eq(students.id, activityEvents.studentId))
    .leftJoin(tracks, eq(tracks.id, activityEvents.trackId))
    .leftJoin(exams, eq(exams.id, activityEvents.examId))
    .where(
      and(
        mine,
        filter.group ? inArray(activityEvents.kind, kindsOf(filter.group)) : undefined,
        filter.studentId ? eq(activityEvents.studentId, filter.studentId) : undefined,
        at ? or(lt(activityEvents.at, at), and(eq(activityEvents.at, at), lt(activityEvents.seq, before!.seq))) : undefined,
      ),
    )
    .orderBy(desc(activityEvents.at), desc(activityEvents.seq))
    .limit(size + 1);
  const shown = rows.slice(0, size);

  const minutes = new Map<string, number>();
  const marked = shown.filter((r) => r.e.kind === "exam_marked" && r.exam);
  for (const studentId of new Set(marked.map((r) => r.exam!.studentId)))
    for (const s of await examSpans(studentId, marked.filter((r) => r.exam!.studentId === studentId).map((r) => r.exam!.id))) minutes.set(s.id!, Math.round(examWritingTime(s) / 60_000));

  const tz = me.timeZone;
  const now = opts.now ?? new Date();
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: tz });
  const time = fmt({ hour: "2-digit", minute: "2-digit" });
  const long = fmt({ weekday: "short", day: "numeric", month: "long", year: "numeric" });
  const date = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const [today, yesterday] = [todayIn(tz, now), todayIn(tz, new Date(now.getTime() - 86_400_000))];
  const dayOf = (d: Date) => (todayIn(tz, d) === today ? "Today" : todayIn(tz, d) === yesterday ? "Yesterday" : date.format(d).replace(",", ""));

  const lines = shown.map(({ e, student, track, exam }): ActivityLine => {
    const stopped = e.kind === "goal_reached" && track?.status === "goal_reached" && !!track.goalReachedAt && Math.abs(track.goalReachedAt.getTime() - e.at.getTime()) < 60_000;
    const words = describe(e, actor.kind === "parent" ? { kind: "parent", studentName: student?.name ?? null } : { kind: "learner" }, { stopped, minutes: (exam && minutes.get(exam.id)) || null });
    const base = actor.kind === "parent" ? `/students/${e.studentId}` : "";
    const links: ActivityLine["links"] = [];
    if (track) {
      if (stopped && !track.sampleKey) links.push({ href: `${base}/tracks/${track.id}/update`, label: "Add topics", primary: true });
      if (exam && e.kind !== "exam_failed") links.push({ href: actor.kind === "parent" ? `${base}/exams/${exam.id}/marked` : `/exam/${exam.id}/marked`, label: e.data.round ? "Open the paper" : `Open exam ${e.data.exam}`, primary: false });
      else links.push({ href: `${base}/tracks/${track.id}`, label: "See the track", primary: false });
    }
    return {
      id: e.id,
      day: dayOf(e.at),
      time: time.format(e.at),
      when: `${long.format(e.at).replace(",", "")}, ${time.format(e.at)}`,
      ...words,
      isNew: !!opts.since && e.at > opts.since && matters(e.kind, e.data),
      track: groupOf(e.kind) === "account" ? null : { name: track?.name ?? e.data.track ?? "", colorIndex: track?.colorIndex ?? e.data.color ?? 0, cover: track?.cover ?? null },
      links,
    };
  });
  const last = shown.at(-1);
  return { lines, next: rows.length > size && last ? { at: last.e.at.toISOString(), seq: last.e.seq } : null };
}

/** When the page was last opened: lines newer than this are marked New for this visit. */
export const activitySeenAt = async (actor: Actor) => (can(actor, "viewActivity") ? ((await account(actor))?.seenAt ?? null) : null);

/** An exam, or the lessons before it, couldn't be written after every try: the track says so, and the Activity page. */
export async function writingFailed(trackId: string, lessons = false) {
  const [t] = await db.update(tracks).set({ nextExam: "failed", nextExamHold: null }).where(eq(tracks.id, trackId)).returning();
  if (!t) return;
  const [student] = await db.select({ id: students.id, parentId: students.parentId }).from(students).where(eq(students.id, t.studentId));
  const [{ n } = { n: 0 }] = await db.select({ n: max(exams.number) }).from(exams).where(eq(exams.trackId, trackId));
  await record({ kind: "exam_failed", student: student!, track: t, data: lessons ? { lessons } : { exam: (n ?? 0) + 1 } });
}
