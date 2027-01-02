import type { ActivityData, ActivityKind } from "@/domain/activityLog";
import type { RecheckSituation } from "@/domain/recheck";
import type { FactState, RecallFact } from "@/domain/recall";
import type { TrackType } from "@/domain/trackType";
import type { LearnFocus, LearnState, LessonState, TopicLesson } from "@/domain/learnFirst";
import { sql } from "drizzle-orm";
import { bigint, bigserial, boolean, check, date, index, integer, jsonb, numeric, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { StoredPreview, StoredUpdate } from "@/domain/tracks";
import type { SubjectStyle } from "@/domain/subjectStyle";
import type { Cover } from "@/domain/trackCover";
import type { Scene } from "@/domain/visualScene";
import type { Angle } from "@/domain/angles";
import type { CheckState, PieceLesson } from "@/domain/missingPiece";
import type { TestSheet } from "@/domain/testPrep";
import type { FactPicture } from "@/domain/facts";
import type { MarkingPoint } from "@/domain/checkpoint";

// Tables from docs/06-data.md, added milestone by milestone.

export const jobStatus = pgEnum("job_status", ["queued", "running", "done", "failed"]);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull().$type<unknown>(),
    status: jobStatus("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAt: timestamp("run_at", { withTimezone: true }).notNull().defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("jobs_ready_idx").on(t.status, t.runAt)],
);

// ── M1 · Accounts ───────────────────────────────────────────────────────────

export const parents = pgTable(
  "parents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    passwordHash: text("password_hash").notNull(),
    timeZone: text("time_zone").notNull().default("UTC"),
    /** Sign-up consent: the parent confirmed they are the children's parent or guardian and agreed to the policies. */
    consentedAt: timestamp("consented_at", { withTimezone: true }),
    /** Which version of the terms and privacy policy they agreed to (config/legal.ts). */
    consentVersion: text("consent_version"),
    /** The owner's override of the AI allowance for this family (rules.aiLimits.perAccountUsd when null). */
    aiLimitUsd: numeric("ai_limit_usd", { precision: 10, scale: 2, mode: "number" }),
    /** The daily email about yesterday's practice (owner, 2026-12-17): on unless the parent turned it off. */
    dailyEmail: boolean("daily_email").notNull().default(true),
    /** When the Activity page was last opened (owner, 2027-01-02): what matters since then is counted in the menu. */
    activitySeenAt: timestamp("activity_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("parents_email_unique").on(sql`lower(${t.email})`)],
);

/** 0.2 (editions §2.3): who controls a learner. Self-managed learners control themselves; parent-managed, their parent. */
export const learnerType = pgEnum("learner_type", ["self_managed", "parent_managed"]);

export const students = pgTable(
  "students",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    type: learnerType("type").notNull().default("parent_managed"),
    /** Set exactly when the learner is parent-managed. */
    parentId: uuid("parent_id").references(() => parents.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    className: text("class_name").notNull().default(""),
    /** Parent-managed learners sign in with a username. */
    username: text("username"),
    /** Self-managed learners sign in with their email, which receives their codes. */
    email: text("email"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    dateOfBirth: date("date_of_birth", { mode: "string" }),
    /** Self-managed sign-up consent (as parents.consented_at). */
    consentedAt: timestamp("consented_at", { withTimezone: true }),
    consentVersion: text("consent_version"),
    /** The owner's override of a self-managed learner's AI allowance (rules.aiLimits.perAccountUsd when null). */
    aiLimitUsd: numeric("ai_limit_usd", { precision: 10, scale: 2, mode: "number" }),
    passwordHash: text("password_hash").notNull(),
    timeZone: text("time_zone").notNull().default("UTC"),
    /** As parents.activity_seen_at, for a self-managed learner. */
    activitySeenAt: timestamp("activity_seen_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("students_username_unique").on(sql`lower(${t.username})`),
    uniqueIndex("students_email_unique").on(sql`lower(${t.email})`),
    index("students_parent_idx").on(t.parentId),
    check("students_parent_by_type", sql`(${t.type} = 'parent_managed') = (${t.parentId} is not null)`),
    check(
      "students_sign_in_by_type",
      sql`(${t.type} = 'parent_managed' and ${t.username} is not null) or (${t.type} = 'self_managed' and ${t.email} is not null)`,
    ),
  ],
);

export const parentLinkKind = pgEnum("parent_link_kind", ["manages", "consents"]);
export const parentLinkStatus = pgEnum("parent_link_status", ["active", "pending", "declined", "ended"]);

/**
 * Parent ↔ learner (editions §3). "manages": a parent-managed child (students.parent_id is the fast path).
 * "consents": a parent consenting for an under-18 self-managed learner (M10).
 */
export const parentLinks = pgTable(
  "parent_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id")
      .notNull()
      .references(() => parents.id, { onDelete: "cascade" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    kind: parentLinkKind("kind").notNull(),
    status: parentLinkStatus("status").notNull().default("active"),
    /** "email_code" in 0.2; "manual" and "digilocker" later (roadmap items 13, 14). */
    verificationLevel: text("verification_level"),
    givenAt: timestamp("given_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("parent_links_unique").on(t.parentId, t.studentId, t.kind), index("parent_links_student_idx").on(t.studentId)],
);

export const codePurpose = pgEnum("code_purpose", ["verify_email", "sign_in", "reset_password", "change_email"]);

export const codes = pgTable(
  "codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The parent's own codes, and their children's (with studentId). Null for a self-managed learner's codes. */
    parentId: uuid("parent_id").references(() => parents.id, { onDelete: "cascade" }),
    /** Set when the code was requested for a student (sign-in or reset). */
    studentId: uuid("student_id").references(() => students.id, { onDelete: "cascade" }),
    purpose: codePurpose("purpose").notNull(),
    codeHash: text("code_hash").notNull(),
    sentTo: text("sent_to").notNull(),
    /** change_email only: the address being confirmed. */
    newEmail: text("new_email"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    triesLeft: integer("tries_left").notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("codes_owner_idx").on(t.parentId, t.purpose, t.createdAt),
    index("codes_student_idx").on(t.studentId, t.purpose, t.createdAt),
    check("codes_has_owner", sql`${t.parentId} is not null or ${t.studentId} is not null`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    parentId: uuid("parent_id").references(() => parents.id, { onDelete: "cascade" }),
    studentId: uuid("student_id").references(() => students.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [check("sessions_one_owner", sql`(${t.parentId} is null) <> (${t.studentId} is null)`)],
);

export const signInFailures = pgTable(
  "sign_in_failures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    identifier: text("identifier").notNull(),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sign_in_failures_idx").on(t.identifier, t.createdAt)],
);

// ── AI cost controls ────────────────────────────────────────────────────────

export const aiPurpose = pgEnum("ai_purpose", ["track_chat", "track_update", "write_exam", "mark_answers", "write_flashcards", "write_pool", "draw_visuals", "find_missing_piece", "write_test_prep", "write_test_sheet", "write_facts", "pick_fact_picture", "write_lessons", "recheck_mark"]);

/**
 * One row per Claude call, with its estimated cost. The family link is cleared if the account is deleted, so the
 * month's spend stays correct without keeping anything personal.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id").references(() => parents.id, { onDelete: "set null" }),
    /** The learner the call was for; for a self-managed learner (no parent) this is the account holder. */
    studentId: uuid("student_id").references(() => students.id, { onDelete: "set null" }),
    purpose: aiPurpose("purpose").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("ai_usage_created_idx").on(t.createdAt),
    index("ai_usage_parent_idx").on(t.parentId, t.createdAt),
    index("ai_usage_student_idx").on(t.studentId, t.createdAt),
  ],
);

/** Budget emails already sent, so each goes once per month ("2026-11", "warn" | "reached"). */
export const aiBudgetAlerts = pgTable(
  "ai_budget_alerts",
  {
    month: text("month").notNull(),
    level: text("level").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.month, t.level] })],
);

/** Requests per client IP and action in fixed windows (rules.rateLimits). Old windows are pruned as new ones start. */
export const rateLimitHits = pgTable(
  "rate_limit_hits",
  {
    bucket: text("bucket").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bucket, t.windowStart] })],
);

