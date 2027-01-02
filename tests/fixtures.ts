// Test data for Playwright: plain SQL (the app's server modules can't load outside Next.js).
import { hash } from "@node-rs/argon2";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { config } from "dotenv";
import pg from "pg";
import { sampleVisuals } from "../src/content/visuals/samples";

config({ path: ".env.local", quiet: true });
// Opened on first use, and again after closeDb() (Playwright runs afterAll hooks when a worker restarts).
let _pool: pg.Pool | null = null;
const pool = new Proxy({} as pg.Pool, {
  get(_t, prop) {
    _pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
    const v = (_pool as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(_pool) : v;
  },
});

export const uid = () => randomUUID().slice(0, 8);

export async function createFamily(opts: { password?: string; studentPassword?: string; studentName?: string } = {}) {
  const tag = uid();
  const parent = { name: `Parent ${tag}`, email: `parent-${tag}@test.owlrnd`, password: opts.password ?? "parentpass1" };
  const student = { name: opts.studentName ?? "Scout", username: `scout.${tag}`, password: opts.studentPassword ?? "practice1" };
  const { rows } = await pool.query(
    `insert into parents (name, email, password_hash, email_verified_at) values ($1, $2, $3, now()) returning id`,
    [parent.name, parent.email, await hash(parent.password)],
  );
  const parentId = rows[0].id as string;
  const st = await pool.query(`insert into students (parent_id, name, class_name, username, password_hash) values ($1, $2, 'Class 10', $3, $4) returning id`, [
    parentId,
    student.name,
    student.username,
    await hash(student.password),
  ]);
  return { parentId, studentId: st.rows[0].id as string, parent, student };
}

/** A self-managed learner (0.2): signs in with their own email, which receives their codes. */
export async function createSelfLearner(opts: { password?: string; name?: string; dateOfBirth?: string } = {}) {
  const tag = uid();
  const learner = { name: opts.name ?? `Learner ${tag}`, email: `learner-${tag}@test.owlrnd`, password: opts.password ?? "learnerpass1" };
  const { rows } = await pool.query(
    `insert into students (type, parent_id, name, email, email_verified_at, password_hash, date_of_birth) values ('self_managed', null, $1, $2, now(), $3, $4) returning id`,
    [learner.name, learner.email, await hash(learner.password), opts.dateOfBirth ?? null],
  );
  return { studentId: rows[0].id as string, learner };
}

/** Moves a learner's consent requests `days` into the past (to test the 30-day pause). */
export async function ageConsentRequests(studentId: string, days: number) {
  await pool.query(`update consent_requests set created_at = created_at - ($2 || ' days')::interval where student_id = $1`, [studentId, String(days)]);
}

export async function deleteSelfLearner(studentId: string) {
  await withDeadlockRetry(() => pool.query(`delete from students where id = $1 and type = 'self_managed'`, [studentId]));
}

/** A self-managed learner by email, as sign-up stored them (or null). */
export async function learnerByEmail(
  email: string,
): Promise<{ id: string; type: string; dateOfBirth: string | null; emailVerifiedAt: Date | null; consentVersion: string | null } | null> {
  const { rows } = await pool.query(
    `select id, type, to_char(date_of_birth, 'YYYY-MM-DD') as "dateOfBirth", email_verified_at as "emailVerifiedAt", consent_version as "consentVersion"
       from students where lower(email) = lower($1)`,
    [email],
  );
  return rows[0] ?? null;
}

export async function deleteLearnerByEmail(email: string) {
  await pool.query(`delete from students where lower(email) = lower($1) and type = 'self_managed'`, [email]);
}

/** A child's date of birth as stored ("YYYY-MM-DD"), by username. */
export async function childDateOfBirth(username: string): Promise<string | null> {
  const { rows } = await pool.query(`select to_char(date_of_birth, 'YYYY-MM-DD') as dob from students where lower(username) = lower($1)`, [username]);
  return rows[0]?.dob ?? null;
}

/**
 * AI spend recorded against an account holder (a family, or a self-managed learner), as one usage row. Dated in
 * January 2020: the allowance counts all time, and this keeps test spend out of the real month's budget.
 */
export async function addAiSpend(holder: { parentId: string } | { studentId: string }, usd: number) {
  const parentId = "parentId" in holder ? holder.parentId : null;
  const studentId = "studentId" in holder ? holder.studentId : null;
  await pool.query(
    `insert into ai_usage (parent_id, student_id, purpose, model, input_tokens, output_tokens, cost_usd, created_at) values ($1, $2, 'track_chat', 'claude-opus-5-5', 0, 0, $3, '2020-01-15')`,
    [parentId, studentId, usd],
  );
}

/** Retries a cleanup that deadlocks with a background job still writing for the same family (e.g. flashcards). */
async function withDeadlockRetry(run: () => Promise<unknown>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (e) {
      if ((e as { code?: string }).code !== "40P01" || attempt >= 4) throw e;
      await new Promise((r) => setTimeout(r, 200 * attempt));
    }
  }
}

