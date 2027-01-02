import "server-only";
import { record } from "./activity";
import { learningNow } from "@/domain/learnFirst";
import { and, asc, eq, inArray, isNull, lt, max, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { formatClass } from "@/domain/identity";
import { answerCheck, usableQuestion, checksPassed, currentQuestion, initialCheckState, lessonProblems, nextQuestion, pieceCleared, pieceGates, topicsToCheck, type CheckState, type PieceLesson, type TopicAnswers } from "@/domain/missingPiece";
import { can, type Actor } from "@/domain/permissions";
import type { Scene } from "@/domain/visualScene";
import { ai, AiError } from "./ai";
import type { JobContext } from "./jobs/worker";
import { allowanceOf, budgetLeft, withAiContext } from "./ai/usage";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { answers, examQuestions, exams, marks, missingPieces, questions, topicResults, topics, tracks, type MissingPieceEvidence } from "./db/schema";
import { emailSender } from "./email";
import { env } from "./env";
import { authorizeLearner, loadLearner } from "./learners";
import { topicStrengths } from "./progress";

type Learner = NonNullable<Awaited<ReturnType<typeof loadLearner>>>;
type Piece = typeof missingPieces.$inferSelect;

/** Who hears about a learner's missing pieces, if anyone, and whether their own answers may be quoted. */
export type PieceRecipient = { email: string; name: string; withAnswers: boolean; trackUrl: string | null; because: string };

/**
 * A parent-managed child: their parent, with answers (the parent controls the account). An under-18 self-managed
 * learner: the parent who agreed and asked to follow progress, without answers (the consent email promised the parent
 * would not see them). Anyone else: nobody.
 */
export async function pieceRecipient({ student, holder }: Learner, trackId: string): Promise<PieceRecipient | null> {
  if (student.type === "parent_managed" && holder.kind === "parent") {
    return { email: holder.email, name: holder.name, withAnswers: true, trackUrl: `${env().APP_URL}/students/${student.id}/tracks/${trackId}`, because: `you manage ${student.name}'s owlrnd account` };
  }
  if (student.type === "self_managed") {
    const { state, latest } = await learnerConsent(student);
    if (state !== "not_needed" && latest?.status === "agreed" && latest.progressView) {
      return { email: latest.parentEmail, name: latest.parentName, withAnswers: false, trackUrl: null, because: `you asked to follow ${student.name}'s progress on owlrnd` };
    }
  }
  return null;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

export function renderPieceFoundEmail(p: {
  to: PieceRecipient;
  learner: string;
  track: string;
  topic: string;
  mistake: string;
  idea: string;
  askParent: string;
  example: MissingPieceEvidence | null;
  /** The learner has a lesson and the next exam waits for its four check questions. */
  gated?: boolean;
}) {
  const ex = p.to.withAnswers ? p.example : null;
  return {
    subject: `${p.learner} has one missing piece in ${p.track}`,
    text: [
      `Hi ${firstName(p.to.name)},`,
      "",
      `${p.learner} keeps slipping on one topic in ${p.track}: ${p.topic}. The misses share one mistake.`,
      "",
      `The mistake: ${p.mistake}`,
      `The right idea: ${p.idea}`,
      ...(ex ? ["", `For example, exam ${ex.exam} asked:`, `    ${ex.question}`, `${p.learner} wrote "${ex.given || "(nothing)"}". The answer is "${ex.expected}".`] : []),
      ...(p.askParent ? ["", `To help, you could ask ${p.learner}: "${p.askParent}"`] : []),
      "",
      ...(p.gated
        ? [
            `Before the next exam, ${p.learner} gets a short lesson on this: the idea, their own answers, and four check questions. The exam opens once all four are right.${p.to.trackUrl ? " You can also open it yourself from the track page." : ""}`,
            "",
          ]
        : []),
      `owlrnd keeps giving ${p.learner} practice on this topic. We'll email you again when it's strong.`,
      ...(p.to.trackUrl ? ["", `See the track: ${p.to.trackUrl}`] : []),
      "",
      `You get this email because ${p.to.because}.`,
      "",
      "owlrnd",
    ].join("\n"),
  };
}

export function renderPieceClearedEmail(p: { to: PieceRecipient; learner: string; track: string; topic: string; idea: string; fromExam: number; toExam: number }) {
  const n = p.toExam - p.fromExam;
  return {
    subject: `${p.learner} found the missing piece in ${p.track}`,
    text: [
      `Hi ${firstName(p.to.name)},`,
      "",
      `Good news: ${p.topic} in ${p.track} is now strong.`,
      "",
      `The missing piece was: ${p.idea}`,
      n > 0 ? `${p.learner} got there ${n} ${n === 1 ? "exam" : "exams"} after we spotted it (exam ${p.fromExam} to exam ${p.toExam}).` : "",
      ...(p.to.trackUrl ? ["", `See the track: ${p.to.trackUrl}`] : []),
      "",
      `You get this email because ${p.to.because}.`,
      "",
      "owlrnd",
    ]
      .filter((l, i, all) => !(l === "" && all[i - 1] === ""))
      .join("\n"),
  };
}

/** Each topic's answers in the track, oldest first and in paper order within an exam (as topic strength reads them). */
async function answersByTopic(studentId: string, trackId: string) {
  const rows = await db
    .select({ topicId: topicResults.topicId, examId: topicResults.examId, questionId: topicResults.questionId, number: exams.number, correct: topicResults.correct })
    .from(topicResults)
    .innerJoin(exams, eq(exams.id, topicResults.examId))
    .leftJoin(examQuestions, and(eq(examQuestions.examId, topicResults.examId), eq(examQuestions.questionId, topicResults.questionId)))
    .where(and(eq(topicResults.studentId, studentId), eq(exams.trackId, trackId)))
    .orderBy(asc(topicResults.answeredAt), asc(topicResults.examId), asc(examQuestions.position), asc(topicResults.id));
  const out = new Map<string, typeof rows>();
  for (const r of rows) out.set(r.topicId, [...(out.get(r.topicId) ?? []), r]);
  return out;
}

async function sendFound(piece: Piece, learner: Learner, trackName: string, topicName: string) {
  const to = await pieceRecipient(learner, piece.trackId);
  if (to) {
    const mail = renderPieceFoundEmail({ to, learner: learner.student.name, track: trackName, topic: topicName, mistake: piece.mistake ?? "", idea: piece.idea ?? "", askParent: piece.askParent ?? "", example: piece.evidence[0] ?? null, gated: !!piece.lesson });
    await emailSender().send({ to: to.email, ...mail });
  }
  await db.update(missingPieces).set({ parentEmailedAt: new Date() }).where(eq(missingPieces.id, piece.id));
}

async function sendCleared(piece: Piece, learner: Learner, trackName: string, topicName: string) {
  const to = await pieceRecipient(learner, piece.trackId);
  if (to) {
    const mail = renderPieceClearedEmail({ to, learner: learner.student.name, track: trackName, topic: topicName, idea: piece.idea ?? "", fromExam: piece.examNumber, toExam: piece.clearedExamNumber ?? piece.examNumber });
    await emailSender().send({ to: to.email, ...mail });
  }
  await db.update(missingPieces).set({ clearedEmailedAt: new Date() }).where(eq(missingPieces.id, piece.id));
}

const levelOf = (learner: Learner, trackName: string) =>
  learner.student.type === "self_managed" ? `a learner preparing on their own for the exam in "${trackName}"` : formatClass(learner.student.className);

/**
 * Writes the learner's lesson for an open piece (owner, 2026-12-02): the idea, a line on each of their misses, the
 * key idea with a picture where one helps, and four checks. Until it's written the next exam doesn't wait. A failed
 * write is retried with the job; on its last attempt the piece goes on without a lesson (and so without a gate).
 */
async function ensureLesson(piece: Piece, learner: Learner, trackName: string, topic: { name: string; description: string }, ctx: JobContext): Promise<Piece> {
  if (piece.lesson || piece.status !== "active") return piece;
  if (!(await budgetLeft()) || (await allowanceOf(learner.holder)).usedUp) return piece;
  const level = levelOf(learner, trackName);
  const misses = piece.evidence.map((e, i) => ({ key: `E${i + 1}`, exam: e.exam, question: e.question, options: [], expected: e.expected, given: e.given, reason: "" }));
  const ctxAi = { purpose: "find_missing_piece" as const, holder: holderRef(learner.holder), studentId: learner.student.id };
  try {
    const out = await withAiContext(ctxAi, () => ai().writePieceLesson({ trackName, level, topic, mistake: piece.mistake ?? "", idea: piece.idea ?? "", misses }));
    const lesson: PieceLesson = {
      cardNote: out.cardNote.trim(),
      title: out.title.trim(),
      lead: out.lead.trim(),
      points: out.points.map((p) => p.trim()).filter(Boolean).slice(0, 3),
      keyIdea: { title: out.keyIdea.title.trim(), lead: out.keyIdea.lead.trim() },
      checks: out.checks.slice(0, 4).map((c) => ({ about: c.about.trim(), variants: c.variants.filter(usableQuestion) })), // a faulty question is dropped; each check keeps at least two
    };
    const problems = lessonProblems(lesson);
    if (problems.length) throw new AiError(`Missing piece lesson: ${problems.join("; ")}`, "invalid_output");
    let scene: Scene | null = null;
    if (out.keyIdea.picture.trim()) {
      try {
        const drawn = await withAiContext({ ...ctxAi, purpose: "draw_visuals" }, () =>
          ai().drawVisuals({
            audience: learner.holder.kind === "parent" ? "parent" : "learner",
            trackName,
            level,
            items: [{ key: "K1", kind: "question", prompt: `${lesson.keyIdea.title} Picture: ${out.keyIdea.picture.trim()}`, options: [], answer: piece.idea ?? "", explanation: lesson.points.join(" ") }],
          }),
        );
        scene = drawn.get("K1") ?? null;
      } catch {
        scene = null; // the picture is a bonus: the lesson goes on without it
      }
    }
    const evidence = piece.evidence.map((e, i) => ({ ...e, fix: out.fixes.find((f) => f.key === `E${i + 1}`)?.fix.trim() || undefined }));
    const [saved] = await db
      .update(missingPieces)
      .set({ lesson, scene, evidence, checkState: initialCheckState(lesson) })
      .where(and(eq(missingPieces.id, piece.id), isNull(missingPieces.lesson)))
      .returning();
    return saved ?? piece;
  } catch (e) {
    if (!ctx.isLastAttempt) throw e;
    return piece;
  }
}

/**
 * Job "missing_pieces" (owner, 2026-12-02), queued after every marked exam. In order: send any email a failed run
 * left unsent; clear the track's open missing piece if its topic is now strong (and email); then, on an active
 * track with none open, check the slipping topic with most misses (rules.missingPiece) and email if the AI finds a
 * repeated mistake. Idempotent: emails are sent once, and one piece is open per track at most.
 */
export async function missingPiecesJob(payload: unknown, ctx: JobContext = { attempt: 1, isLastAttempt: true }) {
  const { examId } = payload as { examId: string };
  const [exam] = await db.select().from(exams).where(eq(exams.id, examId));
  if (!exam || exam.status !== "marked") return { skipped: "not marked" };
  const [track] = await db.select().from(tracks).where(eq(tracks.id, exam.trackId));
  if (!track || track.sampleKey) return { skipped: "no track" };
  const learner = await loadLearner(exam.studentId);
  if (!learner) return { skipped: "no learner" };
  const trackName = track.name ?? "";
  const tps = await db.select().from(topics).where(eq(topics.trackId, track.id));
  const nameOf = (id: string) => tps.find((t) => t.id === id)?.name ?? "";

  // Emails a crashed run left unsent.
  const owed = await db
    .select()
    .from(missingPieces)
    .where(and(eq(missingPieces.trackId, track.id), sql`((${missingPieces.status} = 'active' and ${missingPieces.parentEmailedAt} is null) or (${missingPieces.status} = 'cleared' and ${missingPieces.clearedEmailedAt} is null))`));
  const topicOf = (id: string) => ({ name: nameOf(id), description: tps.find((t) => t.id === id)?.description ?? "" });
  for (const p of owed) {
    if (p.status === "active") await sendFound(await ensureLesson(p, learner, trackName, topicOf(p.topicId), ctx), learner, trackName, nameOf(p.topicId));
    else {
      if (!p.parentEmailedAt) await sendFound(p, learner, trackName, nameOf(p.topicId));
      await sendCleared(p, learner, trackName, nameOf(p.topicId));
    }
  }

  const strengths = (await topicStrengths(learner.student.id, [track.id])).get(track.id) ?? [];
  let [open] = await db.select().from(missingPieces).where(and(eq(missingPieces.trackId, track.id), eq(missingPieces.status, "active")));
  if (open && pieceCleared(strengths.find((s) => s.id === open!.topicId)?.strength ?? "not_tested")) {
    const [cleared] = await db
      .update(missingPieces)
      .set({ status: "cleared", clearedAt: new Date(), clearedExamNumber: exam.number })
      .where(and(eq(missingPieces.id, open.id), eq(missingPieces.status, "active"), isNull(missingPieces.clearedAt)))
      .returning();
    if (cleared) await record({ kind: "spot_cleared", student: learner.student, track, examId, data: { exam: exam.number, topic: nameOf(cleared.topicId), mistake: cleared.mistake ?? undefined } });
    if (cleared) await sendCleared(cleared, learner, trackName, nameOf(cleared.topicId));
    open = undefined;
  }

  // Not while the basics are being taught (Learn first): misses are expected, and the lessons come first.
  if (track.status !== "active" || exam.learnPart !== null || learningNow(track.learnState)) return { checked: false };
  const byTopic = await answersByTopic(learner.student.id, track.id);
  const checked = await db
    .select({ topicId: missingPieces.topicId, last: max(missingPieces.examNumber) })
    .from(missingPieces)
    .where(eq(missingPieces.trackId, track.id))
    .groupBy(missingPieces.topicId);
  const topicAnswers: TopicAnswers[] = strengths.map((s) => ({
    topicId: s.id,
    strength: s.strength,
    revisionOnly: s.revisionOnly,
    answers: (byTopic.get(s.id) ?? []).map((r) => ({ examNumber: r.number, correct: r.correct })),
  }));
  const [topicId] = topicsToCheck({ examNumber: exam.number, hasActive: !!open, topics: topicAnswers, lastChecked: new Map(checked.map((c) => [c.topicId, c.last ?? 0])) });
  if (!topicId) return { checked: false };

  return checkTopic({ exam, track, learner, topicId, ctx });
}

/**
 * Asks the AI whether a topic's misses share one mistake and, if so, opens the missing piece: the lesson, then the
 * parent's email. Shared by the job and the owner's one-off command. The misses sent are the topic's last
 * `maxMisses` answered ones: blanks and empty choices carry no mistake to read, so a learner who has stopped
 * answering is judged on what they last wrote (owner, 2026-12-02).
 */
async function checkTopic(a: { exam: { number: number }; track: typeof tracks.$inferSelect; learner: Learner; topicId: string; ctx: JobContext }) {
  const { exam, track, learner, topicId, ctx } = a;
  const trackName = track.name ?? "";
  // A check is a small extra; it waits for the next fresh miss rather than spend past a limit.
  if (!(await budgetLeft())) return { postponed: "budget" };
  if ((await allowanceOf(learner.holder)).usedUp) return { postponed: "allowance" };

  const byTopic = await answersByTopic(learner.student.id, track.id);
  const rows = (byTopic.get(topicId) ?? []).filter((r) => !r.correct).slice(-rules.missingPiece.recentMissesRead);
  const details = rows.length
    ? await db
        .select({ examId: marks.examId, q: questions, chosen: answers.chosenOption, text: answers.text, reason: marks.reason })
        .from(marks)
        .innerJoin(questions, eq(questions.id, marks.questionId))
        .leftJoin(answers, and(eq(answers.examId, marks.examId), eq(answers.questionId, marks.questionId)))
        .where(and(inArray(marks.examId, rows.map((r) => r.examId)), inArray(marks.questionId, rows.map((r) => r.questionId))))
    : [];
  const misses = rows
    .flatMap((r) => {
      const d = details.find((x) => x.examId === r.examId && x.q.id === r.questionId);
      if (!d) return [];
      const mc = d.q.type === "multiple_choice";
      const given = mc ? (d.chosen === null || d.chosen === undefined ? "" : (d.q.options[d.chosen] ?? "")) : (d.text ?? "").trim();
      return given
        ? [{ exam: r.number, question: d.q.prompt, options: mc ? d.q.options : [], expected: mc ? (d.q.options[d.q.correctOption ?? 0] ?? "") : (d.q.expectedAnswer ?? ""), given, reason: d.reason ?? "" }]
        : [];
    })
    .slice(-rules.missingPiece.maxMisses)
    .map((m, i) => ({ key: `M${i + 1}`, ...m }));
  if (misses.length < rules.missingPiece.minMisses) return { checked: false };
  const [topic] = await db.select().from(topics).where(eq(topics.id, topicId));
  const found = await withAiContext({ purpose: "find_missing_piece", holder: holderRef(learner.holder), studentId: learner.student.id }, () =>
    ai().findMissingPiece({ trackName, level: levelOf(learner, trackName), topic: { name: topic!.name, description: topic!.description ?? "" }, misses }),
  );

  const base = { studentId: learner.student.id, trackId: track.id, topicId, examNumber: exam.number };
  if (!found.repeated) {
    await db.insert(missingPieces).values({ ...base, status: "none_found" });
    return { checked: true, found: false };
  }
  const evidence: MissingPieceEvidence[] = found.evidenceKeys.flatMap((k) => {
    const m = misses.find((x) => x.key === k);
    return m ? [{ exam: m.exam, question: m.question, given: m.given, expected: m.expected }] : [];
  });
  const [piece] = await db
    .insert(missingPieces)
    .values({ ...base, status: "active", mistake: found.mistake, idea: found.idea, askParent: found.askParent, evidence })
    .onConflictDoNothing()
    .returning();
  if (piece) await record({ kind: "spot_found", student: learner.student, track, data: { exam: exam.number, topic: topic!.name, mistake: found.mistake ?? undefined, idea: found.idea ?? undefined } });
  if (piece) await sendFound(await ensureLesson(piece, learner, trackName, { name: topic!.name, description: topic!.description }, ctx), learner, trackName, topic!.name);
  return { checked: true, found: !!piece, pieceId: piece?.id };
}

/**
 * Owner tool (scripts/access.ts, owner 2026-12-02): check one topic of a track now, after its latest marked exam,
 * without waiting for the next exam or the usual rules. Refuses while the track has an open missing piece.
 */
export async function checkTopicNow(trackId: string, topicName: string) {
  const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
  if (!track) return { error: "no such track" };
  const [open] = await db.select({ id: missingPieces.id }).from(missingPieces).where(and(eq(missingPieces.trackId, trackId), eq(missingPieces.status, "active")));
  if (open) return { error: "the track already has an open missing piece" };
  const [topic] = await db.select().from(topics).where(and(eq(topics.trackId, trackId), sql`lower(${topics.name}) = lower(${topicName})`));
  if (!topic) return { error: `no topic "${topicName}" on this track` };
  const [exam] = await db.select({ number: exams.number }).from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "marked"))).orderBy(sql`${exams.number} desc`).limit(1);
  if (!exam) return { error: "no marked exam yet" };
  const learner = await loadLearner(track.studentId);
  if (!learner) return { error: "no learner" };
  return checkTopic({ exam, track, learner, topicId: topic.id, ctx: { attempt: 1, isLastAttempt: true } });
}

