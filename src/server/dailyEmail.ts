import { learnInfoFor } from "./learnFirst";
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNotNull, lt, max, sql, sum } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { rules } from "@/config/rules";
import { examWritingTime } from "@/domain/activity";
import {
  currentStage,
  examStage,
  hourLabel,
  longDay,
  nextStage,
  renderDailyEmail,
  STAGE_NAMES,
  worthSending,
  dayWindow,
  type ChildDay,
  type DailyEmailModel,
  type DayExam,
  type Stage,
  type TrackDay,
} from "@/domain/dailyEmail";
import { coverageOf } from "@/domain/goals";
import { todayIn } from "@/domain/tracks";
import type { PrepKind } from "@/domain/testPrep";
import { db } from "./db";
import { consentRequests, dailyEmails, exams, flashcardSessions, jobs, missingPieces, parents, pointsEvents, students, topicResults, topics, tracks, topicLessons } from "./db/schema";
import { emailSender } from "./email";
import { env } from "./env";
import type { JobContext } from "./jobs/worker";
import { enqueue } from "./jobs/queue";
import { topicStrengths } from "./progress";
import { examSpans } from "./results";
import { testPrepStates } from "./testPrep";

/**
 * The daily email to parents about yesterday's practice (owner, 2026-12-17; docs/plan-daily-email.md). A tick job
 * every `rules.dailyEmail.tickMinutes` queues one email per recipient whose local time has reached `sendHour`; each
 * is gathered from stored rows (no AI), rendered by domain/dailyEmail.ts and sent once (the `daily_emails` row).
 */

export type RecipientKind = "parent" | "consent";

type Learner = { id: string; name: string };
type Recipient = {
  kind: RecipientKind;
  id: string;
  email: string;
  name: string;
  timeZone: string;
  learners: Learner[];
  /** A parent who manages the children: links into owlrnd and "you add topics". A consenting parent has no account. */
  manages: boolean;
};

// ── Stop link (one click, no sign-in) ────────────────────────────────────────

const mac = (body: string) => createHmac("sha256", env().AUTH_SECRET).update(`daily-email:${body}`).digest("base64url").slice(0, 32);

export function stopToken(kind: RecipientKind, id: string): string {
  const body = `${kind}.${id}`;
  return `${body}.${mac(body)}`;
}

export function readStopToken(token: string): { kind: RecipientKind; id: string } | null {
  const [kind, id, sig, ...rest] = token.split(".");
  if (rest.length || !kind || !id || !sig || (kind !== "parent" && kind !== "consent")) return null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const want = Buffer.from(mac(`${kind}.${id}`));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got) ? { kind, id } : null;
}

/** Turns the daily email off for the token's recipient. False for a bad token. */
export async function stopDailyEmail(token: string): Promise<boolean> {
  const who = readStopToken(token);
  if (!who) return false;
  if (who.kind === "parent") await db.update(parents).set({ dailyEmail: false }).where(eq(parents.id, who.id));
  else await db.update(consentRequests).set({ dailyEmail: false }).where(eq(consentRequests.id, who.id));
  return true;
}

export async function setParentDailyEmail(parentId: string, on: boolean) {
  await db.update(parents).set({ dailyEmail: on }).where(eq(parents.id, parentId));
}

const stopLinks = (r: Pick<Recipient, "kind" | "id">) => {
  const t = encodeURIComponent(stopToken(r.kind, r.id));
  return { page: `${env().APP_URL}/email/stop?t=${t}`, oneClick: `${env().APP_URL}/api/email/stop?t=${t}` };
};

// ── Recipients ───────────────────────────────────────────────────────────────