export async function deleteParentByEmail(email: string) {
  await withDeadlockRetry(() => pool.query(`delete from parents where lower(email) = lower($1)`, [email]));
  await pool.query(`delete from invitations where lower(email) = lower($1)`, [email]);
  await pool.query(`delete from access_requests where lower(email) = lower($1)`, [email]);
}

/** A closed-beta invitation (as `npm run invite` makes it, without the email). Returns the sign-up path. */
export async function createInvitation(email: string, { expiresInDays = 14 } = {}) {
  const token = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(token).digest("base64url");
  await pool.query(`insert into invitations (email, token_hash, expires_at) values ($1, $2, now() + ($3 || ' days')::interval)`, [email, hash, String(expiresInDays)]);
  return `/sign-up?invite=${token}`;
}

export async function consentFor(email: string): Promise<{ consentedAt: Date | null; consentVersion: string | null } | null> {
  const { rows } = await pool.query(`select consented_at as "consentedAt", consent_version as "consentVersion" from parents where lower(email) = lower($1)`, [email]);
  return rows[0] ?? null;
}

export async function accessRequestFor(email: string): Promise<{ name: string; note: string | null; status: string } | null> {
  const { rows } = await pool.query(`select name, note, status from access_requests where lower(email) = lower($1)`, [email]);
  return rows[0] ?? null;
}

/** The attachments stored in a student's track chats (name and type), oldest first. */
export async function attachmentsFor(studentId: string): Promise<{ name: string; mediaType: string }[]> {
  const { rows } = await pool.query(
    `select a.original_name as name, a.media_type as "mediaType" from attachments a
       join track_messages m on m.id = a.track_message_id join tracks t on t.id = m.track_id
      where t.student_id = $1 order by a.created_at`,
    [studentId],
  );
  return rows;
}

export async function closeDb() {
  const p = _pool;
  _pool = null;
  await p?.end();
}

export type FixtureQuestion = { type: "multiple_choice" | "short" | "long"; /** A written answer's marking points (checkpoints), or a humanities short answer's parts, each naming a topic by its index. */ points?: { text: string; topic: number }[]; prompt: string; options?: string[]; correct?: number; expected?: string; explanation?: string; /** A picture (domain/visualScene.ts), already drawn. */ visual?: unknown };