// ── Closed beta · access requests and invitations ──────────────────────────

export const accessRequestStatus = pgEnum("access_request_status", ["pending", "invited"]);

/** Someone asked for access from the landing page. One row per email; asking again updates it. */
export const accessRequests = pgTable(
  "access_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    note: text("note"),
    status: accessRequestStatus("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    invitedAt: timestamp("invited_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("access_requests_email_unique").on(sql`lower(${t.email})`)],
);

/**
 * A sign-up link sent by the owner. The token is stored hashed. Sign-up (1a) attaches the unverified parent;
 * verifying the email (1b) uses the invitation up.
 */
export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    claimedByParentId: uuid("claimed_by_parent_id").references(() => parents.id, { onDelete: "set null" }),
    /** 0.2: a self-managed learner who signed up with this invitation. */
    claimedByStudentId: uuid("claimed_by_student_id").references(() => students.id, { onDelete: "set null" }),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invitations_email_idx").on(sql`lower(${t.email})`)],
);

// ── M3 · Tracks, questions, exams ──────────────────────────────────────────

export const trackStatus = pgEnum("track_status", ["draft", "active", "paused", "goal_reached", "archived"]);
export const nextExamState = pgEnum("next_exam_state", ["none", "writing", "ready", "failed"]);
/** Why the next exam's writing is postponed (the job waits and retries; it hasn't failed). */
export const examHold = pgEnum("exam_hold", ["allowance", "daily_limit", "budget", "consent"]);