/** The recipient, if they still want the email: a verified parent with children, or a consenting parent with the progress view on. */
async function loadRecipient(kind: RecipientKind, id: string): Promise<Recipient | null> {
  if (kind === "parent") {
    const [p] = await db.select().from(parents).where(eq(parents.id, id));
    if (!p || !p.dailyEmail || !p.emailVerifiedAt) return null;
    const kids = await db
      .select({ id: students.id, name: students.name })
      .from(students)
      .where(and(eq(students.parentId, id), eq(students.type, "parent_managed")))
      .orderBy(asc(students.createdAt));
    return kids.length ? { kind, id, email: p.email, name: p.name, timeZone: p.timeZone, learners: kids, manages: true } : null;
  }
  const [row] = await db.select({ c: consentRequests, s: students }).from(consentRequests).innerJoin(students, eq(students.id, consentRequests.studentId)).where(eq(consentRequests.id, id));
  if (!row || !row.c.dailyEmail || !row.c.progressView || row.c.status !== "agreed") return null;
  // Only the learner's latest request speaks for the parent (a newer one replaces it).
  const [latest] = await db.select({ id: consentRequests.id }).from(consentRequests).where(eq(consentRequests.studentId, row.s.id)).orderBy(desc(consentRequests.createdAt)).limit(1);
  if (latest?.id !== id) return null;
  return { kind, id, email: row.c.parentEmail, name: row.c.parentName, timeZone: row.s.timeZone, learners: [{ id: row.s.id, name: row.s.name }], manages: false };
}

// ── Gathering a day ─────────────────────────────────────────────────────────

type ExamRow = typeof exams.$inferSelect;
const examLabelShort = (e: Pick<ExamRow, "number" | "testPrepRound">) => (e.testPrepRound ? `R${e.testPrepRound}` : String(e.number));
const stageOf = (e: Pick<ExamRow, "endGame" | "testPrepRound" | "testPrepKind" | "learnPart" | "learnRound">) => examStage({ endGame: e.endGame, learnPart: e.learnPart, learnRound: e.learnRound, testPrepRound: e.testPrepRound, testPrepKind: (e.testPrepKind ?? null) as PrepKind | null });

function stageChange(from: Stage, to: Stage, e: ExamRow): string {
  const at = e.testPrepRound ? `round ${e.testPrepRound}` : `exam ${e.number}`;
  if (to === "test_prep" && from !== "mock_test") return `Started test prep at ${at}`;
  if (to === "mock_test") return `Moved to the mock test at ${at}`;
  if (to === "learning") return `Started learning the basics at ${at}`;
  if (to === "weak_topics") return `Started lessons on weak topics at ${at}`;
  if (from === "weak_topics") return `Weak topics taught: Fast Track exams from ${at}`;
  if (from === "learning") return `Basics taught: Fast Track exams from ${at}`;
  if (to === "end_game") return `Moved to the end-game at ${at}`;
  return `Back to ${STAGE_NAMES[to].toLowerCase()} at ${at}`;
}

/** "Fractions exam 11 is ready", "Plants checkpoint (exam 12) is being marked". */
function paperName(trackName: string, e: ExamRow): string {
  if (e.testPrepRound) return e.testPrepKind === "mock" ? `${trackName} mock test (round ${e.testPrepRound})` : `${trackName} test prep round ${e.testPrepRound}`;
  if (e.endGame) return `${trackName} end-game exam ${e.number}`;
  if (e.checkpoint) return `${trackName} checkpoint (exam ${e.number})`;
  return `${trackName} exam ${e.number}`;
}

async function upNextFor(studentId: string): Promise<string[]> {
  const rows = await db
    .select({ exam: exams, track: tracks })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.studentId, studentId), inArray(exams.status, ["ready", "in_progress", "submitted", "marking"]), inArray(tracks.status, ["active", "goal_reached"])))
    .orderBy(asc(exams.createdAt));
  const out = rows.map(({ exam, track }) => {
    const name = paperName(track.name ?? "Track", exam);
    return exam.status === "ready" ? `${name} is ready` : exam.status === "in_progress" ? `${name} is under way` : `${name} is being marked`;
  });
  const busy = new Set(rows.map((r) => r.track.id));
  const writing = await db
    .select({ id: tracks.id, name: tracks.name })
    .from(tracks)
    .where(and(eq(tracks.studentId, studentId), eq(tracks.status, "active"), eq(tracks.nextExam, "writing")));
  for (const t of writing) if (!busy.has(t.id)) out.push(`the next ${t.name ?? "track"} exam is being prepared`);
  // Sentence case for the first entry; the rest follow after "; ".
  return out.map((s, i) => (i === 0 ? s.charAt(0).toUpperCase() + s.slice(1) : s));
}