/** An active track with one ready exam, written straight to the database (no AI). */
export async function createTrackWithExam(
  studentId: string,
  opts: {
    name?: string;
    status?: "active" | "paused" | "goal_reached";
    testDate?: string | null;
    questions?: FixtureQuestion[];
    goal?: { threshold: number; runLength: number };
    topicNames?: string[];
    /** Extra topics with no questions in exam 1, so they stay untested (goal coverage, rules §3). */
    untestedTopics?: string[];
    /** Flashcards already in the deck, due now (0.3), as if the starter deck had been written. */
    flashcards?: number;
    /** The first exam is still being written: no exam yet, next_exam "writing" (and no background job runs). */
    writing?: boolean;
    /** With `writing`: the writing is postponed for this reason (tracks.next_exam_hold). */
    hold?: "allowance" | "daily_limit" | "budget" | "consent";
    /** The first exam's number (facts from history come while every 3rd exam is marked). */
    examNumber?: number;
    /** Facts from history already written for the track, one per topic, with a drawn picture. */
    facts?: boolean;
    /** The exam is a checkpoint (owner, 2026-12-12): give it "long" questions. */
    checkpoint?: boolean;
  } = {},
) {
  const qs =
    opts.questions ??
    Array.from({ length: 10 }, (_, i): FixtureQuestion =>
      i < 6
        ? { type: "multiple_choice", prompt: `Question ${i + 1}: what is the unit of resistance?`, options: ["Ohm", "Volt", "Ampere", "Watt"], correct: 0 }
        : { type: "short", prompt: `Question ${i + 1}: name the law that links V, I and R.`, expected: "Ohm's law" },
    );
  const { rows: tr } = await pool.query(
    `insert into tracks (student_id, name, status, test_date, test_label, goal_threshold, goal_run_length, next_exam, activated_at, plan_seen_at, color_index)
     values ($1, $2, $3, $4, 'unit test', $5, $6, 'ready', now(), now(), (select count(*) % 8 from tracks where student_id = $1)) returning id`,
    [studentId, opts.name ?? "Physics: Current electricity", opts.status ?? "active", opts.testDate ?? null, opts.goal?.threshold ?? 8, opts.goal?.runLength ?? 3],
  );
  const trackId = tr[0].id as string;
  const names = opts.topicNames ?? ["Ohm's law"];
  const tp: { id: string }[] = [];
  for (const [i, name] of names.entries()) {
    const { rows } = await pool.query(`insert into topics (track_id, name, position) values ($1, $2, $3) returning id`, [trackId, name, i]);
    tp.push(rows[0]);
  }
  if (opts.writing) {
    await pool.query(`update tracks set next_exam = 'writing', next_exam_hold = $2 where id = $1`, [trackId, opts.hold ?? null]);
    return { trackId, examId: "" };
  }
  const { rows: ex } = await pool.query(`insert into exams (student_id, track_id, number, status, checkpoint) values ($1, $2, $3, 'ready', $4) returning id`, [studentId, trackId, opts.examNumber ?? 1, !!opts.checkpoint]);
  const examId = ex[0].id as string;
  for (const [i, name] of (opts.untestedTopics ?? []).entries()) {
    await pool.query(`insert into topics (track_id, name, position) values ($1, $2, $3)`, [trackId, name, names.length + i]);
  }
  for (const [i, q] of qs.entries()) {
    const { rows } = await pool.query(
      `insert into questions (track_id, topic_id, type, prompt, options, correct_option, expected_answer, difficulty, explanation, visual, visual_drawn_at, marks, marking_points, angle)
       values ($1, $2, $3, $4, $5, $6, $7, $11, $8, $9, now(), $10, $12, $13) returning id`,
      [
        trackId,
        q.points ? tp[q.points[0]!.topic]!.id : tp[i % tp.length]!.id,
        q.type,
        q.prompt,
        JSON.stringify(q.options ?? []),
        q.correct ?? null,
        q.expected ?? null,
        q.explanation ?? `SECRET-EXPLANATION-${i + 1}`,
        q.visual ? JSON.stringify(q.visual) : null,
        // A humanities short answer with parts (owner, 2026-12-15) earns a mark per part.
        q.type === "long" ? (q.points?.length ?? 3) : (q.points?.length ?? 1),
        q.type === "long" ? 3 : 2,
        q.points ? JSON.stringify(q.points.map((p) => ({ text: p.text, topicId: tp[p.topic]!.id }))) : null,
        q.type === "long" ? "explain" : null,
      ],
    );
    await pool.query(`insert into exam_questions (exam_id, question_id, position) values ($1, $2, $3)`, [examId, rows[0].id, i + 1]);
  }
  if (opts.facts) {
    await pool.query(`update tracks set facts_written_at = now() where id = $1`, [trackId]);
    for (const [i, name] of names.entries()) {
      const scene = sampleVisuals[0]!.scene;
      await pool.query(
        `insert into track_facts (track_id, position, topic, kind, "when", title, body, picture, picture_done_at) values ($1, $2, $3, 'Invention', '1668 · Cambridge, England', $4, $5, $6, now())`,
        [trackId, i, name, `The story behind ${name}`, `Long ago someone worked out ${name}.`, JSON.stringify({ kind: "drawn", scene })],
      );
    }
  }
  for (let i = 0; i < (opts.flashcards ?? 0); i++) {
    await pool.query(`insert into flashcards (track_id, topic_id, front, answer, explanation, source, box, due_at) values ($1, $2, $3, $4, $5, 'material', 1, now())`, [
      trackId,
      tp[i % tp.length]!.id,
      `Card ${i + 1}: what is it?`,
      `Answer ${i + 1}`,
      `Because ${i + 1}.`,
    ]);
  }
  return { trackId, examId };
}

