import "server-only";
import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { activityGrid, dailyCounts } from "@/domain/activity";
import type { AnswerValue, Card, CardSession, ChapterPage, ChapterSummary, Home, MarkedQuestion, Paper, PaperQuestion, Result, SubjectPage, SubmitResult } from "@/domain/appApi";
import type { CatalogueChapter } from "@/domain/catalogue";
import { chapterState, markByRule, nextExamPreview, pickPaper, type ChapterState, type ItemMark, type MarkedExam, type PaperItem } from "@/domain/chapterExams";
import { dueAfter, nextBox } from "@/domain/flashcards";
import { addDays, streakDays } from "@/domain/points";
import { blockMessage, submitBlock } from "@/domain/rushGuard";
import { scoreOutOf10 } from "@/domain/scoring";
import { examTopicSummary } from "@/domain/topicStrength";
import { todayIn } from "@/domain/tracks";
import { ai } from "./ai";
import { withAiContext } from "./ai/usage";
import { chapterById, chaptersOf, SUBJECTS } from "./catalogue";
import { db } from "./db";
import { appProfiles, chapterCards, chapterExams, jobs, type students } from "./db/schema";
import { rushGuard } from "./exams";
import { enqueue } from "./jobs/queue";
import { loadLearner } from "./learners";

/**
 * Chapters in the mobile app (owner, 2026-12-22): exams picked from the preloaded bank, marked, with progress worked
 * out from the marked papers. Callers have already checked who the learner is and that they may practise.
 */
type Student = typeof students.$inferSelect;
type ExamRow = typeof chapterExams.$inferSelect;

const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
const examsOf = (studentId: string, chapterIds: string[]) =>
  db.select().from(chapterExams).where(and(eq(chapterExams.studentId, studentId), inArray(chapterExams.chapterId, chapterIds))).orderBy(asc(chapterExams.number));
const markedOf = (rows: ExamRow[], chapterId: string): (MarkedExam & { row: ExamRow })[] =>
  rows.filter((r) => r.chapterId === chapterId && r.status === "marked").map((row) => ({ number: row.number, score: row.score ?? 0, paper: row.paper, marks: row.marks, row }));

async function examFor(studentId: string, examId: string): Promise<ExamRow | null> {
  if (!isUuid(examId)) return null;
  const [row] = await db.select().from(chapterExams).where(and(eq(chapterExams.id, examId), eq(chapterExams.studentId, studentId)));
  return row ?? null;
}

// ── Home, subjects and chapters ─────────────────────────────────────────────

function summary(chapter: CatalogueChapter, rows: ExamRow[]): ChapterSummary & { state: ChapterState } {
  const history = markedOf(rows, chapter.id);
  const state = chapterState(chapter, history);
  const last = history.at(-1);
  const started = rows.some((r) => r.chapterId === chapter.id);
  return {
    id: chapter.id,
    number: chapter.number,
    title: chapter.title,
    status: state.reached ? "done" : started ? "in_progress" : "not_started",
    progress: state.completion,
    exams: history.length,
    last: last ? { number: last.number, score: last.score, at: last.row.submittedAt!.toISOString() } : null,
    state,
  };
}
const publicSummary = ({ id, number, title, status, progress, exams, last }: ReturnType<typeof summary>): ChapterSummary => ({ id, number, title, status, progress, exams, last });

export async function homeFor(student: Student, profile: { board: string; classLevel: number } | null, now = new Date()): Promise<Omit<Home, "me">> {
  const chapters = profile ? chaptersOf(profile.board, profile.classLevel) : [];
  const rows = chapters.length ? await examsOf(student.id, chapters.map((c) => c.id)) : [];
  const submitted = await db.select({ at: chapterExams.submittedAt }).from(chapterExams).where(and(eq(chapterExams.studentId, student.id), sql`${chapterExams.submittedAt} is not null`));
  const today = todayIn(student.timeZone, now);
  const counts = dailyCounts(submitted.map((s) => s.at!), student.timeZone);
  const days = new Set(counts.keys());
  return {
    // Until today's first exam, yesterday's run still stands.
    streak: streakDays(days, today) || streakDays(days, addDays(today, -1)),
    subjects: SUBJECTS.map((s) => {
      const own = chapters.filter((c) => c.subject === s.key).map((c) => summary(c, rows));
      return { ...s, chapters: own.length, done: own.filter((c) => c.status === "done").length, started: own.filter((c) => c.status === "in_progress").length };
    }).filter((s) => s.chapters),
    activity: activityGrid(counts, today),
  };
}