// ── The learner's side (owner, 2026-12-02) ─────────────────────────────────

/** A check question as the learner sees it: no right answer or reasons until they choose. */
export type SlotView = {
  about: string;
  question: string;
  options: string[];
  done: boolean;
  misses: number;
  /** After a miss or a right answer: what they chose, the right option and the reason. */
  result: { chose: number; rightIndex: number; why: string } | null;
};
export type PieceView = {
  id: string;
  trackId: string;
  trackName: string;
  topicName: string;
  lesson: Omit<PieceLesson, "checks">;
  scene: Scene | null;
  evidence: MissingPieceEvidence[];
  slots: SlotView[];
  passed: boolean;
  /** The exam waiting behind it. */
  exam: { id: string; number: number } | null;
};

function slotView(l: PieceLesson, s: CheckState, i: number): SlotView {
  const q = currentQuestion(l, s, i);
  const st = s.slots[i]!;
  const answered = st.chose !== undefined && (st.done || st.spent);
  return {
    about: l.checks[i]!.about,
    question: q.question,
    options: q.options,
    done: st.done,
    misses: st.misses,
    result: answered ? { chose: st.chose!, rightIndex: q.answer, why: q.why[st.chose!] ?? "" } : null,
  };
}

async function openExam(trackId: string) {
  const [e] = await db
    .select({ id: exams.id, number: exams.number })
    .from(exams)
    .where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress"])))
    .limit(1);
  return e ?? null;
}