/** A marked exam with the given start and submit times, written straight to the database (no questions). */
export async function addMarkedExam(studentId: string, trackId: string, opts: { number: number; startedAt: Date; submittedAt: Date; score?: number }) {
  await pool.query(
    `insert into exams (student_id, track_id, number, status, score, started_at, submitted_at, marked_at) values ($1, $2, $3, 'marked', $4, $5, $6, $6)`,
    [studentId, trackId, opts.number, opts.score ?? 7, opts.startedAt, opts.submittedAt],
  );
}

/** An open missing piece (owner, 2026-12-02) on a track, with its lesson written, as if found after `afterExam`. */
export async function createMissingPiece(studentId: string, trackId: string, opts: { afterExam?: number; scene?: unknown; lesson?: unknown; evidence?: unknown[] } = {}) {
  const { rows: tp } = await pool.query(`select id from topics where track_id = $1 order by position limit 1`, [trackId]);
  const q = (question: string, options: string[], answer: number, why: string[]) => ({ question, options, answer, why });
  const lesson = {
    cardNote: 'When a question asks for the distance from P to C, you\'ve answered "principal axis". That distance has its own name.',
    title: "P to C is both a line and a length, and each has its own name.",
    lead: "The line through P and C is the principal axis. The length from P to C is the radius of curvature, R.",
    points: [
      "The principal axis is a line: it runs on through P and C and has no length.",
      "The radius of curvature (R) is a length in cm, from P to C.",
      "The focal length is half of it: f = R ÷ 2.",
    ],
    keyIdea: { title: "A line has no length; a distance does.", lead: "Step through the picture to see which is which." },
    checks: [
      { about: "Line or length", variants: [
        q("P and C are 18 cm apart. What is this 18 cm called?", ["The principal axis", "The radius of curvature", "The focal length", "The centre of curvature"], 1, ["That's the line.", "Right: the length P to C.", "That's P to F.", "That's the point C."]),
        q("What is the line through P and C called?", ["The radius of curvature", "The principal axis", "The normal", "The focal length"], 1, ["That's a length.", "Right: the line.", "A normal joins C to the mirror.", "That's a length."]),
      ] },
      { about: "R = 2 × f", variants: [
        q("R = 40 cm. What is f?", ["80 cm", "40 cm", "20 cm", "10 cm"], 2, ["Doubled.", "That's R.", "Right: half of R.", "Halved twice."]),
        q("f = 6 cm. What is R?", ["3 cm", "6 cm", "12 cm", "18 cm"], 2, ["Halved.", "That's f.", "Right: twice f.", "Three times."]),
      ] },
      { about: "Name the point", variants: [
        q("The centre of the sphere the mirror was cut from is called", ["the pole", "the focus", "the centre of curvature", "the principal axis"], 2, ["That's on the mirror.", "That's halfway.", "Right.", "That's a line."]),
        q("The middle of the mirror's surface is called", ["the pole", "the focus", "the centre of curvature", "the principal axis"], 0, ["Right.", "That's in front.", "That's the sphere's centre.", "That's a line."]),
      ] },
      { about: "The sphere", variants: [
        q("A mirror is cut from a sphere of radius 25 cm. Its R is", ["12.5 cm", "25 cm", "50 cm", "75 cm"], 1, ["Half.", "Right.", "Diameter.", "Too big."]),
        q("A mirror is cut from a sphere 30 cm across. Its R is", ["15 cm", "30 cm", "60 cm", "7.5 cm"], 0, ["Right: half the diameter.", "That's the diameter.", "Doubled.", "Halved twice."]),
      ] },
    ],
  };
  const evidence = opts.evidence ?? [
    { exam: 15, question: "The distance from P to C is 16 cm. What is it called?", given: "principle axis", expected: "radius of curvature", fix: "A distance is the radius of curvature." },
    { exam: 23, question: "P and C are 20 cm apart. What is this length called?", given: "principle axis", expected: "radius of curvature" },
  ];
  const { rows } = await pool.query(
    `insert into missing_pieces (student_id, track_id, topic_id, status, exam_number, mistake, idea, ask_parent, evidence, lesson, scene, check_state, parent_emailed_at)
     values ($1, $2, $3, 'active', $4, $5, $6, $7, $8, $9, $10, $11, now()) returning id`,
    [
      studentId, trackId, tp[0].id, opts.afterExam ?? 0,
      "Calls the distance from P to C the principal axis.", "The line is the principal axis; the length P to C is R.", "What's the difference?",
      JSON.stringify(evidence), JSON.stringify(opts.lesson ?? lesson), opts.scene ? JSON.stringify(opts.scene) : null,
      JSON.stringify({ slots: [0, 1, 2, 3].map(() => ({ v: 0, done: false, misses: 0 })) }),
    ],
  );
  return rows[0].id as string;
}

