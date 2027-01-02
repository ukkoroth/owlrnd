import "server-only";
import { languageOf } from "@/domain/subjectStyle";
import type { Scene } from "@/domain/visualScene";
import { examGate, pieceGatesFor } from "./missingPieces";
import { trackExtras, type TrackExtras } from "./trackExtras";
import { learnGate, learnInfoFor, type LearnInfo } from "./learnFirst";
import { and, asc, desc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import type { Cover } from "@/domain/trackCover";
import { submitBlock, type RushGuard, type SubmitBlock } from "@/domain/rushGuard";
import { suggestExams } from "@/domain/suggestions";
import type { AnswerEdit, ServerCopy } from "@/domain/answerSaves";
import type { ExamHold } from "@/domain/examHold";
import { todayIn } from "@/domain/tracks";
import type { Actor } from "@/domain/permissions";
import { db } from "./db";
import { authorizeLearner } from "./learners";
import { enqueue } from "./jobs/queue";
import { topicStrengths, type TopicWithStrength } from "./progress";
import { testPrepStates, type TestPrepReady, type TestPrepState } from "./testPrep";
import { photosOf, recentScores } from "./results";
import { answerFiles, answers, examQuestions, exams, questions, students, topics, tracks } from "./db/schema";
import { discardFiles } from "./jobs/files";
import { fileStore } from "./files";
import { normalizeUpload } from "./files/normalize";

export type StudentTrack = {
  id: string;
  name: string;
  status: "active" | "paused" | "goal_reached" | "archived";
  testDate: string | null;
  testLabel: string | null;
  goalThreshold: number;
  goalRunLength: number;
  goalProgress: number;
  /** The track's own goal coverage (tracks.goal_coverage): "all_mastered" on tracks created from 2026-12-11. */
  goalCoverage: "all_strong" | "all_tested" | "off" | "all_mastered" | null;
  topicNames: string[];
  topics: TopicWithStrength[];
  /** Latest marked scores, oldest first. */
  scores: number[];
  examsTaken: number;
  lastPracticedAt: Date | null;
  /** The latest exam started or handed in on the track, test prep rounds included: Today's cards are in this order. */
  lastActiveAt: Date | null;
  weakTopics: number;
  /** Learn first (owner, 2026-12-30), while it is on. While its lessons wait to be read, `exam` is null. */
  learn: LearnInfo | null;
  /** Track type, expected score and what the card offers (owner, 2027-01-02). */
  extras: TrackExtras;
  /** When the goal was reached. */
  goalReachedAt: Date | null;
  /** When the track's first exam was started, for the card's day count. */
  firstExamAt: Date | null;
  /** A sample track: its questions are written in advance, so it takes no topics or material. */
  sample: boolean;
  /** The next exam (or its lessons) couldn't be written. */
  failed: boolean;
  /** The track's colour (domain/trackColors.ts). */
  colorIndex: number;
  /** The track's drawing (domain/trackCover.ts); null: a symbol. */
  cover: Cover | null;
  /** The next exam is being written in the background (a running track with no exam waiting, not failed). */
  preparing: boolean;
  /** While preparing: why the writing is postponed (e.g. the AI allowance is used up), or null. */
  hold: ExamHold | null;
  /** The next exam to take (ready) or to continue (in progress). overallNumber is set once it has started. */
  exam: {
    id: string;
    number: number;
    status: "ready" | "in_progress";
    questionCount: number;
    overallNumber: number | null;
    endGame: boolean;
    /** A checkpoint (owner, 2026-12-12): `written` of the questions are written answers. */
    checkpoint: boolean;
    written: number;
  } | null;
  /** The missing piece the ready exam waits for (owner, 2026-12-02): its button and card note replace Start exam. */
  piece: { pieceId: string; note: string } | null;
  /** A mock test reached the goal (owner, 2026-12-10): the card shows "Ready for your test" with the mark. */
  testPrepReady: TestPrepReady | null;
  /** A test prep round to take or continue (owner, 2026-12-10): shown with the other exams on Today. */
  testPrepPaper: { id: string; round: number; kind: "practice" | "mock"; status: "ready" | "in_progress"; questionCount: number } | null;
  /** A test prep round being written (not failed): a "being prepared" card on Today. */
  testPrepWriting: { round: number; kind: "practice" | "mock"; hold: ExamHold | null } | null;
  /**
   * The next test prep round to ask for (owner, 2026-12-11): the last one is marked and nothing is written yet, so
   * Today shows a card whose button writes it. `failed`: the round couldn't be written; the button tries again.
   */
  testPrepNext: { prepId: string; round: number; kind: "practice" | "mock"; notCleared: number; failed: boolean } | null;
  /** Where the latest test prep stands, for the Completed row's line and button. */
  testPrepState: TestPrepState | null;
};

const lastActive = (list: { startedAt: Date | null; submittedAt: Date | null }[]): Date | null =>
  list.reduce<Date | null>((at, e) => [e.startedAt, e.submittedAt].reduce<Date | null>((a, d) => (d && (!a || d > a) ? d : a), at), null);

/** A learner's tracks as cards, for whoever may see their progress; null otherwise. Archived tracks are left out. */
export async function trackCards(actor: Actor, studentId: string): Promise<StudentTrack[] | null> {
  return (await authorizeLearner(actor, "viewProgress", studentId)) ? getStudentTracks(studentId) : null;
}

export type ArchivedTrack = { id: string; name: string; examsTaken: number; sample: boolean; archivedAt: Date | null };
/** The archived tracks, listed by name below the cards for whoever controls them. */
export async function archivedTracks(actor: Actor, studentId: string): Promise<ArchivedTrack[]> {
  if (!(await authorizeLearner(actor, "manageTracks", studentId))) return [];
  // Names written out: on a one-table select Drizzle writes ${tracks.id} as a bare "id", which inside the count is the exam's own.
  const taken = sql<number>`(select count(*)::int from exams e where e.track_id = "tracks"."id" and e.status = 'marked' and e.test_prep_id is null)`;
  const rows = await db.select({ id: tracks.id, name: tracks.name, sampleKey: tracks.sampleKey, archivedAt: tracks.archivedAt, examsTaken: taken }).from(tracks).where(and(eq(tracks.studentId, studentId), eq(tracks.status, "archived"))).orderBy(desc(tracks.activatedAt));
  return rows.map((t) => ({ id: t.id, name: t.name ?? "", sample: !!t.sampleKey, examsTaken: t.examsTaken, archivedAt: t.archivedAt }));
}

/**
 * Everything the student's dashboard (3c–3g) and Your tracks (4.1a) need. Archived tracks are hidden (rules §2), unless
 * one track is asked for (its own page).
 */
export async function getStudentTracks(studentId: string, trackId?: string): Promise<StudentTrack[]> {
  const rows = await db
    .select()
    .from(tracks)
    .where(and(eq(tracks.studentId, studentId), ne(tracks.status, "draft"), trackId ? eq(tracks.id, trackId) : ne(tracks.status, "archived")))
    .orderBy(asc(tracks.activatedAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const tps = await db.select().from(topics).where(inArray(topics.trackId, ids)).orderBy(asc(topics.position));
  const strengths = await topicStrengths(studentId, ids);
  const scores = await recentScores(ids);
  const gates = await pieceGatesFor(studentId, ids);
  const prepStates = await testPrepStates(ids);
  const learning = await learnInfoFor(ids);
  const extras = await trackExtras(studentId, rows, learning, strengths);
  const exs = await db
    .select({
      id: exams.id,
      trackId: exams.trackId,
      number: exams.number,
      overallNumber: exams.overallNumber,
      status: exams.status,
      endGame: exams.endGame,
      checkpoint: exams.checkpoint,
      testPrepId: exams.testPrepId,
      testPrepRound: exams.testPrepRound,
      testPrepKind: exams.testPrepKind,
      submittedAt: exams.submittedAt,
      startedAt: exams.startedAt,
      questionCount: sql<number>`(select count(*)::int from ${examQuestions} where ${examQuestions.examId} = ${exams.id})`,
      // The outer exam's id written out in full: a bare column name would be read as the question's id here.
      written: sql<number>`(select count(*)::int from ${examQuestions} eq join ${questions} q on q.id = eq.question_id where eq.exam_id = "exams"."id" and q.type = 'long')`,
    })
    .from(exams)
    .where(inArray(exams.trackId, ids))
    .orderBy(asc(exams.number));

  return rows.map((t) => {
    // Test prep papers (owner, 2026-12-10) are not the track's exams: they have their own page.
    const mine = exs.filter((e) => e.trackId === t.id && !e.testPrepId);
    const learn = learning.get(t.id) ?? null;
    const lessonsFirst = learn?.step === "lessons" || learn?.step === "basics_done";
    const open = lessonsFirst ? undefined : (mine.find((e) => e.status === "in_progress") ?? mine.find((e) => e.status === "ready"));
    const done = mine.filter((e) => e.submittedAt);
    const ts = strengths.get(t.id) ?? [];
    // An open test prep round (only on a finished track; a new test prep starts only once none is open).
    const preps = t.status === "goal_reached" ? exs.filter((e) => e.trackId === t.id && e.testPrepId) : [];
    const prepOpen = preps.find((e) => e.status === "in_progress") ?? preps.find((e) => e.status === "ready");
    const prep = prepStates.get(t.id) ?? null;
    return {
      id: t.id,
      name: t.name ?? "",
      status: t.status as StudentTrack["status"],
      testDate: t.testDate,
      testLabel: t.testLabel,
      goalThreshold: t.goalThreshold ?? 8,
      goalRunLength: t.goalRunLength ?? 3,
      goalProgress: t.goalProgress,
      goalCoverage: t.goalCoverage,
      topicNames: tps.filter((x) => x.trackId === t.id).map((x) => x.name),
      topics: ts,
      scores: scores.get(t.id) ?? [],
      examsTaken: done.length,
      lastPracticedAt: done.length ? done[done.length - 1]!.submittedAt : null,
      lastActiveAt: lastActive(exs.filter((e) => e.trackId === t.id)),
      weakTopics: ts.filter((x) => x.strength === "needs_work").length,
      colorIndex: t.colorIndex,
      cover: t.cover,
      learn,
      extras: extras.get(t.id)!,
      goalReachedAt: t.goalReachedAt,
      firstExamAt: exs.reduce<Date | null>((first, e) => (e.trackId === t.id && !e.testPrepId && e.startedAt && (!first || e.startedAt < first) ? e.startedAt : first), null),
      sample: !!t.sampleKey,
      failed: t.status === "active" && t.nextExam === "failed",
      preparing: t.status === "active" && !open && !lessonsFirst && t.nextExam !== "failed",
      hold: t.nextExamHold,
      exam: open
        ? {
            id: open.id,
            number: open.number,
            status: open.status as "ready" | "in_progress",
            questionCount: open.questionCount,
            overallNumber: open.overallNumber,
            endGame: open.endGame,
            checkpoint: open.checkpoint,
            written: open.written,
          }
        : null,
      piece: open?.status === "ready" ? (gates.get(t.id) ?? null) : null,
      testPrepReady: prep?.ready ?? null,
      testPrepPaper: prepOpen
        ? { id: prepOpen.id, round: prepOpen.testPrepRound ?? 1, kind: prepOpen.testPrepKind ?? "practice", status: prepOpen.status as "ready" | "in_progress", questionCount: prepOpen.questionCount }
        : null,
      testPrepWriting: prep?.step === "writing" ? { round: prep.round, kind: prep.kind, hold: prep.hold } : null,
      testPrepNext:
        prep?.step === "practice" || prep?.step === "mock"
          ? { prepId: prep.prepId, round: prep.round + 1, kind: prep.step, notCleared: prep.weak - prep.cleared, failed: false }
          : prep?.step === "write_failed"
            ? { prepId: prep.prepId, round: prep.round, kind: prep.kind, notCleared: prep.weak - prep.cleared, failed: true }
            : null,
      testPrepState: prep,
    };
  });
}

export type RecentExam = {
  id: string;
  number: number;
  /** A test prep paper's round (owner, 2026-12-10), or null for one of the track's exams. */
  testPrepRound: number | null;
  /** Practice round or mock test (null for older test prep papers and the track's exams). */
  testPrepKind: "practice" | "mock" | null;
  overallNumber: number | null;
  trackId: string;
  trackName: string;
  colorIndex: number;
  /** The track's drawing (domain/trackCover.ts); null: a symbol. */
  cover: Cover | null;
  status: string;
  startedAt: Date | null;
  submittedAt: Date;
  score: number | null;
};

export async function recentExams(studentId: string, limit = 30, trackId?: string): Promise<RecentExam[]> {
  // Columns selected directly (not through sql``) so drizzle maps timestamps to Date objects.
  const rows = await db
    .select({
      id: exams.id,
      number: exams.number,
      testPrepRound: exams.testPrepRound,
      testPrepKind: exams.testPrepKind,
      overallNumber: exams.overallNumber,
      trackId: exams.trackId,
      trackName: tracks.name,
      colorIndex: tracks.colorIndex,
      cover: tracks.cover,
      status: exams.status,
      startedAt: exams.startedAt,
      submittedAt: exams.submittedAt,
      score: exams.score,
    })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.studentId, studentId), isNotNull(exams.submittedAt), trackId ? eq(exams.trackId, trackId) : undefined))
    .orderBy(desc(exams.submittedAt))
    .limit(limit);
  return rows.map((r) => ({ ...r, trackId: r.trackId, trackName: r.trackName ?? "", submittedAt: r.submittedAt! }));
}