/** The piece with its lesson, if `actor` may practise as its learner and it has a lesson; otherwise null. */
async function authorizedPiece(actor: Actor, pieceId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(pieceId)) return null;
  const [p] = await db.select().from(missingPieces).where(eq(missingPieces.id, pieceId));
  if (!p?.lesson || !p.checkState) return null;
  return (await authorizeLearner(actor, "practise", p.studentId)) ? p : null;
}

export async function getPieceView(actor: Actor, pieceId: string): Promise<PieceView | null> {
  const p = await authorizedPiece(actor, pieceId);
  if (!p) return null;
  const [t] = await db.select({ name: tracks.name }).from(tracks).where(eq(tracks.id, p.trackId));
  const [tp] = await db.select({ name: topics.name }).from(topics).where(eq(topics.id, p.topicId));
  const { checks, ...lesson } = p.lesson!;
  return {
    id: p.id,
    trackId: p.trackId,
    trackName: t?.name ?? "",
    topicName: tp?.name ?? "",
    lesson,
    scene: p.scene,
    evidence: p.evidence,
    slots: checks.map((_, i) => slotView(p.lesson!, p.checkState!, i)),
    passed: !pieceGates(p),
    exam: await openExam(p.trackId),
  };
}

/** Step 3: answers a check question on the server. The fourth right answer opens the exam. */
export async function answerPieceCheck(actor: Actor, pieceId: string, slot: number, choice: number) {
  const p = await authorizedPiece(actor, pieceId);
  if (!p) return null;
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(missingPieces).where(eq(missingPieces.id, pieceId)).for("update");
    const res = answerCheck(row!.lesson!, row!.checkState!, slot, choice);
    if (!res) return { slot: slotView(row!.lesson!, row!.checkState!, slot), passed: !pieceGates(row!) };
    const passed = checksPassed(res.state);
    await tx
      .update(missingPieces)
      .set({ checkState: res.state, ...(passed && !row!.passedAt ? { passedAt: new Date() } : {}) })
      .where(eq(missingPieces.id, pieceId));
    return { slot: slotView(row!.lesson!, res.state, slot), passed: passed || !pieceGates(row!) };
  });
}