/** How a track's exams are made (owner, 2026-11-18): picked from a question pool, or freshly written after each exam. */
export const questionMode = pgEnum("question_mode", ["pool", "fresh"]);

export const tracks = pgTable(
  "tracks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    /** Null while the track is a draft (the chat is still going). */
    name: text("name"),
    status: trackStatus("status").notNull().default("draft"),
    testDate: date("test_date", { mode: "string" }),
    testLabel: text("test_label"),
    goalThreshold: integer("goal_threshold"),
    goalRunLength: integer("goal_run_length"),
    goalProgress: integer("goal_progress").notNull().default(0),
    /** Goal progress counts only exams numbered above this (set when the goal is restarted, rules §3). */
    goalSinceExam: integer("goal_since_exam").notNull().default(0),
    goalReachedAt: timestamp("goal_reached_at", { withTimezone: true }),
    /** Parent preferences agreed in the chat, e.g. "more calculations on parallel circuits". */
    focusNotes: text("focus_notes"),
    nextExam: nextExamState("next_exam").notNull().default("none"),
    /** Set while nextExam is "writing" but postponed, so cards say why instead of "being prepared" forever. */
    nextExamHold: examHold("next_exam_hold"),
    /** Index into the track colour palette (domain/trackColors.ts), picked when the track is created (owner, 2026-11-16). */
    colorIndex: integer("color_index").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    /** While archived (roadmap 22): the status it had, so Restore puts it back. */
    archivedFrom: trackStatus("archived_from"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /** A sample track (owner, 2026-11-18), e.g. "solar_system": exams come from its stored bank, never the AI. */
    sampleKey: text("sample_key"),
    /** "pool": exams picked from batches of questions (roadmap 23); "fresh": each exam written after the last is marked. */
    questionMode: questionMode("question_mode").notNull().default("pool"),
    /** When its facts from history were written (owner, 2026-12-11); null = not yet. Written once per track. */
    factsWrittenAt: timestamp("facts_written_at", { withTimezone: true }),
    /**
     * What the goal needs besides the score run (rules §3): "all_mastered" on tracks created from 2026-12-11 (topic
     * mastery), null on older tracks, which keep rules.goal.coverage.
     */
    goalCoverage: text("goal_coverage").$type<"all_strong" | "all_tested" | "off" | "all_mastered">(),
    /**
     * How short answers are written and marked (owner, 2026-12-15): "humanities" marks the idea, part by part, with a
     * note when the textbook words it differently. Null on older tracks: read from the track name (domain/subjectStyle).
     */
    subjectStyle: text("subject_style").$type<SubjectStyle>(),
    /** Learn first (owner, 2026-12-30; domain/learnFirst.ts): null on an ordinary track. */
    learnState: text("learn_state").$type<LearnState>(),
    /** The part being taught, from 1. */
    learnPart: integer("learn_part").notNull().default(0),
    /** A parent opened the exam of this part (and earlier ones) without its lessons. */
    learnUnlockedPart: integer("learn_unlocked_part").notNull().default(0),
    /** A round on the weakest topics (owner, 2026-12-31): its topics; null when the whole chapter is taught. Kept when stopped by hand, so it can go on. */
    learnFocus: jsonb("learn_focus").$type<LearnFocus>(),
    /** Rounds on weak topics so far; the number of the current or latest one. */
    learnRound: integer("learn_round").notNull().default(0),
    /** The track's last exam number when the lessons were ended by hand; null when they weren't. */
    learnStoppedAt: integer("learn_stopped_at"),
    /** Fast Track, Learner Track or Fast + Learner Track (owner, 2027-01-02; domain/trackType.ts). */
    trackType: text("track_type").$type<TrackType>().notNull().default("fast"),
    /** When "Your plan" was seen and Start pressed; the screen shows once per track, before anything is started. */
    planSeenAt: timestamp("plan_seen_at", { withTimezone: true }),
    /** The track's drawing (owner, 2027-01-02; domain/trackCover.ts); null: cards show a symbol. */
    cover: jsonb("cover").$type<Cover>(),
    /** When the drawing was made, or given up on; null = not yet. */
    coverDrawnAt: timestamp("cover_drawn_at", { withTimezone: true }),
  },
  (t) => [index("tracks_student_idx").on(t.studentId, t.status)],
);

export const topics = pgTable(
  "topics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    position: integer("position").notNull(),
    addedInMessageId: uuid("added_in_message_id"),
    revisionOnly: boolean("revision_only").notNull().default(false),
    /** Learn first: the part that teaches this topic, from 1; null when it isn't taught here. */
    learnPart: integer("learn_part"),
  },
  (t) => [index("topics_track_idx").on(t.trackId, t.position)],
);