export async function getStudentDashboard(studentId: string) {
  const [student] = await db.select().from(students).where(eq(students.id, studentId));
  const list = await getStudentTracks(studentId);
  const recent = await recentExams(studentId);
  const today = todayIn(student!.timeZone);
  // A Learner Track done for today has its own card, and takes no suggestion's place (owner, 2027-01-02).
  const suggestions = suggestExams(list.filter((t) => !t.extras.doneToday), today);
  const [{ completed } = { completed: 0 }] = await db
    .select({ completed: sql<number>`count(*)::int` })
    .from(exams)
    .where(and(eq(exams.studentId, studentId), isNotNull(exams.submittedAt)));
  return {
    tracks: list,
    suggestions,
    /** Exams finished on owlrnd, all tracks (top right of the dashboard, owner 2026-11-16). */
    completed,
    recent,
    firstDay: recent.length === 0,
  };
}

// ── The paper (4.1b) ───────────────────────────────────────────────────────

export type PaperQuestion = {
  id: string;
  type: "multiple_choice" | "short" | "long";
  prompt: string;
  options: string[];
  marks: number;
  /** Test prep, a stuck topic (owner, 2026-12-10): a short "How it works" note shown above the question. */
  howItWorks: string | null;
  /** A picture question's figure (owner, 2026-12-11), drawn in the question. */
  figure: Scene | null;
  /** A written answer's photos of working (checkpoints, owner 2026-12-12), oldest first. */
  photos: string[];
};

