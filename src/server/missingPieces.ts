import "server-only";
import { and, asc, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { formatClass } from "@/domain/identity";
import { pieceCleared, topicsToCheck, type TopicAnswers } from "@/domain/missingPiece";
import { ai } from "./ai";
import { allowanceOf, budgetLeft, withAiContext } from "./ai/usage";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { answers, examQuestions, exams, marks, missingPieces, questions, topicResults, topics, tracks, type MissingPieceEvidence } from "./db/schema";
import { emailSender } from "./email";
import { env } from "./env";
import { loadLearner } from "./learners";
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
    const mail = renderPieceFoundEmail({ to, learner: learner.student.name, track: trackName, topic: topicName, mistake: piece.mistake ?? "", idea: piece.idea ?? "", askParent: piece.askParent ?? "", example: piece.evidence[0] ?? null });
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
 * Job "missing_pieces" (owner, 2026-12-02), queued after every marked exam. In order: send any email a failed run
 * left unsent; clear the track's open missing piece if its topic is now strong (and email); then, on an active
 * track with none open, check the slipping topic with most misses (rules.missingPiece) and email if the AI finds a
 * repeated mistake. Idempotent: emails are sent once, and one piece is open per track at most.
 */
export async function missingPiecesJob(payload: unknown) {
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
  for (const p of owed) {
    if (p.status === "active") await sendFound(p, learner, trackName, nameOf(p.topicId));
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
    if (cleared) await sendCleared(cleared, learner, trackName, nameOf(cleared.topicId));
    open = undefined;
  }

  if (track.status !== "active") return { checked: false };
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

  // A check is a small extra; it waits for the next fresh miss rather than spend past a limit.
  if (!(await budgetLeft())) return { postponed: "budget" };
  if ((await allowanceOf(learner.holder)).usedUp) return { postponed: "allowance" };

  const rows = (byTopic.get(topicId) ?? []).slice(-rules.missingPiece.window).filter((r) => !r.correct).slice(-rules.missingPiece.maxMisses);
  const details = rows.length
    ? await db
        .select({ examId: marks.examId, q: questions, chosen: answers.chosenOption, text: answers.text, reason: marks.reason })
        .from(marks)
        .innerJoin(questions, eq(questions.id, marks.questionId))
        .leftJoin(answers, and(eq(answers.examId, marks.examId), eq(answers.questionId, marks.questionId)))
        .where(and(inArray(marks.examId, rows.map((r) => r.examId)), inArray(marks.questionId, rows.map((r) => r.questionId))))
    : [];
  const misses = rows.flatMap((r, i) => {
    const d = details.find((x) => x.examId === r.examId && x.q.id === r.questionId);
    if (!d) return [];
    const mc = d.q.type === "multiple_choice";
    return [{
      key: `M${i + 1}`,
      exam: r.number,
      question: d.q.prompt,
      options: mc ? d.q.options : [],
      expected: mc ? (d.q.options[d.q.correctOption ?? 0] ?? "") : (d.q.expectedAnswer ?? ""),
      given: mc ? (d.chosen === null || d.chosen === undefined ? "" : (d.q.options[d.chosen] ?? "")) : (d.text ?? "").trim(),
      reason: d.reason ?? "",
    }];
  });
  const topic = tps.find((t) => t.id === topicId)!;
  const found = await withAiContext({ purpose: "find_missing_piece", holder: holderRef(learner.holder), studentId: learner.student.id }, () =>
    ai().findMissingPiece({ trackName, level: levelOf(learner, trackName), topic: { name: topic.name, description: topic.description ?? "" }, misses }),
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
  if (piece) await sendFound(piece, learner, trackName, topic.name);
  return { checked: true, found: !!piece };
}
