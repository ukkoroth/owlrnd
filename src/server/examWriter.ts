import "server-only";
import { holderRef } from "@/domain/accounts";
import { loadLearner } from "./learners";
import { learnerConsent } from "./consent";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { firstExamPlan, type PlanSlot, type WrittenQuestion } from "@/domain/examPlan";
import { planWithRevision } from "@/domain/examMix";
import { endGamePlan } from "@/domain/endGame";
import { formatClass } from "@/domain/identity";
import { rules } from "@/config/rules";
import { ai } from "./ai";
import { enqueue, poolJobPending } from "./jobs/queue";
import { examWriteBlocked, withAiContext } from "./ai/usage";
import { db } from "./db";
import { attachments, examQuestions, exams, flashcards, marks, questions, topics, trackMessages, tracks } from "./db/schema";
import type { JobContext } from "./jobs/worker";
import { topicStrengths } from "./progress";
import { queueVisuals, unskipVisuals } from "./visuals";
import { pickFromBank } from "@/domain/sampleBank";
import { awaitingRewording, canFill, needsTopUp, poolCandidates, shortfallPlan } from "@/domain/questionPool";
import { loadPool, writePool } from "./questionPool";
import { sampleTrack } from "@/content/samples";
import { assignAngles, assignAnglesFast, isAngle, wantsHarder, type Angle } from "@/domain/angles";
import { coverageOf } from "@/domain/goals";
import { checkpointDue, shortenPlan, writtenSlots, type LongQuestion, type WrittenSlot } from "@/domain/checkpoint";
import { learnExamPlan } from "@/domain/learnFirst";
import { askForLessons, gentleExamContext, learnExamContext } from "./learnFirst";
import { shortMarking, subjectStyleOf } from "@/domain/subjectStyle";

const RETRIES_PER_EXAM = 2;
const AVOID_LAST_EXAMS = 3; // rules §4: no identical question within 3 exams

/** The parent's messages and the text read from their attachments: the material questions are written from. */
export async function trackMaterial(trackId: string): Promise<string> {
  const msgs = await db.select().from(trackMessages).where(eq(trackMessages.trackId, trackId)).orderBy(asc(trackMessages.createdAt));
  // Update chats count once applied; an abandoned update chat's material is left out.
  const lastApplied = [...msgs].reverse().find((m) => m.kind === "extend" && m.update?.applied)?.createdAt;
  const parentMsgs = msgs.filter((m) => m.author === "parent" && (m.kind === "create" || (lastApplied && m.createdAt <= lastApplied)));
  const atts = parentMsgs.length
    ? await db
        .select()
        .from(attachments)
        .where(inArray(attachments.trackMessageId, parentMsgs.map((m) => m.id)))
        .orderBy(asc(attachments.createdAt))
    : [];
  const parts = parentMsgs.filter((m) => m.text).map((m) => `Parent: ${m.text}`);
  for (const a of atts) if (!a.unreadable && a.extractedText) parts.push(`[${a.label ?? a.originalName}]\n${a.extractedText}`);
  return parts.join("\n\n");
}

/**
 * The plan for the track's next exam (rules §4). The first exam covers every topic about evenly; later exams use
 * the 50 / 30 / 20 mix from the student's topic strength, with up to 2 reworded retries of recent misses on
 * needs-work topics. Also returns the prompts of the last 3 exams, which must not be repeated.
 */