/** After a miss: a new question on the same idea. */
export async function nextPieceQuestion(actor: Actor, pieceId: string, slot: number) {
  const p = await authorizedPiece(actor, pieceId);
  if (!p) return null;
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(missingPieces).where(eq(missingPieces.id, pieceId)).for("update");
    const state = nextQuestion(row!.checkState!, slot);
    await tx.update(missingPieces).set({ checkState: state }).where(eq(missingPieces.id, pieceId));
    return { slot: slotView(row!.lesson!, state, slot) };
  });
}

/** Per track: the open missing piece the next exam waits for, with the note for the track card. */
export async function pieceGatesFor(studentId: string, trackIds: string[]): Promise<Map<string, { pieceId: string; note: string }>> {
  if (!trackIds.length) return new Map();
  const rows = await db
    .select()
    .from(missingPieces)
    .where(and(eq(missingPieces.studentId, studentId), inArray(missingPieces.trackId, trackIds), eq(missingPieces.status, "active")));
  // A Learn first exam waits for its lessons only.
  const learning = new Set((await db.select({ id: tracks.id, s: tracks.learnState }).from(tracks).where(inArray(tracks.id, trackIds))).filter((t) => learningNow(t.s)).map((t) => t.id));
  return new Map(rows.filter((p) => pieceGates(p) && !learning.has(p.trackId)).map((p) => [p.trackId, { pieceId: p.id, note: p.lesson!.cardNote }]));
}