export type Paper = {
  id: string;
  number: number;
  status: "ready" | "in_progress" | "submitted" | "marking" | "marked";
  trackName: string;
  colorIndex: number;
  cover: Cover | null;
  questions: PaperQuestion[];
  answers: Record<string, { chosenOption: number | null; text: string | null }>;
  /** When each answer was last saved (ms), so the paper can keep a newer copy from the browser (0.2). */
  answerCopies: Record<string, ServerCopy>;
  /** When the paper was started (ms), for the rushed-paper check before submitting (rules §5a). */
  startedAt: number | null;
  /** A checkpoint (owner, 2026-12-12): the paper ends with written answers. */
  checkpoint: boolean;
  /** A second-language track (owner, 2026-12-26): its language, for the page's `lang` and the answer boxes. Else null. */
  language: { name: string; code: string } | null;
};

/**
 * The exam as the student sees it. Deliberately selects no correct option, expected answer or explanation:
 * answers are never revealed before the exam is submitted (AI §6).
 */
export async function getPaper(studentId: string, examId: string): Promise<Paper | null> {
  if (!/^[0-9a-f-]{36}$/i.test(examId)) return null;
  const [exam] = await db
    .select({ id: exams.id, number: exams.number, status: exams.status, trackName: tracks.name, colorIndex: tracks.colorIndex, cover: tracks.cover, startedAt: exams.startedAt, checkpoint: exams.checkpoint })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!exam) return null;
  const qs = await db
    .select({ id: questions.id, type: questions.type, prompt: questions.prompt, options: questions.options, marks: questions.marks, howItWorks: examQuestions.howItWorks, figure: questions.figure })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(eq(examQuestions.examId, examId))
    .orderBy(asc(examQuestions.position));
  const ans = await db.select().from(answers).where(eq(answers.examId, examId));
  const photos = await photosOf(examId);
  return {
    ...exam,
    startedAt: exam.startedAt?.getTime() ?? null,
    trackName: exam.trackName ?? "",
    language: languageOf(exam.trackName),
    questions: qs.map((q) => ({ ...q, photos: photos.get(q.id) ?? [] })),
    answers: Object.fromEntries(ans.map((a) => [a.questionId, { chosenOption: a.chosenOption, text: a.text }])),
    answerCopies: Object.fromEntries(ans.map((a) => [a.questionId, { savedAt: a.savedAt.getTime(), editedAt: a.editedAt, editedIn: a.editedIn }])),
  };
}