export async function planNextExam(trackId: string, studentId: string, keyed: { key: string; id: string; name: string; revisionOnly?: boolean }[]) {
  const recentExams = await db
    .select({ id: exams.id, number: exams.number, status: exams.status })
    .from(exams)
    .where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId)))
    .orderBy(desc(exams.number))
    .limit(AVOID_LAST_EXAMS);
  const recentRows = recentExams.length
    ? await db
        .select({ examId: examQuestions.examId, prompt: questions.prompt })
        .from(examQuestions)
        .innerJoin(questions, eq(questions.id, examQuestions.questionId))
        .where(inArray(examQuestions.examId, recentExams.map((e) => e.id)))
    : [];
  const avoid = recentRows.map((r) => r.prompt);
  /** The same prompts per exam, newest exam first: a sample track picks the least recently used (domain/sampleBank). */
  const avoidByExam = recentExams.map((e) => recentRows.filter((r) => r.examId === e.id).map((r) => r.prompt));

  const [track] = await db.select({ goalCoverage: tracks.goalCoverage, name: tracks.name, subjectStyle: tracks.subjectStyle }).from(tracks).where(eq(tracks.id, trackId));
  const mastery = coverageOf(track ?? {}) === "all_mastered";
  // Faster mastery (owner, 2026-12-12): on a mastery track, exam 1 counts and required angles are asked hard.
  const fast = mastery && rules.mastery.fast.enabled;
  // A picture question adds nothing to a language paper (owner, 2026-12-26).
  const pictures = !track || subjectStyleOf(track) !== "language";
  const marked = recentExams.filter((e) => e.status === "marked");
  if (!marked.length) return { plan: withAngles(firstExamPlan(keyed.map((t) => t.key)), new Map(), 1, fast, pictures), avoid, avoidByExam, endGame: false, checkpoint: null, standing: new Map(keyed.map((t) => [t.id, { right: false, answered: 0 }])) };

  const strengths = (await topicStrengths(studentId, [trackId])).get(trackId) ?? [];
  // On a mastery track (owner, 2026-12-11), a strong topic not yet mastered is still being worked on: it is planned
  // with the topics still to do, not as a strong repeat.
  const planStrength = (s: (typeof strengths)[number] | undefined) => (!s ? "not_tested" : mastery && s.strength === "strong" && !s.mastered ? "not_tested" : s.strength);
  const mixTopics = keyed.map((t) => {
    const s = strengths.find((x) => x.id === t.id);
    return { key: t.key, name: t.name, strength: planStrength(s), answered: s?.answered ?? 0, revision: !!t.revisionOnly };
  });
  const doneByTopic = new Map(keyed.map((t) => [t.key, strengths.find((s) => s.id === t.id)?.done ?? new Set<Angle>()]));
  // Near the end of the track, a short end-game paper on the topics left (rules §4, owner 2026-12-02). Otherwise
  // earlier topics kept as revision get about 2 questions and the rest follow the usual mix (rules §3, §4).
  const nextNumber = (recentExams[0]?.number ?? 0) + 1;
  const endGame = endGamePlan(mixTopics.filter((t) => !t.revision), nextNumber);
  const plan: PlanSlot[] =
    endGame ??
    planWithRevision(
      mixTopics.filter((t) => !t.revision),
      mixTopics.filter((t) => t.revision),
    );

  // Reworded retries of questions missed in the last marked exam, on topics that still need work.
  const missed = await db
    .select({ prompt: questions.prompt, topicId: questions.topicId, type: questions.type, angle: questions.angle })
    .from(marks)
    .innerJoin(questions, eq(questions.id, marks.questionId))
    .where(and(eq(marks.examId, marked[0]!.id), eq(marks.verdict, "missed")));
  let retries = 0;
  for (const m of missed) {
    if (retries >= RETRIES_PER_EXAM) break;
    const key = keyed.find((t) => t.id === m.topicId)?.key;
    const topic = mixTopics.find((t) => t.key === key);
    if (!key || topic?.strength !== "needs_work" || topic.revision) continue;
    const slot = plan.find((s) => s.topicKey === key && s.type === m.type && !s.retryOf);
    if (slot) {
      slot.retryOf = m.prompt;
      slot.retryAngle = isAngle(m.angle) ? m.angle : null;
      retries++;
    }
  }
  const angled = withAngles(plan, doneByTopic, nextNumber, fast, pictures);

  // Checkpoints (owner, 2026-12-12): every few exams, fewer questions and two written answers on topics already tried.
  const cpTopics = keyed.map((t) => {
    const s = strengths.find((x) => x.id === t.id);
    return { key: t.key, strength: s?.strength ?? ("not_tested" as const), mastered: !!s?.mastered, tried: !!s && (s.strength !== "not_tested" || s.done.size > 0), revision: !!t.revisionOnly };
  });
  const slots = checkpointDue(nextNumber, cpTopics, !endGame) ? writtenSlots(cpTopics) : [];
  const checkpoint: { plan: PlanSlot[]; slots: WrittenSlot[] } | null = slots.length ? { plan: shortenPlan(angled), slots } : null;
  /** Per topic: whether it stands well, and how often it was asked. */
  const standing = new Map(mixTopics.map((t, i) => [keyed[i]!.id, { right: t.strength === "strong", answered: t.answered }]));
  return { plan: angled, avoid, avoidByExam, endGame: !!endGame, checkpoint, standing };
}