export async function subjectPage(studentId: string, profile: { board: string; classLevel: number }, subject: string): Promise<SubjectPage | null> {
  const s = SUBJECTS.find((x) => x.key === subject);
  const chapters = s ? chaptersOf(profile.board, profile.classLevel, s.key) : [];
  if (!s || !chapters.length) return null;
  const rows = await examsOf(studentId, chapters.map((c) => c.id));
  return { ...s, classLevel: profile.classLevel, chapters: chapters.map((c) => publicSummary(summary(c, rows))) };
}

export async function chapterPage(studentId: string, chapterId: string, now = new Date()): Promise<ChapterPage | null> {
  const chapter = chapterById(chapterId);
  if (!chapter) return null;
  const rows = await examsOf(studentId, [chapterId]);
  const history = markedOf(rows, chapterId);
  const s = summary(chapter, rows);
  const open = rows.find((r) => r.status !== "marked");
  const number = history.length + 1;
  return {
    ...publicSummary(s),
    subject: SUBJECTS.find((x) => x.key === chapter.subject)!,
    goal: { threshold: rules.goal.defaultThreshold, runLength: rules.goal.defaultRunLength, run: Math.min(s.state.run, rules.goal.defaultRunLength), mastered: s.state.mastered, topics: chapter.topics.length },
    topics: s.state.topics.map((t) => ({ key: t.key, name: t.name, status: t.mastered ? "mastered" : t.strength === "strong" ? "strong" : t.strength === "needs_work" ? "needs_work" : t.answered ? "on_track" : "not_tried", progress: t.progress })),
    papers: history.map((h) => ({ id: h.row.id, number: h.number, score: h.score, at: h.row.submittedAt!.toISOString(), questions: h.paper.length })),
    next: open
      ? { number: open.number, questions: open.paper.length, state: open.status === "marking" ? "marking" : "in_progress", examId: open.id }
      : s.state.reached
        ? null
        : { number, questions: nextExamPreview(chapter, history, number).questions, state: "new", examId: null },
    cardsDue: (await dueCards(studentId, chapter, history, now)).length,
  };
}

/** "Start CBSE again": clears the board's exams and flashcards for every class. */
export async function resetBoard(studentId: string, board: "cbse") {
  await db.transaction(async (tx) => {
    await tx.delete(chapterExams).where(and(eq(chapterExams.studentId, studentId), like(chapterExams.chapterId, `${board}-%`)));
    await tx.delete(chapterCards).where(and(eq(chapterCards.studentId, studentId), like(chapterCards.chapterId, `${board}-%`)));
  });
}

export async function profileOf(studentId: string) {
  const [p] = await db.select().from(appProfiles).where(eq(appProfiles.studentId, studentId));
  return p ?? null;
}
export async function saveProfile(studentId: string, board: "cbse", classLevel: number) {
  const set = { board, classLevel, updatedAt: new Date() };
  await db.insert(appProfiles).values({ studentId, ...set }).onConflictDoUpdate({ target: appProfiles.studentId, set });
}

// ── Taking an exam ──────────────────────────────────────────────────────────

/** The paper as the app gets it: no answers, and no hint of which question tests what. */
const toQuestion = (q: PaperItem): PaperQuestion => ({ id: q.id, type: q.type, assertionReason: q.angle === "assertion_reason", prompt: q.prompt, options: q.options });
const toPaper = (e: ExamRow): Paper => ({
  id: e.id,
  chapterId: e.chapterId,
  chapterTitle: chapterById(e.chapterId)?.title ?? "",
  number: e.number,
  status: e.status,
  startedAt: e.startedAt.toISOString(),
  questions: e.paper.map(toQuestion),
  answers: e.answers,
});