async function childDay(r: Recipient, learner: Learner, day: string): Promise<ChildDay> {
  const { start, end } = dayWindow(day, r.timeZone);
  const inDay = (col: AnyPgColumn) => and(gte(col, start), lt(col, end));
  const tracksUrl = r.manages ? `${env().APP_URL}/students/${learner.id}/tracks` : null;

  const dayExams = await db
    .select()
    .from(exams)
    .where(and(eq(exams.studentId, learner.id), isNotNull(exams.submittedAt), inDay(exams.submittedAt)))
    .orderBy(asc(exams.submittedAt), asc(exams.number));
  const sessions = await db
    .select()
    .from(flashcardSessions)
    .where(and(eq(flashcardSessions.studentId, learner.id), isNotNull(flashcardSessions.finishedAt), inDay(flashcardSessions.finishedAt)));
  const upNext = await upNextFor(learner.id);
  // Learn first (owner, 2026-12-30): topics whose lessons were done in the day.
  const learned = await db
    .select({ trackId: topicLessons.trackId, name: topics.name, at: topicLessons.doneAt })
    .from(topicLessons)
    .innerJoin(topics, eq(topics.id, topicLessons.topicId))
    .innerJoin(tracks, eq(tracks.id, topicLessons.trackId))
    .where(and(eq(tracks.studentId, learner.id), isNotNull(topicLessons.doneAt), inDay(topicLessons.doneAt)))
    .orderBy(asc(topicLessons.doneAt));

  if (!dayExams.length && !sessions.length && !learned.length) {
    const [lastExam] = await db.select({ at: max(exams.submittedAt) }).from(exams).where(and(eq(exams.studentId, learner.id), lt(exams.submittedAt, end)));
    const [lastCards] = await db.select({ at: max(flashcardSessions.finishedAt) }).from(flashcardSessions).where(and(eq(flashcardSessions.studentId, learner.id), lt(flashcardSessions.finishedAt, end)));
    const last = [lastExam?.at, lastCards?.at].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
    return { name: learner.name, tracks: [], points: 0, upNext, lastPractised: last ? longDay(todayIn(r.timeZone, last)) : null, tracksUrl };
  }

  const trackIds = [...new Set([...dayExams.map((e) => e.trackId), ...sessions.map((s) => s.trackId), ...learned.map((l) => l.trackId)])];
  const trackRows = await db
    .select()
    .from(tracks)
    .where(and(inArray(tracks.id, trackIds), inArray(tracks.status, ["active", "paused", "goal_reached"])));
  // Order: the track practised first in the day comes first.
  const firstSeen = (id: string) => {
    const e = dayExams.find((x) => x.trackId === id)?.submittedAt ?? sessions.find((s) => s.trackId === id)?.finishedAt ?? learned.find((l) => l.trackId === id)?.at ?? end;
    return e.getTime();
  };
  trackRows.sort((a, b) => firstSeen(a.id) - firstSeen(b.id));
  const ids = trackRows.map((t) => t.id);

  const [morning, night, now, preps, spans, learning] = await Promise.all([
    topicStrengths(learner.id, ids, db, start),
    topicStrengths(learner.id, ids, db, end),
    topicStrengths(learner.id, ids),
    testPrepStates(ids),
    examSpans(learner.id, dayExams.map((e) => e.id)),
    learnInfoFor(ids),
  ]);
  const writing = new Map(spans.map((s) => [s.id!, examWritingTime(s)]));

  // Each topic's exams in the day, and those with a wrong answer.
  const answers = ids.length
    ? await db
        .select({ topicId: topicResults.topicId, examId: topicResults.examId, correct: topicResults.correct })
        .from(topicResults)
        .innerJoin(topics, eq(topics.id, topicResults.topicId))
        .where(and(eq(topicResults.studentId, learner.id), inArray(topics.trackId, ids), inDay(topicResults.answeredAt)))
    : [];
  const asked = new Map<string, Set<string>>();
  const missed = new Map<string, Set<string>>();
  for (const a of answers) {
    asked.set(a.topicId, (asked.get(a.topicId) ?? new Set()).add(a.examId));
    if (!a.correct) missed.set(a.topicId, (missed.get(a.topicId) ?? new Set()).add(a.examId));
  }

  const pieces = ids.length ? await db.select({ p: missingPieces, topic: topics.name }).from(missingPieces).innerJoin(topics, eq(topics.id, missingPieces.topicId)).where(inArray(missingPieces.trackId, ids)) : [];
  const inWindow = (d: Date | null) => !!d && d >= start && d < end;

  const out: TrackDay[] = [];
  for (const t of trackRows) {
    const coverage = coverageOf(t);
    const mastery = coverage === "all_mastered";
    const word = mastery ? ("mastered" as const) : ("strong" as const);
    const tExams = dayExams.filter((e) => e.trackId === t.id);
    const nightTopics = night.get(t.id) ?? [];
    const morningTopics = morning.get(t.id) ?? [];
    const nowTopics = now.get(t.id) ?? [];
    const before = new Map(morningTopics.map((x) => [x.id, x]));
    const done = (x: { strength: string; mastered: boolean }) => (mastery ? x.mastered : x.strength === "strong");
    const active = nightTopics.filter((x) => !x.revisionOnly);

    const input = {
      status: t.status as "active" | "paused" | "goal_reached",
      coverage,
      topics: nowTopics,
      goalProgress: t.goalProgress,
      goalRunLength: t.goalRunLength ?? rules.goal.defaultRunLength,
      goalThreshold: t.goalThreshold ?? rules.goal.defaultThreshold,
      testPrep: preps.get(t.id) ?? null,
      learn: learning.get(t.id) ?? null,
    };
    const stage = currentStage(input);

    // Stage changes within the day, starting from the paper before the day's first.
    const changes: string[] = [];
    if (tExams.length) {
      const [prev] = await db
        .select()
        .from(exams)
        .where(and(eq(exams.trackId, t.id), isNotNull(exams.submittedAt), lt(exams.submittedAt, start)))
        .orderBy(desc(exams.submittedAt))
        .limit(1);
      let from: Stage | null = prev ? stageOf(prev) : null;
      for (const e of tExams) {
        const s = stageOf(e);
        if (from && s !== from) changes.push(stageChange(from, s, e));
        from = s;
      }
    }
    if (inWindow(t.goalReachedAt)) {
      const reachedWith = tExams.filter((e) => !e.testPrepId && e.markedAt && e.markedAt <= t.goalReachedAt!).at(-1);
      changes.push(reachedWith ? `Reached the goal at exam ${reachedWith.number}` : "Reached the goal");
    }

    const dayCards = sessions.filter((s) => s.trackId === t.id);
    const trackPieces = pieces.filter((p) => p.p.trackId === t.id);
    const pieceLines = [
      ...trackPieces.filter((p) => inWindow(p.p.parentEmailedAt)).map((p) => `Missing piece found in ${p.topic}: we emailed about it.`),
      ...trackPieces.filter((p) => inWindow(p.p.clearedEmailedAt)).map((p) => `Missing piece in ${p.topic} cleared.`),
    ];

    out.push({
      name: t.name ?? "Track",
      stage,
      next: nextStage(input, stage, learner.name, r.manages),
      exams: tExams.map((e): DayExam => ({ label: examLabelShort(e), score: e.status === "marked" ? e.score : null, checkpoint: e.checkpoint, stage: stageOf(e) })),
      writingMs: tExams.reduce((n, e) => n + (writing.get(e.id) ?? 0), 0),
      changes,
      nowStrong: active.filter((x) => x.strength === "strong" && before.get(x.id)?.strength !== "strong").map((x) => x.name),
      nowMastered: mastery ? active.filter((x) => x.mastered && !before.get(x.id)?.mastered).map((x) => x.name) : [],
      slipped: active.filter((x) => x.strength !== "strong" && before.get(x.id)?.strength === "strong").map((x) => x.name),
      stillWeak: active
        .filter((x) => x.strength === "needs_work" && (missed.get(x.id)?.size ?? 0) > 0)
        .map((x) => ({ name: x.name, missedIn: missed.get(x.id)!.size, askedIn: asked.get(x.id)?.size ?? 0 })),
      goal:
        t.status === "active" && !input.learn && active.length
          ? {
              progress: t.goalProgress,
              runLength: input.goalRunLength,
              threshold: input.goalThreshold,
              doneStart: morningTopics.filter((x) => !x.revisionOnly && done(x)).length,
              doneEnd: active.filter(done).length,
              total: active.length,
              word,
            }
          : null,
      flashcards: dayCards.length ? { sessions: dayCards.length, cards: dayCards.reduce((n, s) => n + s.cardsSeen, 0), gotIt: dayCards.reduce((n, s) => n + s.gotIt, 0) } : null,
      missingPiece: pieceLines,
      learned: learned.filter((l) => l.trackId === t.id).map((l) => l.name),
    });
  }

  const [pts] = await db.select({ n: sum(pointsEvents.points) }).from(pointsEvents).where(and(eq(pointsEvents.studentId, learner.id), inDay(pointsEvents.createdAt)));
  return { name: learner.name, tracks: out, points: Number(pts?.n ?? 0), upNext, lastPractised: null, tracksUrl };
}

