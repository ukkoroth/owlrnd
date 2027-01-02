import "server-only";
import { and, asc, eq, inArray, lt } from "drizzle-orm";
import { rules } from "@/config/rules";
import { rightAnswersToStrong, strengthOverTime, type Strength } from "@/domain/topicStrength";
import { doneAngles, isAngle, isMastered, type Angle, type AngleResult } from "@/domain/angles";
import { db } from "./db";
import { examQuestions, questions, topicResults, topics } from "./db/schema";

/**
 * `done`: the angles answered right (domain/angles.ts); `mastered`: strong with every required angle done (owner,
 * 2026-12-11). Only tracks whose goal coverage is "all_mastered" need it, but it is worked out for every track.
 * `answered`: how many answers the topic has had so far (the planner asks the least-asked topics first).
 * `toStrong`: right answers in a row it still needs to turn strong (0 when strong). `recent` is drawn as the filled part of its bar.
 */
export type TopicWithStrength = { id: string; name: string; position: number; strength: Strength; revisionOnly: boolean; done: Set<Angle>; mastered: boolean; answered: number; toStrong: number; /** Its last answers (rules.topicStrength.window). */ recent: { right: number; of: number } };

/**
 * Every topic of the given tracks with the student's current strength (rules §4: last 5 answers per topic; once
 * strong, a topic stays strong until under 3 of 5, so its whole history is replayed exam by exam).
 * An exam's answers all share its submission time, so within an exam they go in paper order: which answers fall in
 * the last 5 must not depend on random row ids (found 2026-12-02 on a live track).
 */
export async function topicStrengths(
  studentId: string,
  trackIds: string[],
  tx: Pick<typeof db, "select"> = db,
  /** Strengths as they stood at this moment (the daily email's morning and night); default now. */
  asOf?: Date,
): Promise<Map<string, TopicWithStrength[]>> {
  const out = new Map<string, TopicWithStrength[]>(trackIds.map((id) => [id, []]));
  if (!trackIds.length) return out;
  const tps = await tx.select().from(topics).where(inArray(topics.trackId, trackIds)).orderBy(asc(topics.position));
  if (!tps.length) return out;
  const rows = await tx
    .select({ topicId: topicResults.topicId, examId: topicResults.examId, correct: topicResults.correct, angle: questions.angle, difficulty: questions.difficulty })
    .from(topicResults)
    .innerJoin(questions, eq(questions.id, topicResults.questionId))
    .leftJoin(examQuestions, and(eq(examQuestions.examId, topicResults.examId), eq(examQuestions.questionId, topicResults.questionId)))
    .where(and(eq(topicResults.studentId, studentId), inArray(topicResults.topicId, tps.map((t) => t.id)), asOf ? lt(topicResults.answeredAt, asOf) : undefined))
    .orderBy(asc(topicResults.answeredAt), asc(topicResults.examId), asc(examQuestions.position), asc(topicResults.id));
  // Per topic, its answers grouped by exam, oldest first.
  const byExam = new Map<string, { examId: string | null; results: boolean[] }[]>();
  const byAngle = new Map<string, AngleResult[]>();
  for (const r of rows) {
    byAngle.set(r.topicId, [...(byAngle.get(r.topicId) ?? []), { angle: isAngle(r.angle) ? r.angle : null, difficulty: r.difficulty, correct: r.correct }]);
    const groups = byExam.get(r.topicId) ?? [];
    const last = groups[groups.length - 1];
    if (last && last.examId === r.examId) last.results.push(r.correct);
    else groups.push({ examId: r.examId, results: [r.correct] });
    byExam.set(r.topicId, groups);
  }
  for (const t of tps) {
    const groups = byExam.get(t.id) ?? [];
    const strength = strengthOverTime(groups.map((g) => g.results));
    const done = doneAngles(byAngle.get(t.id) ?? []);
    const answered = groups.reduce((n, g) => n + g.results.length, 0);
    const toStrong = rightAnswersToStrong(groups.flatMap((g) => g.results), strength === "strong");
    const last = groups.flatMap((g) => g.results).slice(-rules.topicStrength.window);
    const recent = { right: last.filter(Boolean).length, of: last.length };
    out.get(t.trackId)!.push({ id: t.id, name: t.name, position: t.position, strength, revisionOnly: t.revisionOnly, done, mastered: isMastered(strength === "strong", done), answered, toStrong, recent });
  }
  return out;
}