/** Opens the exam in progress, or picks the next one. Null for an unknown chapter, or once its goal is reached (rules §3). */
export async function startExam(studentId: string, chapterId: string): Promise<Paper | null> {
  const chapter = chapterById(chapterId);
  if (!chapter) return null;
  const rows = await examsOf(studentId, [chapterId]);
  const open = rows.find((r) => r.status !== "marked");
  if (open) return toPaper(open);
  const history = markedOf(rows, chapterId);
  if (chapterState(chapter, history).reached) return null;
  const number = history.length + 1;
  await db.insert(chapterExams).values({ studentId, chapterId, number, paper: pickPaper(chapter, history, number, `${studentId}:${chapterId}`) }).onConflictDoNothing();
  // Two taps at once: whichever was saved is the exam.
  const saved = (await examsOf(studentId, [chapterId])).find((r) => r.number === number);
  return saved ? toPaper(saved) : null;
}

export async function getPaper(studentId: string, examId: string): Promise<Paper | null> {
  const exam = await examFor(studentId, examId);
  return exam ? toPaper(exam) : null;
}

/** Only the paper's own questions, and only values of the right kind. */
function cleanAnswers(paper: PaperItem[], input: unknown): Record<string, AnswerValue> {
  const given = (input && typeof input === "object" ? input : {}) as Record<string, Partial<AnswerValue> | undefined>;
  const out: Record<string, AnswerValue> = {};
  for (const q of paper) {
    const a = given[q.id];
    if (!a) continue;
    if (q.type === "multiple_choice") {
      const o = a.chosenOption;
      out[q.id] = { chosenOption: typeof o === "number" && Number.isInteger(o) && o >= 0 && o < q.options.length ? o : null, text: null };
    } else out[q.id] = { chosenOption: null, text: typeof a.text === "string" ? a.text.slice(0, 500) : null };
  }
  return out;
}

/** Saves the answers given (merged into those saved before). False once the exam is handed in. */
export async function saveAnswers(studentId: string, examId: string, input: unknown): Promise<boolean> {
  const exam = await examFor(studentId, examId);
  if (!exam) return false;
  const answers = cleanAnswers(exam.paper, input);
  const saved = await db
    .update(chapterExams)
    .set({ answers: sql`${chapterExams.answers} || ${JSON.stringify(answers)}::jsonb` })
    .where(and(eq(chapterExams.id, exam.id), eq(chapterExams.status, "in_progress")))
    .returning({ id: chapterExams.id });
  return saved.length > 0;
}

/**
 * Hands the exam in (rules §5a, §6). Choices and exact short answers are marked at once; when some answers need
 * reading, the rest is left to the "mark_chapter_exam" job.
 */
export async function submitExam(studentId: string, examId: string, input: unknown, now = new Date()): Promise<SubmitResult | null> {
  const before = await examFor(studentId, examId);
  if (!before) return null;
  if (before.status !== "in_progress") return { ok: true, status: before.status };
  await saveAnswers(studentId, examId, input);
  return db.transaction(async (tx) => {
    const [exam] = await tx.select().from(chapterExams).where(eq(chapterExams.id, examId)).for("update");
    if (!exam) return null;
    if (exam.status !== "in_progress") return { ok: true, status: exam.status } as const;
    const block = submitBlock(exam.paper, exam.answers, exam.startedAt, now, rushGuard());
    if (block) return { ok: false, ...blockMessage(block) } as const;
    const marks: Record<string, ItemMark> = {};
    let toRead = false;
    for (const q of exam.paper) {
      const correct = markByRule(q, exam.answers[q.id]);
      if (correct === null) toRead = true;
      else marks[q.id] = { correct, note: null, by: "rule" };
    }
    if (toRead) {
      await tx.update(chapterExams).set({ status: "marking", marks, submittedAt: now }).where(eq(chapterExams.id, examId));
      await enqueue("mark_chapter_exam", { examId }, { tx });
      return { ok: true, status: "marking" } as const;
    }
    await tx.update(chapterExams).set({ ...finished(exam.paper, marks), submittedAt: now, markedAt: now }).where(eq(chapterExams.id, examId));
    return { ok: true, status: "marked" } as const;
  });
}

const finished = (paper: PaperItem[], marks: Record<string, ItemMark>) => ({ status: "marked" as const, marks, score: scoreOutOf10(paper.filter((q) => marks[q.id]?.correct).length, paper.length) });