const possessive = (names: string[]) => {
  const p = names.map((n) => `${n}'s`);
  return p.length > 1 ? `${p.slice(0, -1).join(", ")} and ${p.at(-1)}` : p[0]!;
};

/** The email for one recipient and day, ready to render (also used by the dev preview). */
export async function buildDailyEmail(kind: RecipientKind, id: string, day: string): Promise<{ to: string; model: DailyEmailModel } | null> {
  const r = await loadRecipient(kind, id);
  if (!r) return null;
  const children = [];
  for (const l of r.learners) children.push(await childDay(r, l, day));
  const [earlier] = await db
    .select({ id: dailyEmails.id })
    .from(dailyEmails)
    .where(and(eq(dailyEmails.recipientKind, kind), eq(dailyEmails.recipientId, id), eq(dailyEmails.status, "sent")))
    .limit(1);
  const names = r.learners.map((l) => l.name);
  return {
    to: r.email,
    model: {
      recipientName: r.name.trim().split(/\s+/)[0] ?? r.name,
      day,
      timeZone: r.timeZone,
      children,
      because: r.manages ? `you manage ${possessive(names)} owlrnd ${names.length > 1 ? "accounts" : "account"}` : `you asked to follow ${possessive(names)} progress on owlrnd`,
      stopUrl: stopLinks(r).page,
      settingsUrl: r.manages ? `${env().APP_URL}/parent/profile` : null,
      logoUrl: `${env().APP_URL}/brand/owlrnd-logo-on-blue@2x.png`,
      firstEmail: !earlier,
      sendHourLabel: hourLabel(rules.dailyEmail.sendHour),
    },
  };
}

