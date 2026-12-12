import "server-only";
import { and, asc, count, eq, gte, isNotNull, isNull } from "drizzle-orm";
import { rules } from "@/config/rules";
import { holderRef } from "@/domain/accounts";
import { factDue, HANDED_IN, pickFact, type FactPicture } from "@/domain/facts";
import { formatClass } from "@/domain/identity";
import type { Actor } from "@/domain/permissions";
import { todayIn } from "@/domain/tracks";
import { ai, type PictureCandidate } from "./ai";
import { allowanceOf, budgetLeft, withAiContext } from "./ai/usage";
import { downloadCommons, searchCommons } from "./commons";
import { learnerConsent } from "./consent";
import { db } from "./db";
import { emailSender } from "./email";
import { env } from "./env";
import { examQuestions, exams, questions, topics, trackFacts, tracks } from "./db/schema";
import { fileStore } from "./files";
import { enqueue, trackJobPending } from "./jobs/queue";
import type { JobContext } from "./jobs/worker";
import { authorizeTrack, loadLearner } from "./learners";
import { topicStrengths } from "./progress";

/**
 * Facts from history before an exam paper (owner, 2026-12-11; preview tmp/history-facts-preview, rules in
 * domain/facts.ts). Written once per track after its first marked exam, in the background: the AI writes and checks
 * them, then each gets a real picture from Wikimedia Commons where one clearly fits, else the drawn one, else none.
 */

/** After an exam is marked: write the track's facts if it has none yet. Not for sample tracks. */
export async function queueFacts(trackId: string) {
  if (!rules.facts.enabled) return;
  const [t] = await db.select({ written: tracks.factsWrittenAt, sample: tracks.sampleKey }).from(tracks).where(eq(tracks.id, trackId));
  if (!t || t.written || t.sample) return;
  const [marked] = await db.select({ n: count() }).from(exams).where(and(eq(exams.trackId, trackId), eq(exams.status, "marked")));
  if ((marked?.n ?? 0) < rules.facts.afterExams) return;
  if (await trackJobPending("write_facts", trackId)) return;
  await enqueue("write_facts", { trackId }, { maxAttempts: 2 });
}

/** Job "write_facts": payload { trackId }. */
export async function writeFactsJob(payload: unknown, ctx: JobContext) {
  const { trackId } = payload as { trackId: string };
  const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
  if (!track || track.factsWrittenAt || track.sampleKey || track.status === "draft" || track.status === "archived") return;
  const learner = await loadLearner(track.studentId);
  if (!learner) return;
  const { student, holder } = learner;
  if (!(await budgetLeft()) || (await allowanceOf(holder)).usedUp || !(await learnerConsent(student)).practiseAllowed) {
    // Facts are a nice extra: try again tomorrow rather than spend what exams need.
    await enqueue("write_facts", payload, { runAt: new Date(Date.now() + 24 * 3_600_000), maxAttempts: 2 });
    return;
  }
  const tps = await db.select().from(topics).where(eq(topics.trackId, trackId)).orderBy(asc(topics.position));
  if (!tps.length) return;
  let facts;
  try {
    facts = await withAiContext({ purpose: "write_facts", holder: holderRef(holder), studentId: student.id }, () =>
      ai().writeFacts({
        audience: holder.kind === "parent" ? "parent" : "learner",
        trackName: track.name ?? "",
        level: student.type === "self_managed" ? `a learner preparing on their own for the exam in "${track.name ?? ""}"` : formatClass(student.className),
        topics: tps.map((t) => ({ name: t.name, description: t.description })),
        count: Math.min(rules.facts.maxPerTrack, tps.length * rules.facts.perTopic),
      }),
    );
  } catch (err) {
    // Twice failed: no facts on this track, rather than paying again after every exam.
    if (ctx.isLastAttempt) await db.update(tracks).set({ factsWrittenAt: new Date() }).where(eq(tracks.id, trackId));
    throw err;
  }
  await db.transaction(async (tx) => {
    if (facts.length) {
      await tx.insert(trackFacts).values(
        facts.map((f, i) => ({
          trackId,
          position: i,
          topic: f.topic,
          kind: f.kind,
          when: f.when,
          title: f.title,
          body: f.body,
          pictureQuery: f.pictureQuery,
          picture: f.scene ? ({ kind: "drawn", scene: f.scene } satisfies FactPicture) : null,
          // Nothing to search for: done already.
          pictureDoneAt: f.pictureQuery ? null : new Date(),
        })),
      );
    }
    await tx.update(tracks).set({ factsWrittenAt: new Date() }).where(eq(tracks.id, trackId));
  });
  if (facts.some((f) => f.pictureQuery)) await enqueue("fact_pictures", { trackId });
}