/**
 * The missing piece a ready exam waits for, or null: an open piece with a lesson, found after an earlier exam of the
 * same track, not yet passed or unlocked. An exam already started is never held.
 */
export async function examGate(studentId: string, examId: string): Promise<string | null> {
  const [e] = await db
    .select({ trackId: exams.trackId, status: exams.status, number: exams.number, testPrepId: exams.testPrepId, learnPart: exams.learnPart })
    .from(exams)
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  // A test prep paper (owner, 2026-12-10) never waits for a missing piece, nor does a Learn first exam.
  if (!e || e.status !== "ready" || e.testPrepId || e.learnPart !== null) return null;
  const [p] = await db
    .select()
    .from(missingPieces)
    .where(and(eq(missingPieces.trackId, e.trackId), eq(missingPieces.status, "active"), lt(missingPieces.examNumber, e.number)));
  return p && pieceGates(p) ? p.id : null;
}

/** For the parent's track page: the open missing piece, if any. */
export async function trackPiece(trackId: string) {
  const [p] = await db.select().from(missingPieces).where(and(eq(missingPieces.trackId, trackId), eq(missingPieces.status, "active")));
  if (!p) return null;
  const [tp] = await db.select({ name: topics.name }).from(topics).where(eq(topics.id, p.topicId));
  return { id: p.id, topicName: tp?.name ?? "", mistake: p.mistake ?? "", idea: p.idea ?? "", examNumber: p.examNumber, waiting: pieceGates(p), passedAt: p.passedAt, unlockedAt: p.unlockedAt };
}

/** A parent opens the next exam without the check. */
export async function unlockPiece(actor: Actor, pieceId: string): Promise<boolean> {
  const [p] = await db.select().from(missingPieces).where(eq(missingPieces.id, pieceId));
  if (!p) return false;
  const found = await loadLearner(p.studentId);
  if (!found || !can(actor, "unlockMissingPiece", found.student)) return false;
  await db.update(missingPieces).set({ unlockedAt: new Date() }).where(and(eq(missingPieces.id, pieceId), isNull(missingPieces.unlockedAt)));
  return true;
}