// ── Jobs ────────────────────────────────────────────────────────────────────

type SendPayload = { kind: RecipientKind; id: string; day: string };

/** Sends one day's email: once (the row must still be queued), and only if a child practised. */
export async function sendDailyEmailJob(payload: unknown, ctx: JobContext) {
  const { kind, id, day } = payload as SendPayload;
  const where = and(eq(dailyEmails.recipientKind, kind), eq(dailyEmails.recipientId, id), eq(dailyEmails.day, day));
  const [row] = await db.select().from(dailyEmails).where(where);
  if (!row || row.status !== "queued") return;
  try {
    const built = await buildDailyEmail(kind, id, day);
    if (!built || !worthSending(built.model)) {
      await db.update(dailyEmails).set({ status: "skipped_empty" }).where(where);
      return;
    }
    const { subject, text, html } = renderDailyEmail(built.model);
    const links = stopLinks({ kind, id });
    await emailSender().send({
      to: built.to,
      subject,
      text,
      html,
      headers: { "List-Unsubscribe": `<${links.oneClick}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      messageStream: env().POSTMARK_DAILY_STREAM,
    });
    await db.update(dailyEmails).set({ status: "sent", sentAt: new Date() }).where(where);
  } catch (err) {
    if (ctx.isLastAttempt) await db.update(dailyEmails).set({ status: "failed" }).where(where);
    throw err;
  }
}

/** Only these addresses get the email while it is tried out (DAILY_EMAIL_ONLY_TO); empty: everyone. */
const allowList = () =>
  (process.env.DAILY_EMAIL_ONLY_TO ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

/** Recipients whose local time is in the sending window and whose email for yesterday isn't queued yet. */
export async function queueDueEmails(): Promise<number> {
  const { sendHour, latestHour } = rules.dailyEmail;
  const due = await db.execute<{ kind: RecipientKind; id: string; email: string; day: string }>(sql`
    SELECT 'parent' AS kind, p.id, p.email, ((now() AT TIME ZONE p.time_zone)::date - 1)::text AS day
    FROM parents p
    WHERE p.daily_email AND p.email_verified_at IS NOT NULL
      AND EXTRACT(HOUR FROM now() AT TIME ZONE p.time_zone) >= ${sendHour}
      AND EXTRACT(HOUR FROM now() AT TIME ZONE p.time_zone) < ${latestHour}
      AND EXISTS (SELECT 1 FROM students s WHERE s.parent_id = p.id)
    UNION ALL
    SELECT 'consent' AS kind, c.id, c.parent_email AS email, ((now() AT TIME ZONE s.time_zone)::date - 1)::text AS day
    FROM consent_requests c JOIN students s ON s.id = c.student_id
    WHERE c.status = 'agreed' AND c.progress_view AND c.daily_email
      AND EXTRACT(HOUR FROM now() AT TIME ZONE s.time_zone) >= ${sendHour}
      AND EXTRACT(HOUR FROM now() AT TIME ZONE s.time_zone) < ${latestHour}
      AND c.created_at = (SELECT max(c2.created_at) FROM consent_requests c2 WHERE c2.student_id = c.student_id)
  `);
  const only = allowList();
  let queued = 0;
  for (const r of due.rows) {
    if (only.length && !only.includes(r.email.toLowerCase())) continue;
    await db.transaction(async (tx) => {
      const [row] = await tx.insert(dailyEmails).values({ recipientKind: r.kind, recipientId: r.id, day: r.day }).onConflictDoNothing().returning({ id: dailyEmails.id });
      if (row) {
        await enqueue("send_daily_email", { kind: r.kind, id: r.id, day: r.day } satisfies SendPayload, { tx, maxAttempts: 4 });
        queued++;
      }
    });
  }
  return queued;
}

const TICK = "daily_email_tick";

/** Queues the next tick unless one is already waiting (several server processes may start at once). */
async function scheduleTick(runAt?: Date) {
  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${TICK}))`);
    const [waiting] = await tx.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.type, TICK), eq(jobs.status, "queued"))).limit(1);
    if (!waiting) await enqueue(TICK, {}, { runAt, tx });
  });
}

/** At start-up: make sure a tick is queued while the daily email is on. */
export async function ensureDailyEmailTick() {
  if (rules.dailyEmail.enabled) await scheduleTick();
}

export async function dailyEmailTickJob() {
  if (!rules.dailyEmail.enabled) return;
  try {
    await queueDueEmails();
  } finally {
    await scheduleTick(new Date(Date.now() + rules.dailyEmail.tickMinutes * 60_000));
  }
}