/**
 * Job "fact_pictures": payload { trackId }. One fact per run, then queues itself for the next: search Commons, let
 * the AI look at the candidates, and copy the chosen picture to our storage with its credit. A fact keeps its drawn
 * picture (or none) when nothing fits or Commons fails.
 */
export async function factPicturesJob(payload: unknown, ctx: JobContext) {
  const { trackId } = payload as { trackId: string };
  const [fact] = await db
    .select()
    .from(trackFacts)
    .where(and(eq(trackFacts.trackId, trackId), isNull(trackFacts.pictureDoneAt)))
    .orderBy(asc(trackFacts.position))
    .limit(1);
  if (!fact) return;
  const done = (picture?: FactPicture) =>
    db
      .update(trackFacts)
      .set({ pictureDoneAt: new Date(), ...(picture ? { picture } : {}) })
      .where(eq(trackFacts.id, fact.id));
  try {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    const learner = track && (await loadLearner(track.studentId));
    if (!track || !learner) return void (await done());
    if (!(await budgetLeft()) || (await allowanceOf(learner.holder)).usedUp) {
      await enqueue("fact_pictures", payload, { runAt: new Date(Date.now() + 24 * 3_600_000) });
      return;
    }
    const found = process.env.OWLRND_FAKE_AI === "1" ? [] : await searchCommons(fact.pictureQuery ?? "");
    const candidates: (PictureCandidate & { file: (typeof found)[number] })[] = [];
    for (const file of found) {
      try {
        const { data, contentType } = await downloadCommons(file.cardUrl);
        if (!/^image\/(jpeg|png|gif|webp)$/.test(contentType)) continue;
        candidates.push({ title: file.title, image: data, mediaType: contentType as PictureCandidate["mediaType"], file });
      } catch {
        // One picture that won't download is just not a candidate.
      }
    }
    const choice = candidates.length
      ? await withAiContext({ purpose: "pick_fact_picture", holder: holderRef(learner.holder), studentId: learner.student.id }, () => ai().pickFactPicture(fact, candidates))
      : null;
    if (choice === null) return void (await done());
    const c = candidates[choice]!;
    const { key } = await fileStore().put(c.image, { contentType: c.mediaType, prefix: "fact-pictures" });
    await done({ kind: "photo", fileKey: key, contentType: c.mediaType, width: c.file.width, height: c.file.height, author: c.file.author, licence: c.file.licence, sourceUrl: c.file.pageUrl });
  } catch (err) {
    if (!ctx.isLastAttempt) throw err;
    console.warn(`[owlrnd facts] no picture for fact ${fact.id}`, err);
    await done();
  } finally {
    const [next] = await db.select({ id: trackFacts.id }).from(trackFacts).where(and(eq(trackFacts.trackId, trackId), isNull(trackFacts.pictureDoneAt))).limit(1);
    if (next && !(await trackJobPending("fact_pictures", trackId))) await enqueue("fact_pictures", { trackId });
  }
}

export type ShownFact = { id: string; topic: string; kind: string; when: string; title: string; body: string; picture: FactPicture | null; trackName: string; colorIndex: number };

/**
 * The fact to show while this exam is marked (owner, 2026-12-12; before, it came before the paper and was skipped),
 * or null. Once picked it belongs to the exam, so a reload shows the same one; a fact is never shown for another exam.
 * Only the learner's own exams, handed in; a new one is picked only just after handing in.
 */