/** Job "mark_chapter_exam": the AI reads the short answers the rules couldn't settle. Safe to run twice. */
export async function markChapterExamJob(payload: unknown) {
  const { examId } = payload as { examId: string };
  const [exam] = await db.select().from(chapterExams).where(eq(chapterExams.id, examId));
  if (!exam || exam.status !== "marking") return;
  const marks = { ...exam.marks };
  const unread = exam.paper.filter((q) => !marks[q.id]);
  if (unread.length) {
    const humanities = chapterById(exam.chapterId)?.subject === "social_science";
    const learner = await loadLearner(exam.studentId);
    const read = await withAiContext({ purpose: "mark_answers", holder: learner ? holderRef(learner.holder) : null, studentId: exam.studentId }, () =>
      ai().markAnswers(
        unread.map((q, i) => ({
          key: `A${i + 1}`,
          question: q.prompt,
          expected: q.accept.length ? `${q.answer} (also right: ${q.accept.join("; ")})` : (q.answer ?? ""),
          given: exam.answers[q.id]?.text ?? "",
          style: humanities ? ("humanities" as const) : ("science" as const),
          parts: [],
        })),
      ),
    );
    unread.forEach((q, i) => {
      const m = read.find((r) => r.key === `A${i + 1}`)!;
      marks[q.id] = { correct: m.correct, note: (m.correct ? m.textbookNote : m.reason) || null, by: "ai" };
    });
  }
  await db.update(chapterExams).set({ ...finished(exam.paper, marks), markedAt: new Date() }).where(and(eq(chapterExams.id, examId), eq(chapterExams.status, "marking")));
}

/** Marking that has no job left (it failed after its retries) is asked for again when the learner looks. */
async function ensureMarking(examId: string) {
  const [job] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.type, "mark_chapter_exam"), inArray(jobs.status, ["queued", "running"]), sql`${jobs.payload}->>'examId' = ${examId}`)).limit(1);
  if (!job) await enqueue("mark_chapter_exam", { examId });
}

// ── Result ──────────────────────────────────────────────────────────────────

/** The result and marked paper; while marking, only its status. Null until the exam is handed in. */
export async function resultOf(studentId: string, examId: string): Promise<Result | null> {
  const exam = await examFor(studentId, examId);
  const chapter = exam && chapterById(exam.chapterId);
  if (!exam || !chapter || exam.status === "in_progress") return null;
  const base = { id: exam.id, chapterId: chapter.id, chapterTitle: chapter.title, number: exam.number };
  if (exam.status === "marking") {
    await ensureMarking(exam.id);
    return { ...base, status: "marking", score: 0, headline: "", gained: null, byTopic: [], next: null, goalReached: false, questions: [] };
  }
  const all = markedOf(await examsOf(studentId, [chapter.id]), chapter.id);
  const upTo = all.filter((e) => e.number <= exam.number);
  const earlier = upTo.slice(0, -1);
  const [before, after] = [chapterState(chapter, earlier), chapterState(chapter, upTo)];
  const topicName = new Map(chapter.topics.map((t) => [t.key, t.name]));
  const score = exam.score ?? 0;
  const { strengths, needsWork } = examTopicSummary(exam.paper.map((q) => ({ topicId: q.topicKey, name: topicName.get(q.topicKey) ?? "", correct: !!exam.marks[q.id]?.correct })));
  return {
    ...base,
    status: "marked",
    score,
    headline: headline(score, earlier.map((e) => e.score)),
    gained: gained(before, after),
    byTopic: [...strengths, ...needsWork].map(({ name, right, total }) => ({ name, right, total })),
    next: after.reached ? null : { number: exam.number + 1, focus: nextExamPreview(chapter, upTo, exam.number + 1).focus },
    goalReached: after.reached,
    questions: exam.paper.map((q): MarkedQuestion => ({
      ...toQuestion(q),
      topic: topicName.get(q.topicKey) ?? "",
      correct: !!exam.marks[q.id]?.correct,
      given: exam.answers[q.id] ?? { chosenOption: null, text: null },
      correctOption: q.correctOption,
      answer: q.answer,
      explanation: q.explanation,
      note: exam.marks[q.id]?.note ?? null,
    })),
  };
}

export function headline(score: number, earlier: number[]): string {
  if (!earlier.length) return "Your first exam on this chapter";
  const best = Math.max(...earlier);
  const last = earlier.at(-1)!;
  if (score > best) return "Your best on this chapter yet";
  if (score > last) return `Up from ${last} last time`;
  if (score === last) return "The same as last time";
  return `Your best so far is ${best} out of 10`;
}