export const messageAuthor = pgEnum("message_author", ["parent", "ai", "learner"]);
/** "create": the chat that made the track (2e/2f). "extend": later chats that add topics or material (2j, Add material). */
export const messageKind = pgEnum("message_kind", ["create", "extend"]);

export const trackMessages = pgTable(
  "track_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    author: messageAuthor("author").notNull(),
    kind: messageKind("kind").notNull().default("create"),
    text: text("text").notNull(),
    /** AI turns of the create chat: the track preview as agreed so far. */
    preview: jsonb("preview").$type<StoredPreview>(),
    /** AI turns of an extend chat: the proposed update, and whether it was applied. */
    update: jsonb("update").$type<StoredUpdate>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("track_messages_track_idx").on(t.trackId, t.createdAt)],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** "track_message" in 0.1; answer uploads (0.15) add another owner type with its own FK column. */
    ownerType: text("owner_type").notNull(),
    /** Owner for "track_message"; the FK cascade removes rows when a track, student or parent is deleted. */
    trackMessageId: uuid("track_message_id").references(() => trackMessages.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull(),
    mediaType: text("media_type").notNull(),
    originalName: text("original_name").notNull(),
    /** What the AI read on it, e.g. "Page 142". */
    label: text("label"),
    extractedText: text("extracted_text"),
    unreadable: boolean("unreadable").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("attachments_track_message_idx").on(t.trackMessageId)],
);

/** "long": a checkpoint's written answer (owner, 2026-12-12), marked point by point. */
export const questionType = pgEnum("question_type", ["multiple_choice", "short", "long"]);

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    type: questionType("type").notNull(),
    prompt: text("prompt").notNull(),
    options: jsonb("options").$type<string[]>().notNull().default([]),
    correctOption: integer("correct_option"),
    expectedAnswer: text("expected_answer"),
    marks: integer("marks").notNull().default(1),
    difficulty: integer("difficulty").notNull(),
    explanation: text("explanation").notNull(),
    /** A new wording of a missed question (question pool, roadmap 23): the two count as one idea for repeats. */
    variantOf: uuid("variant_of").references((): AnyPgColumn => questions.id, { onDelete: "set null" }),
    /** What the question asks of its fact (domain/angles.ts, owner 2026-12-11); null on questions written before. */
    angle: text("angle").$type<Angle>(),
    /** A picture-angle question's figure, drawn in the stem (domain/visualScene.ts, one step); null otherwise. */
    figure: jsonb("figure").$type<Scene>(),
    /** A picture shown under a wrong answer (domain/visualScene.ts); null when none helps or not drawn yet. */
    visual: jsonb("visual").$type<Scene>(),
    /** When the picture job looked at this question (null: still to do). */
    visualDrawnAt: timestamp("visual_drawn_at", { withTimezone: true }),
    /** A written answer's marking points, one per mark, each showing one topic (domain/checkpoint.ts); null otherwise. */
    markingPoints: jsonb("marking_points").$type<MarkingPoint[]>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("questions_track_idx").on(t.trackId, t.topicId), index("questions_visual_todo_idx").on(t.trackId).where(sql`visual_drawn_at is null`)],
);

/**
 * Test prep (owner, 2026-12-10; docs/plan-test-prep.md): rounds of papers on a finished track's hardest topics, and
 * a sheet of the points most often got wrong. One per track per learner's day; its papers are exams with test_prep_id.
 */