/**
 * Angles (owner, 2026-12-11; domain/angles.ts): each slot takes its topic's next angle, a required angle on a topic
 * already tried asks for a harder question, and multiple choice still comes first on the paper.
 */
function withAngles(plan: PlanSlot[], doneByTopic: Map<string, Set<Angle>>, examNumber: number, fast = false, allowPictures = true): PlanSlot[] {
  if (fast) assignAnglesFast(plan, doneByTopic, examNumber, undefined, allowPictures);
  else assignAngles(plan, doneByTopic, examNumber, allowPictures);
  for (const s of plan) if (wantsHarder(s.angle, doneByTopic.get(s.topicKey), fast)) s.minDifficulty = rules.mastery.minDifficulty;
  return plan.map((s, i) => ({ s, i })).sort((a, b) => Number(a.s.type !== "multiple_choice") - Number(b.s.type !== "multiple_choice") || a.i - b.i).map(({ s }) => s);
}

/** Job "write_exam": writes the track's next exam and stores it as a fixed paper (status "ready"). */
export async function writeExamJob(payload: unknown, ctx: JobContext) {
  const { trackId } = payload as { trackId: string };
  try {
    const [track] = await db.select().from(tracks).where(eq(tracks.id, trackId));
    if (!track || track.status === "draft" || track.status === "archived") return; // deleted, never created or archived: nothing to do
    // Never two open exams in a track (a resume and a marking can both ask for the next exam).
    const [open] = await db
      .select({ id: exams.id })
      .from(exams)
      .where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress"])));
    if (open) {
      await db.update(tracks).set({ nextExam: "ready", nextExamHold: null }).where(eq(tracks.id, trackId));
      return;
    }
    // Learn first (owner, 2026-12-30): once the basics are done, no exams until the chapter is taught in class.
    if (track.learnState === "basics_done") {
      await db.update(tracks).set({ nextExam: "none", nextExamHold: null }).where(eq(tracks.id, trackId));
      return;
    }
    const learn = track.learnState === "learning" ? await learnExamContext(track) : null;
    // The part's lessons come first; writing them asks for this exam again.
    if (track.learnState === "learning" && !learn) {
      await askForLessons(track);
      return;
    }
    const learner = await loadLearner(track.studentId);
    if (!learner) return;
    const { student, holder } = learner;
    // AI cost controls: over the holder's daily limit or allowance, or the monthly budget, try again later.
    // An under-18 learner waiting too long for consent (or in "block until consent") gets no new exams (M10).
    if (!(await learnerConsent(student)).practiseAllowed) {
      const retryAt = new Date(Date.now() + 6 * 60 * 60_000);
      await db.update(tracks).set({ nextExamHold: "consent" }).where(eq(tracks.id, trackId));
      await enqueue("write_exam", { trackId }, { runAt: retryAt });
      console.info(`[owlrnd consent] exam for track ${trackId} postponed until consent; retry ${retryAt.toISOString()}`);
      return;
    }
    const allTopics = await db.select().from(topics).where(eq(topics.trackId, trackId)).orderBy(asc(topics.position));
    // While learning, only what has been taught so far.
    const tps = learn ? allTopics.filter((t) => learn.topicIds.includes(t.id)) : allTopics;
    // No topics (the track was deleted meanwhile, or never got any): nothing to write.
    if (!tps.length) return;
    const keyed = tps.map((t, i) => ({ key: `T${i + 1}`, id: t.id, name: t.name, description: t.description, revisionOnly: t.revisionOnly }));
    const topicKeys = keyed.map((t) => t.key);
    const next = await planNextExam(trackId, track.studentId, keyed);
    const { avoid, avoidByExam } = next;
    // The first normal exams after lessons are gentler (owner, 2027-01-02).
    const gentle = learn ? null : await gentleExamContext(track);
    const endGame = !learn && !gentle && next.endGame;
    const keyOf = (id: string) => keyed.find((t) => t.id === id)!.key;
    const active = keyed.filter((t) => !t.revisionOnly);
    let plan = learn
      ? learnExamPlan(learn.fresh.map(keyOf), learn.earlier.map((e, i) => ({ ...e, key: keyOf(learn.earlierIds[i]!) })), learn.bridge, learn.total)
      : gentle
        ? learnExamPlan(active.filter((t) => gentle.fresh.includes(t.id)).map((t) => t.key), active.filter((t) => !gentle.fresh.includes(t.id)).map((t) => ({ key: t.key, ...next.standing.get(t.id)! })), true)
        : next.plan;

    /** AI cost controls before any AI call: over the holder's daily limit or allowance, or the monthly budget, try again later. */
    const holdIfBlocked = async () => {
      const blocked = await examWriteBlocked(holder);
      if (!blocked) return false;
      // Cards say why the exam isn't coming, instead of "being prepared" for hours.
      await db.update(tracks).set({ nextExamHold: blocked.reason }).where(eq(tracks.id, trackId));
      await enqueue("write_exam", { trackId }, { runAt: blocked.retryAt });
      console.info(`[owlrnd ai] exam for track ${trackId} postponed (${blocked.reason}) until ${blocked.retryAt.toISOString()}`);
      return true;
    };

    // A sample track's exams come from its stored bank: no AI, so no allowance, budget or daily limit applies.
    const sample = sampleTrack(track.sampleKey);
    const audience = student.type === "self_managed" ? ("learner" as const) : ("parent" as const);
    const level = student.type === "self_managed" ? `a learner preparing on their own for the exam in "${track.name ?? ""}"` : formatClass(student.className);
    let materialText: string | null = null;
    const material = async () => (materialText ??= `${learn ? `[Lessons the student has just had: ask only what these teach]\n${learn.taught}\n\n` : ""}${await trackMaterial(trackId)}`);

    // A checkpoint (owner, 2026-12-12): its written answers are written first. If the AI can't be used now or fails,
    // the paper is an ordinary one instead, so the learner is never kept waiting for it.
    let long: LongQuestion[] = [];
    if (next.checkpoint && !learn && !gentle && !sample && !(await examWriteBlocked(holder))) {
      try {
        const slots = next.checkpoint.slots;
        long = await withAiContext({ purpose: "write_exam", holder: holderRef(holder), studentId: student.id }, async () =>
          ai().writeLongQuestions({ audience, trackName: track.name ?? "", level, topics: keyed, focusNotes: track.focusNotes, material: await material(), slots, avoid, subjectStyle: subjectStyleOf(track) }),
        );
        plan = next.checkpoint.plan;
      } catch (err) {
        console.error(`[owlrnd checkpoint] written answers for track ${trackId} not written; an ordinary paper instead`, err);
        long = [];
      }
    }
    // Every other track (roadmap 23): exam 1 is written on its own, then exams are picked from the track's question
    // pool. Picking needs no AI, so it goes ahead even with the allowance used up; only writing more waits. The first
    // pool write waits until exam 1 has been taken and marked (here, when exam 2 is asked for), so a learner who never
    // comes back costs no more than before (measured 2026-11-18: a pool costs the same per question as a paper).
    // Learn first exams are written for the lessons just read, so they skip the pool too; so do the gentler ones after them.
    // A track set to "fresh" (owner, 2026-11-18) skips the pool: each exam is written by the AI as before.
    let fromPool: WrittenQuestion[] | null = null;
    let topUp = false;
    // A checkpoint is its written answers only (owner, 2026-12-12): nothing else to pick or write.
    const writtenOnly = long.length > 0 && !plan.length;
    if (writtenOnly) {
      fromPool = [];
    } else if (!sample && (learn || gentle || track.questionMode === "fresh")) {
      if (await holdIfBlocked()) return;
    } else if (!sample) {
      let { pool, recentGroups } = await loadPool(trackId);
      if (pool.length) {
        let candidates = poolCandidates(pool, recentGroups, topicKeys);
        // Short on a weak topic but with enough questions overall: make the exam now (the picker fills the gap from
        // other topics) and top up in the background. Writing first kept the learner waiting over a minute (2026-11-20).
        const fillable = canFill(plan, candidates, topicKeys);
        if (!fillable && candidates.length >= plan.length) topUp = true;
        else if (!fillable) {
          if (await holdIfBlocked()) return;
          // Only what this exam lacks, so the wait is short; the background top-up writes the rest.
          await writePool(trackId, shortfallPlan(plan, candidates, topicKeys));
          topUp = true;
          ({ pool, recentGroups } = await loadPool(trackId));
          candidates = poolCandidates(pool, recentGroups, topicKeys);
        }
        if (candidates.length < plan.length) throw new Error(`write_exam: the pool can't fill the exam for track ${trackId}`);
        fromPool = pickFromBank(plan, candidates, topicKeys, []);
        const picked = new Set(fromPool.map((q) => q.sourceId));
        topUp ||= needsTopUp(candidates.filter((c) => !picked.has(c.id)).length, awaitingRewording(pool).length);
        // Angles (owner, 2026-12-11): the pool lacked the planned angle for some slots, so write those next.
        topUp ||= plan.filter((s) => s.angle && !fromPool!.some((q) => q.topicKey === s.topicKey && q.angle === s.angle)).length >= 2;
      } else {
        // The track's first exam: written on its own, as before.
        if (await holdIfBlocked()) return;
      }
    }

    const written = sample
      ? pickFromBank(plan, sample.questions, topicKeys, avoidByExam)
      : fromPool
        ? fromPool
        : await (async () => {
          // Exams rarely repeat the wording of the track's flashcards (rules.flashcards.repeats).
          const deckFronts = (await db.select({ front: flashcards.front }).from(flashcards).where(eq(flashcards.trackId, trackId))).map((c) => c.front);
          return withAiContext({ purpose: "write_exam", holder: holderRef(holder), studentId: student.id }, async () =>
            ai().writeQuestions({
              trackName: track.name ?? "",
              subjectStyle: subjectStyleOf(track),
              // A child's class, or (self-managed) the exam they are preparing for, which the track's name and material give.
              audience,
              level,
              topics: keyed,
              focusNotes: track.focusNotes,
              material: await material(),
              plan,
              avoid,
              deckFronts,
            }),
          );
        })();
    if (!written.length && !writtenOnly) throw new Error(`write_exam: nothing written for track ${trackId}`);

    await db.transaction(async (tx) => {
      // Learn first may have been switched on or off meanwhile: this paper is then the wrong kind, so write another. And
      // never a second open exam, when two jobs wrote one at the same time.
      const [still] = await tx.select({ state: tracks.learnState, part: tracks.learnPart, round: tracks.learnRound, focus: tracks.learnFocus, type: tracks.trackType }).from(tracks).where(eq(tracks.id, trackId)).for("update");
      if (!still) return;
      const [already] = await tx.select({ id: exams.id }).from(exams).where(and(eq(exams.trackId, trackId), isNull(exams.testPrepId), inArray(exams.status, ["ready", "in_progress"]))).limit(1);
      if (already) return;
      if (still.state !== track.learnState || still.part !== track.learnPart || still.round !== track.learnRound || !still.focus !== !track.learnFocus || (learn && still.type !== track.trackType)) {
        await enqueue("write_exam", { trackId }, { tx });
        return;
      }
      // The next free number: test prep papers (owner, 2026-12-10) take numbers too.
      const [{ n } = { n: 0 }] = await tx.select({ n: sql<number>`coalesce(max(${exams.number}), 0)::int` }).from(exams).where(eq(exams.trackId, trackId));
      // Pool questions already have rows; the sample bank's and the AI's papers are saved now.
      const inserted = fromPool
        ? fromPool.map((q) => ({ id: q.sourceId! }))
        : await tx
        .insert(questions)
        .values(
          written.map((q) => ({
            trackId,
            topicId: keyed.find((t) => t.key === q.topicKey)!.id,
            type: q.type,
            prompt: q.prompt.trim(),
            options: q.type === "multiple_choice" ? q.options.map((o) => o.trim()) : [],
            correctOption: q.type === "multiple_choice" ? q.correctIndex : null,
            expectedAnswer: q.type === "short" ? q.expectedAnswer!.trim() : null,
            ...(q.type === "multiple_choice" ? { marks: rules.marks.multipleChoice } : shortMarking(q, keyed.find((t) => t.key === q.topicKey)!.id)),
            difficulty: q.difficulty,
            explanation: q.explanation.trim(),
            angle: q.angle ?? null,
            figure: q.figure ?? null,
          })),
        )
        .returning({ id: questions.id });
      // A checkpoint's written answers come last on the paper (Section C), and are never drawn as pictures.
      const longRows = long.length
        ? await tx
            .insert(questions)
            .values(
              long.map((q) => ({
                trackId,
                topicId: keyed.find((t) => t.key === q.topicKeys[0])!.id,
                type: "long" as const,
                prompt: q.prompt.trim(),
                options: [],
                correctOption: null,
                expectedAnswer: q.modelAnswer.trim(),
                marks: rules.checkpoint.marks,
                difficulty: q.difficulty,
                explanation: q.explanation.trim(),
                angle: "explain" as const,
                markingPoints: q.markingPoints.map((p) => ({ text: p.text.trim(), topicId: keyed.find((t) => t.key === p.topicKey)!.id })),
                visualDrawnAt: new Date(),
              })),
            )
            .returning({ id: questions.id })
        : [];
      const [exam] = await tx.insert(exams).values({ studentId: track.studentId, trackId, number: n + 1, status: "ready", endGame, checkpoint: longRows.length > 0, learnPart: learn ? (track.learnFocus ? 1 : track.learnPart) : null, learnRound: learn && track.learnFocus ? track.learnRound : 0, learnBridge: !!learn?.bridge }).returning();
      await tx.insert(examQuestions).values([...inserted, ...longRows].map((q, i) => ({ examId: exam!.id, questionId: q.id, position: i + 1 })));
      // Pictures for the paper's questions (shown under wrong answers once marked); old pool questions are drawn now.
      if (!sample) {
        await unskipVisuals("questions", inserted.map((q) => q.id), tx);
        await queueVisuals(trackId, tx);
      }
      await tx.update(tracks).set({ nextExam: "ready", nextExamHold: null }).where(eq(tracks.id, trackId));
      // One top-up at a time per track: several at once each saw the same misses and reworded them again (2026-11-24).
      if (topUp && !(await poolJobPending(trackId, tx))) await enqueue("write_pool", { trackId }, { tx });
    });
  } catch (err) {
    if (ctx.isLastAttempt) await db.update(tracks).set({ nextExam: "failed", nextExamHold: null }).where(eq(tracks.id, trackId));
    throw err;
  }
}