function gained(before: ChapterState, after: ChapterState): Result["gained"] {
  const newly = (is: (t: ChapterState["topics"][number]) => boolean) => after.topics.filter((t, i) => is(t) && !is(before.topics[i]!));
  const say = (names: string[], what: string, detail: string) => ({ title: names.length === 1 ? `${names[0]} is now ${what}` : `${names.length} topics are now ${what}`, detail });
  const mastered = newly((t) => t.mastered);
  if (mastered.length) return say(mastered.map((t) => t.name), "mastered", `${after.mastered} of ${after.topics.length} topics mastered`);
  const strong = newly((t) => t.strength === "strong");
  if (strong.length) return say(strong.map((t) => t.name), "strong", `${after.topics.filter((t) => t.strength === "strong").length} of ${after.topics.length} topics strong`);
  return null;
}

// ── Flashcards ──────────────────────────────────────────────────────────────

/**
 * The cards for a session now: missed short questions first (a few from each exam), then cards due again, then new
 * ones on the topics that need them most. They never change scores, strength or the goal.
 */
async function dueCards(studentId: string, chapter: CatalogueChapter, history: MarkedExam[], now: Date): Promise<Card[]> {
  const rows = await db.select().from(chapterCards).where(and(eq(chapterCards.studentId, studentId), eq(chapterCards.chapterId, chapter.id)));
  const seen = new Map(rows.map((r) => [r.cardId, r]));
  const name = new Map(chapter.topics.map((t) => [t.key, t.name]));
  const missed = new Map<string, Card>();
  for (const e of history)
    for (const q of e.paper.filter((q) => q.type === "short" && !e.marks[q.id]?.correct).slice(0, rules.flashcards.missedPerExam))
      missed.set(`q:${q.id}`, { id: `q:${q.id}`, topic: name.get(q.topicKey) ?? "", front: q.prompt, answer: q.answer ?? "", explanation: q.explanation, fromMiss: true });
  const order = { needs_work: 0, not_tested: 1, strong: 2 } as const;
  const topics = [...chapterState(chapter, history).topics].sort((a, b) => order[a.strength] - order[b.strength]);
  // One card from each topic in turn, so a session isn't all on one topic.
  const byTopic = topics.map((t) => chapter.topics.find((x) => x.key === t.key)!.cards.map((c): Card => ({ ...c, topic: t.name, fromMiss: false })));
  const deck = Array.from({ length: Math.max(...byTopic.map((c) => c.length)) }, (_, i) => byTopic.flatMap((c) => (c[i] ? [c[i]!] : []))).flat();
  const all = [...missed.values(), ...deck];
  const due = (c: Card) => seen.has(c.id) && seen.get(c.id)!.dueAt <= now;
  const fresh = (c: Card) => !seen.has(c.id);
  return [...all.filter((c) => c.fromMiss && (due(c) || fresh(c))), ...all.filter((c) => !c.fromMiss && due(c)), ...all.filter((c) => !c.fromMiss && fresh(c))].slice(0, rules.flashcards.sessionSize);
}

export async function cardSession(studentId: string, chapterId: string, now = new Date()): Promise<CardSession | null> {
  const chapter = chapterById(chapterId);
  if (!chapter) return null;
  const history = markedOf(await examsOf(studentId, [chapterId]), chapterId);
  return { chapterId, chapterTitle: chapter.title, cards: await dueCards(studentId, chapter, history, now), nextExam: chapterState(chapter, history).reached ? null : history.length + 1 };
}

export async function answerCard(studentId: string, chapterId: string, cardId: string, result: "got_it" | "not_yet", now = new Date()): Promise<boolean> {
  const chapter = chapterById(chapterId);
  const known = chapter?.topics.some((t) => t.cards.some((c) => c.id === cardId) || t.questions.some((q) => `q:${q.id}` === cardId));
  if (!known) return false;
  const key = and(eq(chapterCards.studentId, studentId), eq(chapterCards.chapterId, chapterId), eq(chapterCards.cardId, cardId));
  const [row] = await db.select().from(chapterCards).where(key);
  const box = nextBox(row?.box ?? 1, result);
  const set = { box, dueAt: dueAfter(box, now), seenAt: now };
  await db.insert(chapterCards).values({ studentId, chapterId, cardId, ...set }).onConflictDoUpdate({ target: [chapterCards.studentId, chapterCards.chapterId, chapterCards.cardId], set });
  return true;
}