export const testPreps = pgTable(
  "test_preps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    /** The learner's day it was started on (their time zone). */
    day: date("day", { mode: "string" }).notNull(),
    /** The round being written now, or null. */
    writingRound: integer("writing_round"),
    /** What that round is (owner, 2026-12-10): a practice round or a mock test. Null for round 1 and older rows (practice). */
    writingKind: text("writing_kind").$type<"practice" | "mock">(),
    /** Why writing is postponed (as tracks.next_exam_hold), or null. */
    hold: text("hold").$type<"allowance" | "daily_limit" | "budget" | "consent">(),
    writeFailed: boolean("write_failed").notNull().default(false),
    sheet: jsonb("sheet").$type<TestSheet>(),
    /** writing → ready, or none (nothing missed, or a sample track), or failed. */
    sheetState: text("sheet_state").$type<"writing" | "ready" | "none" | "failed">().notNull().default("writing"),
    /** The learner pressed "Mark as completed" after full marks (owner, 2026-12-11): the track leaves Today's cards for Completed. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("test_preps_track_idx").on(t.trackId, t.createdAt)],
);

/**
 * A fact from history before an exam paper (owner, 2026-12-11): a short story behind one of the track's topics, with a
 * picture (a public-domain or openly licensed one from Wikimedia Commons, else drawn). Written once per track and
 * shown at most once each.
 */
export const trackFacts = pgTable(
  "track_facts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** The topic's name, exactly as on the track. */
    topic: text("topic").notNull(),
    /** "Invention", "Who figured it out", "Myth tested"… */
    kind: text("kind").notNull(),
    /** "1668 · Cambridge, England" */
    when: text("when").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    /** Search words for a real picture on Wikimedia Commons, or null. */
    pictureQuery: text("picture_query"),
    picture: jsonb("picture").$type<FactPicture>(),
    /** Null until the picture search has run (found or not). */
    pictureDoneAt: timestamp("picture_done_at", { withTimezone: true }),
    shownAt: timestamp("shown_at", { withTimezone: true }),
    shownExamId: uuid("shown_exam_id"),
    /** "That doesn't look right": never shown again. */
    flaggedAt: timestamp("flagged_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("track_facts_track_idx").on(t.trackId, t.position)],
);

export const examStatus = pgEnum("exam_status", ["ready", "in_progress", "submitted", "marking", "marked"]);

export const exams = pgTable(
  "exams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    /** The learner's nth exam on owlrnd, across all tracks; fixed when the exam is started (owner, 2026-11-16). */
    overallNumber: integer("overall_number"),
    status: examStatus("status").notNull().default("ready"),
    score: integer("score"),
    /** A short end-game paper (rules §4, owner 2026-12-02): the learner's button says "Start end-game". */
    endGame: boolean("end_game").notNull().default(false),
    /** A test prep paper (owner, 2026-12-10): never counts towards the goal or the track's exam list. */
    testPrepId: uuid("test_prep_id").references((): AnyPgColumn => testPreps.id, { onDelete: "cascade" }),
    testPrepRound: integer("test_prep_round"),
    /** Practice round or mock test (owner, 2026-12-10); null on older test prep papers (practice). */
    testPrepKind: text("test_prep_kind").$type<"practice" | "mock">(),
    /** A checkpoint (owner, 2026-12-12): the paper ends with written answers (rules.checkpoint). */
    checkpoint: boolean("checkpoint").notNull().default(false),
    /** An easier exam after lessons (Learn first, owner 2026-12-30): the part it follows. Never counts towards the normal goal. */
    learnPart: integer("learn_part"),
    /** The round on weak topics it belongs to; 0 for the chapter's parts and every other exam. */
    learnRound: integer("learn_round").notNull().default(0),
    /** Learn first, owner 2027-01-02: between the easier exams and normal ones, mostly answers from memory. Only these count towards "Basics done". */
    learnBridge: boolean("learn_bridge").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    markedAt: timestamp("marked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("exams_track_number_unique").on(t.trackId, t.number),
    index("exams_student_idx").on(t.studentId, t.status),
    uniqueIndex("exams_student_overall_unique").on(t.studentId, t.overallNumber),
  ],
);

export const examQuestions = pgTable(
  "exam_questions",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** Test prep, a stuck topic (owner, 2026-12-10): asked a level easier; a right answer doesn't count towards clearing it. */
    easier: boolean("easier").notNull().default(false),
    /** Test prep, a stuck topic: the "How it works" note shown above the question. */
    howItWorks: text("how_it_works"),
  },
  (t) => [primaryKey({ columns: [t.examId, t.position] })],
);

// ── M4 · Answers ───────────────────────────────────────────────────────────

export const answers = pgTable(
  "answers",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    /** Multiple choice: 0–3. */
    chosenOption: integer("chosen_option"),
    /** Short answer: what the student typed. */
    text: text("text"),
    savedAt: timestamp("saved_at", { withTimezone: true }).notNull().defaultNow(),
    /** When it was typed (browser clock, ms) and in which tab, so a late save can't replace a newer one (rules §5). */
    editedAt: bigint("edited_at", { mode: "number" }),
    editedIn: text("edited_in"),
  },
  (t) => [primaryKey({ columns: [t.examId, t.questionId] })],
);

/** Photos of working added to a written answer (owner, 2026-12-12), at most rules.checkpoint.maxPhotos each. */
export const answerFiles = pgTable(
  "answer_files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull(),
    mediaType: text("media_type").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("answer_files_answer_idx").on(t.examId, t.questionId, t.createdAt)],
);

// ── M5 · Marking, topic strength, points ───────────────────────────────────

export const verdict = pgEnum("verdict", ["correct", "missed"]);
export const markedBy = pgEnum("marked_by", ["rule", "ai"]);