/** Turns a track into one that is learning (Learn first), with part 1's lessons written: one per topic, in order. */
export async function giveLessons(trackId: string, lessons: { lesson: { checks: unknown[] }; scene?: unknown }[]) {
  await pool.query(`update tracks set learn_state = 'learning', track_type = 'learner', learn_part = 1 where id = $1`, [trackId]);
  const { rows } = await pool.query(`update topics set learn_part = 1 where track_id = $1 returning id, position`, [trackId]);
  for (const t of rows as { id: string; position: number }[]) {
    const l = lessons[t.position]!;
    await pool.query(`insert into topic_lessons (track_id, topic_id, lesson, state, scene, picture_done_at) values ($1, $2, $3, $4, $5, now())`, [
      trackId, t.id, JSON.stringify(l.lesson), JSON.stringify({ answers: l.lesson.checks.map(() => []) }), l.scene ? JSON.stringify(l.scene) : null,
    ]);
  }
}

/** One recall question on the track's first lesson, missed on an earlier day and due now. */
export async function giveDueRecall(trackId: string, fact: { question: string; answer: string }) {
  const state = [{ at: 1, right: 2, misses: 1, box: 0, due: "2026-01-01" }];
  await pool.query(`update topic_lessons set recall = $2, recall_state = $3 where id = (select id from topic_lessons where track_id = $1 limit 1)`, [trackId, JSON.stringify([fact]), JSON.stringify(state)]);
}

/** The time kept on a track's lessons. */
export const lessonVisits = async (trackId: string): Promise<{ ms: number }[]> => (await pool.query(`select ms from learn_visits where track_id = $1`, [trackId])).rows;

