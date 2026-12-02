import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { strengthOverTime, type Strength } from "@/domain/topicStrength";
import { db } from "./db";
import { examQuestions, topicResults, topics } from "./db/schema";

export type TopicWithStrength = { id: string; name: string; position: number; strength: Strength; revisionOnly: boolean };

/**
 * Every topic of the given tracks with the student's current strength (rules §4: last 5 answers per topic; once
 * strong, a topic stays strong until under 3 of 5, so its whole history is replayed exam by exam).
 * An exam's answers all share its submission time, so within an exam they go in paper order: which answers fall in
 * the last 5 must not depend on random row ids (found 2026-12-02 on a live track).
 */
export async function topicStrengths(studentId: string, trackIds: string[], tx: Pick<typeof db, "select"> = db): Promise<Map<string, TopicWithStrength[]>> {
  const out = new Map<string, TopicWithStrength[]>(trackIds.map((id) => [id, []]));
  if (!trackIds.length) return out;
  const tps = await tx.select().from(topics).where(inArray(topics.trackId, trackIds)).orderBy(asc(topics.position));
  if (!tps.length) return out;
  const rows = await tx
    .select({ topicId: topicResults.topicId, examId: topicResults.examId, correct: topicResults.correct })
    .from(topicResults)
    .leftJoin(examQuestions, and(eq(examQuestions.examId, topicResults.examId), eq(examQuestions.questionId, topicResults.questionId)))
    .where(and(eq(topicResults.studentId, studentId), inArray(topicResults.topicId, tps.map((t) => t.id))))
    .orderBy(asc(topicResults.answeredAt), asc(topicResults.examId), asc(examQuestions.position), asc(topicResults.id));
  // Per topic, its answers grouped by exam, oldest first.
  const byExam = new Map<string, { examId: string | null; results: boolean[] }[]>();
  for (const r of rows) {
    const groups = byExam.get(r.topicId) ?? [];
    const last = groups[groups.length - 1];
    if (last && last.examId === r.examId) last.results.push(r.correct);
    else groups.push({ examId: r.examId, results: [r.correct] });
    byExam.set(r.topicId, groups);
  }
  for (const t of tps) {
    out.get(t.trackId)!.push({ id: t.id, name: t.name, position: t.position, strength: strengthOverTime((byExam.get(t.id) ?? []).map((g) => g.results)), revisionOnly: t.revisionOnly });
  }
  return out;
}