/** Opening a ready exam starts it. Paused or finished tracks can't be started (rules §2, §3). */
export async function startExam(studentId: string, examId: string) {
  const [row] = await db
    .select({ status: exams.status, trackStatus: tracks.status, testPrepId: exams.testPrepId })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!row) return false;
  if (row.status === "ready") {
    // A test prep paper (owner, 2026-12-10) is taken on a track that reached its goal; every other exam on a running one.
    if (row.trackStatus !== (row.testPrepId ? "goal_reached" : "active")) return false;
    // The missing piece (owner, 2026-12-02): the exam waits until the lesson's four checks are right.
    if (await examGate(studentId, examId)) return false;
    // Learn first (owner, 2026-12-30): the exam waits for the part's lessons.
    if (await learnGate(studentId, examId)) return false;
    // Starting fixes the exam's overall number: the learner's nth exam on owlrnd (owner, 2026-11-16). One start at
    // a time per learner, so two exams can't get the same number.
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`overall:${studentId}`}))`);
      const [{ n } = { n: 0 }] = await tx
        .select({ n: sql<number>`coalesce(max(${exams.overallNumber}), 0)::int` })
        .from(exams)
        .where(eq(exams.studentId, studentId));
      await tx
        .update(exams)
        .set({ status: "in_progress", startedAt: new Date(), overallNumber: n + 1 })
        .where(and(eq(exams.id, examId), eq(exams.status, "ready")));
    });
  }
  return true;
}

export const MAX_ANSWER_LENGTH = 300;

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * A photo of working for a written answer (checkpoints, owner 2026-12-12): only while the learner's own exam is in
 * progress, only on its written questions, at most rules.checkpoint.maxPhotos each. Returns the photo's id, or why not.
 */
export async function addAnswerPhoto(
  studentId: string,
  examId: string,
  questionId: string,
  upload: { name: string; type: string; data: Buffer },
): Promise<{ id: string } | { error: "not_found" | "too_many" | "not_a_photo" | "too_big" }> {
  const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  if (!isUuid(examId) || !isUuid(questionId)) return { error: "not_found" };
  const [ok] = await db
    .select({ type: questions.type })
    .from(examQuestions)
    .innerJoin(exams, eq(exams.id, examQuestions.examId))
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(and(eq(examQuestions.examId, examId), eq(examQuestions.questionId, questionId), eq(exams.studentId, studentId), eq(exams.status, "in_progress")));
  if (!ok || ok.type !== "long") return { error: "not_found" };
  if (upload.data.length > rules.checkpoint.maxPhotoBytes * 2) return { error: "too_big" };
  const file = await normalizeUpload(upload);
  if (!PHOTO_TYPES.includes(file.type)) return { error: "not_a_photo" };
  if (file.data.length > rules.checkpoint.maxPhotoBytes) return { error: "too_big" };
  const { key } = await fileStore().put(file.data, { contentType: file.type, prefix: "answers" });
  // Counted again under a lock, so two uploads at once can't make a fourth photo.
  const id = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`photos:${examId}:${questionId}`}))`);
    const [{ n } = { n: 0 }] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(answerFiles)
      .where(and(eq(answerFiles.examId, examId), eq(answerFiles.questionId, questionId)));
    if (n >= rules.checkpoint.maxPhotos) return null;
    const [row] = await tx.insert(answerFiles).values({ examId, questionId, fileKey: key, mediaType: file.type }).returning({ id: answerFiles.id });
    return row!.id;
  });
  if (!id) {
    await discardFiles([key]);
    return { error: "too_many" };
  }
  return { id };
}