export async function factForExam(studentId: string, examId: string, now = new Date()): Promise<ShownFact | null> {
  if (!rules.facts.enabled) return null;
  const [exam] = await db
    .select({ id: exams.id, trackId: exams.trackId, number: exams.number, status: exams.status, submittedAt: exams.submittedAt, testPrepId: exams.testPrepId, trackName: tracks.name, colorIndex: tracks.colorIndex })
    .from(exams)
    .innerJoin(tracks, eq(tracks.id, exams.trackId))
    .where(and(eq(exams.id, examId), eq(exams.studentId, studentId)));
  if (!exam || !(HANDED_IN as readonly string[]).includes(exam.status)) return null;
  const view = (f: typeof trackFacts.$inferSelect): ShownFact => ({
    id: f.id,
    topic: f.topic,
    kind: f.kind,
    when: f.when,
    title: f.title,
    body: f.body,
    picture: f.picture ?? null,
    trackName: exam.trackName ?? "",
    colorIndex: exam.colorIndex,
  });
  const [already] = await db.select().from(trackFacts).where(and(eq(trackFacts.shownExamId, examId), isNull(trackFacts.flaggedAt)));
  if (already) return view(already);
  // Coming back to an old exam's page later picks nothing.
  if (!exam.submittedAt || now.getTime() - exam.submittedAt.getTime() > rules.facts.pickWithinMinutes * 60_000) return null;

  const facts = await db.select().from(trackFacts).where(eq(trackFacts.trackId, exam.trackId));
  if (!facts.length) return null;
  const learner = await loadLearner(studentId);
  const tz = learner?.student.timeZone ?? "UTC";
  const shownToday = facts.some((f) => f.shownAt && todayIn(tz, f.shownAt) === todayIn(tz, now));
  if (!factDue({ number: exam.number, status: exam.status, testPrep: !!exam.testPrepId, shownToday })) return null;

  const paperTopics = await db
    .selectDistinct({ name: topics.name })
    .from(examQuestions)
    .innerJoin(questions, eq(questions.id, examQuestions.questionId))
    .innerJoin(topics, eq(topics.id, questions.topicId))
    .where(eq(examQuestions.examId, examId));
  const strengths = (await topicStrengths(studentId, [exam.trackId])).get(exam.trackId) ?? [];
  const order = { needs_work: 0, not_tested: 1, strong: 2 } as const;
  const weakest = [...strengths].sort((a, b) => order[a.strength] - order[b.strength]).map((t) => t.name);
  // Pictures still being found are left for later, unless nothing else is ready.
  const ready = facts.filter((f) => f.pictureDoneAt);
  const fact = pickFact(ready.length ? ready : facts, paperTopics.map((t) => t.name), weakest);
  if (!fact) return null;
  const [taken] = await db
    .update(trackFacts)
    .set({ shownAt: now, shownExamId: examId })
    .where(and(eq(trackFacts.id, fact.id), isNull(trackFacts.shownAt)))
    .returning();
  return taken ? view(taken) : null;
}

/** A fact's stored picture, for the learner it was shown to. */
export async function factPictureFile(actor: Actor, factId: string): Promise<{ data: Buffer; contentType: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(factId)) return null;
  const [f] = await db.select().from(trackFacts).where(eq(trackFacts.id, factId));
  if (!f || f.picture?.kind !== "photo") return null;
  if (!(await authorizeTrack(actor, "practise", f.trackId))) return null;
  return { data: await fileStore().get(f.picture.fileKey), contentType: f.picture.contentType };
}

/** "That doesn't look right": the fact is never shown again, and the owner is told (OWNER_EMAIL, and the logs). */
export async function flagFact(actor: Actor, factId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(factId)) return false;
  const [f] = await db.select().from(trackFacts).where(eq(trackFacts.id, factId));
  if (!f || !(await authorizeTrack(actor, "practise", f.trackId))) return false;
  await db.update(trackFacts).set({ flaggedAt: new Date() }).where(and(eq(trackFacts.id, factId), isNull(trackFacts.flaggedAt)));
  console.warn(`[owlrnd facts] fact ${factId} flagged: "${f.title}" (${f.when})`);
  const owner = env().OWNER_EMAIL;
  if (owner) {
    await emailSender()
      .send({
        to: owner,
        subject: `owlrnd: a fact from history was flagged`,
        text: [`A learner pressed "That doesn't look right" on this fact. It won't be shown again.`, ``, `${f.when}: ${f.title}`, f.body, ``, `Topic: ${f.topic}`, `Fact id: ${f.id}`].join("\n"),
      })
      .catch((err) => console.error("[owlrnd facts] owner notice failed", err));
  }
  return true;
}

/** For tests and the owner: facts flagged since a time. */
export async function flaggedFacts(since: Date) {
  return db.select().from(trackFacts).where(and(isNotNull(trackFacts.flaggedAt), gte(trackFacts.flaggedAt, since)));
}