/** Puts a track giveLessons set up at "Basics done", with `minutes` on its lessons today. */
export async function finishBasics(trackId: string, minutes: number) {
  await pool.query(`update topic_lessons set done_at = now() where track_id = $1`, [trackId]);
  await pool.query(`delete from exams where track_id = $1`, [trackId]);
  await pool.query(`update tracks set learn_state = 'basics_done', next_exam = 'none' where id = $1`, [trackId]);
  await pool.query(`delete from learn_visits where track_id = $1`, [trackId]);
  await pool.query(`insert into learn_visits (student_id, track_id, ms) select student_id, id, $2::int from tracks where id = $1`, [trackId, minutes * 60_000]);
}

/** `n` marked exams with every answer wrong, one multiple choice question per topic, numbered from 101; the waiting exam stays. */
export async function giveWrongExams(trackId: string, n: number) {
  const { rows: tps } = await pool.query(`select t.id, k.student_id from topics t join tracks k on k.id = t.track_id where t.track_id = $1 order by t.position`, [trackId]);
  for (let e = 0; e < n; e++) {
    const { rows: ex } = await pool.query(
      `insert into exams (student_id, track_id, number, status, score, submitted_at, marked_at) values ($1, $2, $3, 'marked', 0, now() - interval '1 day', now() - interval '1 day') returning id`,
      [tps[0].student_id, trackId, 101 + e],
    );
    for (const [i, t] of tps.entries()) {
      const { rows: q } = await pool.query(
        `insert into questions (track_id, topic_id, type, prompt, options, correct_option, explanation, difficulty) values ($1, $2, 'multiple_choice', $3, '["1","2","3","4"]', 0, 'Because.', 2) returning id`,
        [trackId, t.id, `Past question ${e}-${i}?`],
      );
      await pool.query(`insert into exam_questions (exam_id, question_id, position) values ($1, $2, $3)`, [ex[0].id, q[0].id, i + 1]);
      await pool.query(`insert into answers (exam_id, question_id, chosen_option) values ($1, $2, 1)`, [ex[0].id, q[0].id]);
      await pool.query(`insert into marks (exam_id, question_id, marks_awarded, verdict, marked_by) values ($1, $2, 0, 'missed', 'rule')`, [ex[0].id, q[0].id]);
      await pool.query(`insert into topic_results (student_id, topic_id, exam_id, question_id, correct, answered_at) values ($1, $2, $3, $4, false, now() - interval '1 day')`, [tps[0].student_id, t.id, ex[0].id, q[0].id]);
    }
  }
}

/** Puts a track at the start of its plan, or on another type, on the learner's today. */
export async function setTrack(trackId: string, set: { planSeen?: boolean; type?: "fast" | "learner" | "fast_learner"; testToday?: boolean; state?: "taught"; status?: "goal_reached"; progress?: number; cover?: unknown }) {
  if (set.planSeen !== undefined) await pool.query(`update tracks set plan_seen_at = $2 where id = $1`, [trackId, set.planSeen ? new Date() : null]);
  if (set.type) await pool.query(`update tracks set track_type = $2 where id = $1`, [trackId, set.type]);
  if (set.state) await pool.query(`update tracks set learn_state = $2 where id = $1`, [trackId, set.state]);
  if (set.progress !== undefined) await pool.query(`update tracks set goal_progress = $2 where id = $1`, [trackId, set.progress]);
  if (set.status) await pool.query(`update tracks set status = $2, goal_reached_at = now() where id = $1`, [trackId, set.status]);
  if (set.cover) await pool.query(`update tracks set cover = $2, cover_drawn_at = now() where id = $1`, [trackId, JSON.stringify(set.cover)]);
  if (set.testToday) await pool.query(`update tracks k set test_date = (now() at time zone s.time_zone)::date from students s where s.id = k.student_id and k.id = $1`, [trackId]);
}