/** Takes a photo off a written answer, while the exam is in progress. */
export async function removeAnswerPhoto(studentId: string, examId: string, photoId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(examId) || !/^[0-9a-f-]{36}$/i.test(photoId)) return false;
  const [row] = await db
    .select({ key: answerFiles.fileKey })
    .from(answerFiles)
    .innerJoin(exams, eq(exams.id, answerFiles.examId))
    .where(and(eq(answerFiles.id, photoId), eq(answerFiles.examId, examId), eq(exams.studentId, studentId), eq(exams.status, "in_progress")));
  if (!row) return false;
  await db.delete(answerFiles).where(eq(answerFiles.id, photoId));
  await discardFiles([row.key]);
  return true;
}

/** A written answer's photo, for its learner (any time) or whoever may see their marked papers. */
export async function answerPhoto(studentId: string, examId: string, photoId: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(examId) || !/^[0-9a-f-]{36}$/i.test(photoId)) return null;
  const [row] = await db
    .select({ key: answerFiles.fileKey, type: answerFiles.mediaType })
    .from(answerFiles)
    .innerJoin(exams, eq(exams.id, answerFiles.examId))
    .where(and(eq(answerFiles.id, photoId), eq(answerFiles.examId, examId), eq(exams.studentId, studentId)));
  if (!row) return null;
  return { data: await fileStore().get(row.key), contentType: row.type };
}