export const marks = pgTable(
  "marks",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    marksAwarded: integer("marks_awarded").notNull(),
    verdict: verdict("verdict").notNull(),
    /** One line for the student about a miss (from the AI for short answers). */
    reason: text("reason"),
    markedBy: markedBy("marked_by").notNull(),
    /** A written answer: which marking points were met, in order. */
    points: jsonb("points").$type<boolean[]>(),
    /** A written answer with photos: what the AI read from them, shown so a misread is easy to spot. */
    readFromPhoto: text("read_from_photo"),
    /** Humanities (owner, 2026-12-15): marks given for the idea, with how the textbook puts it ("As per the textbook: …"). Languages: "Correct form: …". */
    textbookNote: text("textbook_note"),
  },
  (t) => [primaryKey({ columns: [t.examId, t.questionId] })],
);

/** "Check this mark again" (owner, 2026-12-31; rules §6a): at most one per question of an exam. A failed one may be asked again. */
export const markRechecks = pgTable(
  "mark_rechecks",
  {
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    status: text("status").$type<"checking" | "raised" | "kept" | "failed">().notNull().default("checking"),
    askedBy: text("asked_by").$type<"learner" | "parent">().notNull(),
    /** Why they think it's right, in their words. */
    note: text("note"),
    situation: text("situation").$type<RecheckSituation>(),
    /** To the learner. */
    message: text("message"),
    awardedBefore: integer("awarded_before").notNull(),
    marksBefore: integer("marks_before").notNull(),
    awardedAfter: integer("awarded_after"),
    marksAfter: integer("marks_after"),
    scoreBefore: integer("score_before").notNull(),
    scoreAfter: integer("score_after"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    doneAt: timestamp("done_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.examId, t.questionId] })],
);

/** One row per marked question; topic strength comes from each topic's last 5 rows (rules §4). */
export const topicResults = pgTable(
  "topic_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    correct: boolean("correct").notNull(),
    answeredAt: timestamp("answered_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("topic_results_topic_idx").on(t.studentId, t.topicId, t.answeredAt)],
);

export const pointsKind = pgEnum("points_kind", ["finish", "correct", "improvement", "topic_strong", "perfect", "streak", "flashcards"]);

/** Points only add up (rules §8): the total is the sum of these rows. */
export const pointsEvents = pgTable(
  "points_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    /**
     * The exam that earned it; null for a flashcard session (0.3), which sets `flashcardSessionId` instead. Both
     * become null when the track is deleted (roadmap 22): points already earned stay with the learner.
     */
    examId: uuid("exam_id").references(() => exams.id, { onDelete: "set null" }),
    flashcardSessionId: uuid("flashcard_session_id").references((): AnyPgColumn => flashcardSessions.id, { onDelete: "set null" }),
    kind: pointsKind("kind").notNull(),
    points: integer("points").notNull(),
    label: text("label").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("points_events_student_idx").on(t.studentId, t.createdAt),
    // One award per flashcard session.
    uniqueIndex("points_events_flashcard_session_idx").on(t.flashcardSessionId),
    // At most one source; none once its track has been deleted.
    check("points_events_source", sql`${t.examId} is null or ${t.flashcardSessionId} is null`),
  ],
);

// ── 0.2 M10 · Under-18 consent (editions §2.4) ─────────────────────────────

export const consentStatus = pgEnum("consent_status", ["pending", "agreed", "declined", "expired"]);

/**
 * A parent's consent for an under-18 self-managed learner. The parent usually has no owlrnd account, so their name
 * and email live here. One open request per learner: Resend or Change email ends the earlier one ("expired").
 * The parent proves they read that inbox with a 6-digit code (rules §1), held here rather than in `codes`.
 */
export const consentRequests = pgTable(
  "consent_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Cleared when the learner's account is deleted: the request (who was asked, the answer) stays as audit. */
    studentId: uuid("student_id").references(() => students.id, { onDelete: "set null" }),
    parentName: text("parent_name").notNull(),
    parentEmail: text("parent_email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    linkExpiresAt: timestamp("link_expires_at", { withTimezone: true }).notNull(),
    status: consentStatus("status").notNull().default("pending"),
    /** "email_code" in 0.2; "manual" and "digilocker" later (roadmap items 13, 14). */
    verificationLevel: text("verification_level"),
    /** The parent asked for a read-only progress view (the page comes in 0.2.x). */
    progressView: boolean("progress_view").notNull().default(false),
    /** With the progress view, the daily email about yesterday's practice (owner, 2026-12-17); off once they stop it. */
    dailyEmail: boolean("daily_email").notNull().default(true),
    policyVersion: text("policy_version"),
    codeHash: text("code_hash"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    codeTriesLeft: integer("code_tries_left").notNull().default(0),
    codeUsedAt: timestamp("code_used_at", { withTimezone: true }),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    answeredAt: timestamp("answered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("consent_requests_student_idx").on(t.studentId, t.createdAt)],
);

export const consentEventKind = pgEnum("consent_event_kind", [
  "requested",
  "link_resent",
  "email_changed",
  "reminder_sent",
  "code_sent",
  "code_wrong",
  "code_verified",
  "agreed",
  "declined",
  "paused_no_answer",
]);

/**
 * The audit record of consent (editions §2.4): every request, code and answer. Kept when the learner's account is
 * deleted (their id is cleared); it holds no answers or practice data.
 */
export const consentEvents = pgTable(
  "consent_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    requestId: uuid("request_id").references(() => consentRequests.id, { onDelete: "set null" }),
    studentId: uuid("student_id").references(() => students.id, { onDelete: "set null" }),
    kind: consentEventKind("kind").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("consent_events_request_idx").on(t.requestId, t.at), index("consent_events_student_idx").on(t.studentId, t.at)],
);

// ── 0.3 Flashcards (docs/plan-0.3-flashcards.md) ────────────────────────────

export const flashcardSource = pgEnum("flashcard_source", ["material", "missed_question"]);

/**
 * A track's deck. Cards belong to the track (and so to one learner's account; terms, "Your material") and go with
 * it. `box` and `dueAt` are the spaced-repetition state: box 1–5, due again after rules.flashcards.boxDays.
 */
export const flashcards = pgTable(
  "flashcards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    front: text("front").notNull(),
    answer: text("answer").notNull(),
    explanation: text("explanation").notNull(),
    source: flashcardSource("source").notNull().default("material"),
    /** For a card made from a missed exam question: that question (so it becomes a card only once). */
    sourceQuestionId: uuid("source_question_id").references(() => questions.id, { onDelete: "set null" }),
    box: integer("box").notNull().default(1),
    /** A picture shown on the answer side (domain/visualScene.ts); null when none helps or not drawn yet. */
    visual: jsonb("visual").$type<Scene>(),
    /** When the picture job looked at this card (null: still to do). */
    visualDrawnAt: timestamp("visual_drawn_at", { withTimezone: true }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("flashcards_track_due_idx").on(t.trackId, t.dueAt),
    index("flashcards_topic_idx").on(t.topicId),
    uniqueIndex("flashcards_source_question_unique").on(t.trackId, t.sourceQuestionId),
  ],
);

/** One practice session on a track's deck. */
export const flashcardSessions = pgTable(
  "flashcard_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    cardsSeen: integer("cards_seen").notNull().default(0),
    gotIt: integer("got_it").notNull().default(0),
  },
  (t) => [index("flashcard_sessions_student_idx").on(t.studentId, t.startedAt), index("flashcard_sessions_track_idx").on(t.trackId, t.startedAt)],
);

export const flashcardResult = pgEnum("flashcard_result", ["got_it", "not_yet"]);

/** Each card shown in a session and how the learner said it went. */
export const flashcardReviews = pgTable(
  "flashcard_reviews",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => flashcardSessions.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => flashcards.id, { onDelete: "cascade" }),
    result: flashcardResult("result").notNull(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.cardId] })],
);