/**
 * Saved as the student works (rules §5). Only while the exam is in progress, only for its own questions. With `edit`,
 * a save that arrives after a newer one from the same tab changes nothing (and still counts as saved).
 */
export async function saveAnswer(studentId: string, examId: string, questionId: string, value: { chosenOption: number | null; text: string | null }, edit: AnswerEdit | null = null) {
  const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  if (!isUuid(examId) || !isUuid(questionId)) return false;
  const [ok] = await db
    .select({ type: questions.type, options: questions.options })
    .from(examQuestions)
    .innerJoin(exams, eq(exams.id, examQuestions.examId))
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(and(eq(examQuestions.examId, examId), eq(examQuestions.questionId, questionId), eq(exams.studentId, studentId), eq(exams.status, "in_progress")));
  if (!ok) return false;
  const chosen = ok.type === "multiple_choice" && value.chosenOption !== null && value.chosenOption >= 0 && value.chosenOption < ok.options.length ? value.chosenOption : null;
  const text = ok.type === "multiple_choice" ? null : (value.text ?? "").slice(0, ok.type === "long" ? rules.checkpoint.maxTextLength : MAX_ANSWER_LENGTH);
  const now = new Date();
  const edited = { editedAt: edit?.at ?? null, editedIn: edit?.tab ?? null };
  const newest = edit ? sql`${answers.editedIn} is distinct from ${edit.tab} or ${answers.editedAt} is null or ${answers.editedAt} <= ${edit.at}` : undefined;
  try {
    await db
      .insert(answers)
      .values({ examId, questionId, chosenOption: chosen, text, savedAt: now, ...edited })
      .onConflictDoUpdate({ target: [answers.examId, answers.questionId], set: { chosenOption: chosen, text, savedAt: now, ...edited }, setWhere: newest });
  } catch (err) {
    // The exam was deleted meanwhile (e.g. the parent removed the student): nothing to save into.
    const code = (err as { code?: string; cause?: { code?: string } }).cause?.code ?? (err as { code?: string }).code;
    if (code === "23503") return false;
    throw err;
  }
  return true;
}

/** The rushed-paper settings (rules §5a); OWLRND_RUSH_GUARD=off turns the check off for the browser tests. */
export function rushGuard(): RushGuard | null {
  return process.env.OWLRND_RUSH_GUARD === "off" ? null : rules.rushGuard;
}

/**
 * Rushed papers (rules §5a): why this in-progress paper can't be handed in yet, or null. The submit action checks it
 * first, so the learner's paper can't be handed in empty, as keyboard mash or in a few seconds.
 */
export async function rushCheck(studentId: string, examId: string, now = new Date()): Promise<SubmitBlock | null> {
  const [exam] = await db
    .select({ status: exams.status, startedAt: exams.startedAt })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!exam || exam.status !== "in_progress") return null; // not found or already submitted: submitExam handles it
  const qs = await db
    .select({ id: questions.id, type: questions.type })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .where(eq(examQuestions.examId, examId))
    .orderBy(asc(examQuestions.position));
  const ans = await db.select().from(answers).where(eq(answers.examId, examId));
  const photos = await photosOf(examId);
  const given = Object.fromEntries(qs.map((q) => {
    const a = ans.find((x) => x.questionId === q.id);
    return [q.id, { chosenOption: a?.chosenOption ?? null, text: a?.text ?? null, photos: photos.get(q.id)?.length ?? 0 }];
  }));
  return submitBlock(qs, given, exam.startedAt, now, rushGuard());
}

/** Submit (idempotent). Blank answers count as wrong when marked (rules §5). Callers check rushCheck first (§5a). */
export async function submitExam(studentId: string, examId: string) {
  const [exam] = await db
    .select({ status: exams.status })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!exam) return false;
  if (exam.status === "in_progress") {
    const moved = await db
      .update(exams)
      .set({ status: "marking", submittedAt: new Date() })
      .where(and(eq(exams.id, examId), eq(exams.status, "in_progress")))
      .returning({ id: exams.id });
    if (moved.length) await enqueue("mark_exam", { examId }); // rules §6: marking runs in the background
  }
  return exam.status !== "ready";
}