// ── The missing piece (owner, 2026-12-02) ─────────────────────────────────────

export const missingPieceStatus = pgEnum("missing_piece_status", ["none_found", "active", "cleared"]);

/** One piece of a learner's missed answers on a topic, quoted to the parent (question, what they wrote, the answer). */
export type MissingPieceEvidence = { exam: number; question: string; given: string; expected: string; /** One line on what went wrong (from the lesson). */ fix?: string };

/**
 * A check of a slipping topic for a repeated mistake (rules.missingPiece). "none_found" rows keep the check from
 * running again too soon; "active" is an open missing piece (one per track); "cleared" once the topic is strong.
 * The parent is emailed when one opens and when it clears.
 */
export const missingPieces = pgTable(
  "missing_pieces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    status: missingPieceStatus("status").notNull(),
    /** The exam after which the topic was checked. */
    examNumber: integer("exam_number").notNull(),
    /** The repeated mistake, in one sentence about the learner (for the parent). */
    mistake: text("mistake"),
    /** The right idea, in one sentence. */
    idea: text("idea"),
    /** A question the parent can ask to talk it through. */
    askParent: text("ask_parent"),
    evidence: jsonb("evidence").$type<MissingPieceEvidence[]>().notNull().default([]),
    /** The learner's lesson (written when the piece opens); null until written, and then the next exam waits for it. */
    lesson: jsonb("lesson").$type<PieceLesson>(),
    /** Step 2's picture, or null when none helps. */
    scene: jsonb("scene").$type<Scene>(),
    /** Where the learner is in the four check questions. */
    checkState: jsonb("check_state").$type<CheckState>(),
    /** All four check questions right: the next exam opens. */
    passedAt: timestamp("passed_at", { withTimezone: true }),
    /** The parent opened the next exam without the check. */
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }),
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    clearedExamNumber: integer("cleared_exam_number"),
    parentEmailedAt: timestamp("parent_emailed_at", { withTimezone: true }),
    clearedEmailedAt: timestamp("cleared_emailed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("missing_pieces_topic_idx").on(t.topicId, t.examNumber),
    uniqueIndex("missing_pieces_one_active").on(t.trackId).where(sql`status = 'active'`),
  ],
);

/**
 * Learn first (owner, 2026-12-30): one short lesson per topic (and per round on weak topics), written a part at a time, with the learner's answers to
 * its two checks.
 */
export const topicLessons = pgTable(
  "topic_lessons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    /** The round on weak topics it was written for; 0 for the chapter's own lessons. */
    round: integer("round").notNull().default(0),
    lesson: jsonb("lesson").$type<TopicLesson>().notNull(),
    /** Its picture, or null when none helps. */
    scene: jsonb("scene").$type<Scene>(),
    /** When the picture was drawn, or found not to help; null while still to do. */
    pictureDoneAt: timestamp("picture_done_at", { withTimezone: true }),
    state: jsonb("state").$type<LessonState>().notNull(),
    /** Its recall questions (owner, 2027-01-02; domain/recall.ts); null until written, empty when they couldn't be. */
    recall: jsonb("recall").$type<RecallFact[]>(),
    /** One per recall question. */
    recallState: jsonb("recall_state").$type<FactState[]>(),
    /** Both checks over: the topic is learned. */
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("topic_lessons_topic_round_unique").on(t.topicId, t.round), index("topic_lessons_track_idx").on(t.trackId)],
);

/** A stretch of time with a track's lessons on screen (owner, 2027-01-01; server/learnTime.ts). */
export const learnVisits = pgTable(
  "learn_visits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => students.id, { onDelete: "cascade" }),
    trackId: uuid("track_id")
      .notNull()
      .references(() => tracks.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    /** The last move in it: a page turned, a check answered, the lessons left. */
    lastAt: timestamp("last_at", { withTimezone: true }).notNull().defaultNow(),
    /** Time learning so far, idle gaps capped. */
    ms: integer("ms").notNull().default(0),
  },
  (t) => [index("learn_visits_student_idx").on(t.studentId, t.lastAt)],
);

// ── Daily email to parents (owner, 2026-12-17; docs/plan-daily-email.md) ─────────

export const dailyEmailStatus = pgEnum("daily_email_status", ["queued", "sent", "skipped_empty", "failed"]);

/**
 * One row per recipient per day covered: written when the day's email is queued, so a second tick or a retried job
 * never sends it twice. `recipientId` is a parent's id ("parent") or a consent request's id ("consent").
 */
export const dailyEmails = pgTable(
  "daily_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientKind: text("recipient_kind").$type<"parent" | "consent">().notNull(),
    recipientId: uuid("recipient_id").notNull(),
    /** The day the email covers, in the recipient's time zone. */
    day: date("day", { mode: "string" }).notNull(),
    status: dailyEmailStatus("status").notNull().default("queued"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("daily_emails_unique").on(t.recipientKind, t.recipientId, t.day)],
);

// ── The Activity page (owner, 2027-01-02) ──────────────────────────────────

/**
 * One line of the Activity page (domain/activityLog.ts, rules §10a): written where the thing happens, never changed.
 * `parent_id` is the account it belongs to, or null for a self-managed learner's own (`student_id` then says whose).
 * Lines go with the student or the account; when only the track is deleted they stay, with the track's name in `data`.
 */
export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** The order of things recorded in the same moment. */
    seq: bigserial("seq", { mode: "number" }).notNull(),
    parentId: uuid("parent_id").references(() => parents.id, { onDelete: "cascade" }),
    /** Null for what happened to the parent's own account, and for a student who was removed. */
    studentId: uuid("student_id").references(() => students.id, { onDelete: "cascade" }),
    trackId: uuid("track_id").references(() => tracks.id, { onDelete: "set null" }),
    examId: uuid("exam_id").references(() => exams.id, { onDelete: "set null" }),
    kind: text("kind").$type<ActivityKind>().notNull(),
    /** Who did it; null when it happened by itself. */
    doneBy: text("done_by").$type<"parent" | "learner">(),
    data: jsonb("data").$type<ActivityData>().notNull().default({}),
    at: timestamp("at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (t) => [
    index("activity_events_parent_idx").on(t.parentId, t.at, t.seq),
    index("activity_events_student_idx").on(t.studentId, t.at, t.seq),
    check("activity_events_owner", sql`${t.parentId} is not null or ${t.studentId} is not null`),
  ],
);
