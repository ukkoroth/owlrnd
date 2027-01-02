import "server-only";
import type { WrittenQuestion } from "@/domain/examPlan";
import { defaultGoal, goalLabel, type TrackPreview } from "@/domain/tracks";
import type { TrackChatOutput } from "./schemas";
import type { TrackChatInput } from "./trackChat";
import type { WriteQuestionsInput } from "./writeQuestions";
import type { WriteFlashcardsInput } from "./writeFlashcards";
import type { WrittenCard } from "@/domain/flashcards";
import type { AnswerToMark, MarkedAnswer } from "./markAnswers";
import type { TrackUpdateInput } from "./trackUpdate";
import type { TrackUpdateOutput } from "./schemas";
import type { DrawVisualsInput, DrawnVisuals } from "./drawVisuals";
import type { FindMissingPieceInput, FoundMissingPiece, WritePieceLessonInput, WrittenPieceLesson } from "./findMissingPiece";
import { sampleCovers } from "@/content/covers/samples";
import type { DrawCoverInput } from "./drawCover";
import type { Cover } from "@/domain/trackCover";
import { sampleVisuals } from "@/content/visuals/samples";
import { rules } from "@/config/rules";
import type { TestSheet } from "@/domain/testPrep";
import type { WriteTestSheetInput } from "./writeTestSheet";
import type { RecheckVerdict } from "@/domain/recheck";
import type { RecheckMarkInput } from "./recheckMark";
import type { WriteLessonsInput, WrittenLesson } from "./writeLessons";
import type { WriteRecallInput, WrittenRecall } from "./writeRecall";
import type { Fact, WriteFactsInput } from "./writeFacts";
import type { LongQuestion } from "@/domain/checkpoint";
import type { LongAnswerToMark, MarkedLongAnswer, WriteLongQuestionsInput } from "./checkpoint";

/**
 * Deterministic stand-in for Claude, used when OWLRND_FAKE_AI=1 (automated tests). It reads simple cues from the
 * parent's text — "Subject ... Chapter N: a, b and c", "goal X / 10 in N", "on YYYY-MM-DD" — and returns the same
 * shapes as the real calls.
 */
export async function fakeTrackChat(input: TrackChatInput): Promise<TrackChatOutput> {
  const parentTexts = [...input.history.filter((m) => m.author === "parent").map((m) => m.text), input.message];
  const all = parentTexts.join(" \n ");
  const p: TrackPreview = { ...input.preview, topics: [...input.preview.topics] };

  const subject = all.match(/\b(Physics|Maths|Chemistry|Biology|History|Geography|English)\b/i)?.[1];
  const chapter = all.match(/Chapter\s*\d*\s*:?\s*([^.\n]+)/i)?.[1]?.trim();
  if (!p.name && subject) p.name = `${subject[0]!.toUpperCase()}${subject.slice(1).toLowerCase()}: ${chapter ? titleCase(chapter.split(/,| and /)[0]!) : "Practice"}`;
  if (!p.topics.length && chapter) {
    p.topics = chapter
      .split(/,|\band\b/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((name) => ({ name: name[0]!.toUpperCase() + name.slice(1), description: `Questions on ${name}.` }));
  }
  const goal = input.message.match(/goal\s*(?:to\s*)?(\d{1,2})\s*\/\s*10\D+(\d{1,2})/i);
  if (goal) p.goal = { threshold: Number(goal[1]), runLength: Number(goal[2]) };
  else if (!p.goal && p.name) p.goal = defaultGoal();
  const date = all.match(/\bon (\d{4}-\d{2}-\d{2})\b/)?.[1];
  if (date) {
    p.testDate = date;
    p.testLabel = /unit test/i.test(all) ? "unit test" : "test";
  }

  const fresh = input.attachments.filter((a) => a.kind === "new");
  const extracted = fresh.map((a, i) => ({ attachment: i + 1, label: `Page ${141 + i}`, readable: true, text: `Study notes from ${a.label}.` }));

  const turns = parentTexts.length;
  const ready = turns >= 2 && !!p.name && p.topics.length > 0 && !!p.goal;
  let reply: string;
  if (!p.name) reply = "Tell me the subject and the chapter, and attach the textbook pages if you have them.";
  else if (ready) reply = `Agreed: "${p.name}" with the goal ${goalLabel(p.goal!)}. Press Create track when you are happy.`;
  else
    reply = `I can create a track called "${p.name}" covering ${p.topics.map((t) => t.name).join(", ")}. I suggest the goal ${goalLabel(p.goal ?? defaultGoal())}. Should I change anything?`;
  // Owner, 2026-12-11: a parent who says they sent only the exercise pages gets the missing-pages warning.
  const materialWarning = /exercise pages only|only the exercise/i.test(all) ? "These look like the exercise pages only. The chapter's explanation pages seem to be missing; please add photos of them." : (p.materialWarning ?? null);
  return { reply, extracted, preview: { ...p, materialWarning }, ready };
}

let bankWrites = 0;

export async function fakeWriteQuestions(input: WriteQuestionsInput): Promise<WrittenQuestion[]> {
  // A different "edition" per exam so prompts never repeat the recent ones (rules §4). Pool writes (roadmap 23) get
  // their own numbered edition, and a retry slot is a visibly new wording of the missed question.
  const edition = input.bank ? ` [pool ${++bankWrites}]` : input.avoid.length ? ` [${input.avoid.length / input.plan.length + 1}]` : "";
  return input.plan.map((slot, i) => {
    const topic = input.topics.find((t) => t.key === slot.topicKey)!;
    return slot.type === "multiple_choice"
      ? {
          topicKey: slot.topicKey,
          type: "multiple_choice",
          prompt: slot.retryOf ? `In other words: ${slot.retryOf}${edition}` : `Question ${i + 1} about ${topic.name}: which statement is correct?${edition}`,
          options: [`Correct fact about ${topic.name}`, "A common mistake", "Another mistake", "An unrelated statement"],
          correctIndex: 0,
          expectedAnswer: null,
          explanation: `This is the key fact about ${topic.name}.`,
          difficulty: slot.easier ? 1 : Math.max(2, slot.minDifficulty ?? 0),
          howItWorks: slot.explain ? `How ${topic.name} works: the key fact, and a tiny example.` : null,
          angle: slot.angle ?? null,
          figure: slot.angle === "picture" ? sampleVisuals[0]!.scene : null,
        }
      : {
          topicKey: slot.topicKey,
          type: "short",
          // A recall question must not hold its answer (domain/examPlan.giveaway).
          prompt: slot.retryOf ? `In other words: ${slot.retryOf}${edition}` : slot.angle === "recall" ? `Question ${i + 1}: recall a key fact about ${topic.name}.${edition}` : `Question ${i + 1}: name one idea from ${topic.name}.${edition}`,
          options: [],
          correctIndex: null,
          expectedAnswer: `An idea from ${topic.name}`,
          explanation: `Any key idea from ${topic.name}.`,
          difficulty: slot.easier ? 1 : Math.max(2, slot.minDifficulty ?? 0),
          howItWorks: slot.explain ? `How ${topic.name} works: the key idea, and a tiny example.` : null,
          angle: slot.angle ?? null,
          figure: null,
        };
  });
}

function titleCase(s: string) {
  return s.trim().replace(/^\w/, (c) => c.toUpperCase());
}

/** Fake marking: right if the answer contains the expected answer's longest word. */
/**
 * Reads the note: "fault" → a faulty question, "parts" → the first of three parts was right (or one more marking point),
 * "crash" → an error, anything else → the mark stays.
 */
export async function fakeRecheckMark(i: RecheckMarkInput): Promise<RecheckVerdict> {
  const note = (i.note ?? "").toLowerCase();
  if (note.includes("crash")) throw new Error("fake recheck failure");
  if (note.includes("fault")) return { situation: "faulty_question", fullMarks: true, pointsMet: null, parts: null, message: "The question didn't give the limit it depends on, so your answer is fair too." };
  if (note.includes("parts"))
    return {
      situation: "partly_right",
      fullMarks: false,
      pointsMet: i.points ? i.points.map((p, n) => p.met || n === i.points!.findIndex((x) => !x.met)) : null,
      parts: i.points ? null : [{ text: "the first thing", met: true }, { text: "the second thing", met: true }, { text: "the third thing", met: false }],
      message: "Two of the three things were right. The third was missing.",
    };
  return { situation: "stays", fullMarks: false, pointsMet: null, parts: null, message: "The answer the question asks for is different." };
}

export async function fakeMarkAnswers(answers: AnswerToMark[]): Promise<MarkedAnswer[]> {
  const has = (given: string, expected: string) => {
    const key = expected.toLowerCase().split(/\W+/).sort((x, y) => y.length - x.length)[0] ?? "";
    return !!key && given.toLowerCase().includes(key);
  };
  return answers.map((a) => {
    if (a.style === "humanities") {
      // A mark per part; "in other words" in the answer stands for an idea the textbook words differently.
      const partsMet = a.parts && a.parts.length >= 2 ? a.parts.map((p) => has(a.given, p)) : null;
      const otherWords = a.given.toLowerCase().includes("in other words");
      const correct = partsMet ? partsMet.every(Boolean) : otherWords || has(a.given, a.expected);
      const credited = partsMet ? partsMet.some(Boolean) : correct;
      return {
        key: a.key,
        correct,
        reason: correct ? "" : `The answer is ${a.expected}.`,
        partsMet,
        partsFound: null,
        textbookNote: credited && otherWords ? `As per the textbook: ${a.expected.trim().replace(/\.$/, "")}. Write it this way in your exam.` : null,
      };
    }
    if (a.style === "language") {
      // Right when the expected words are there; "slip" in the answer stands for a spelling slip that costs nothing.
      const partsMet = a.parts && a.parts.length >= 2 ? a.parts.map((p) => a.given.includes(p)) : null;
      const correct = partsMet ? partsMet.every(Boolean) : a.given.includes(a.expected);
      const credited = partsMet ? partsMet.some(Boolean) : correct;
      return { key: a.key, correct, reason: correct ? "" : `The answer is ${a.expected}.`, partsMet, partsFound: null, textbookNote: credited && a.given.includes("slip") ? `Correct form: ${a.expected}` : null };
    }
    const correct = has(a.given, a.expected);
    return { key: a.key, correct, reason: correct ? "" : `The answer is ${a.expected}.` };
  });
}

/**
 * Fake update chat. Reads "Chapter N: a, b and c" for new topics and "goal X / 10 in N" for a goal change.
 * Ready once the parent has replied to a proposal.
 */
export async function fakeTrackUpdate(input: TrackUpdateInput): Promise<TrackUpdateOutput> {
  const parentTexts = [...input.history.filter((m) => m.author === "parent").map((m) => m.text), input.message];
  const all = parentTexts.join(" \n ");
  const u = { ...input.update, newTopics: [...input.update.newTopics] };
  const chapter = all.match(/Chapter\s*\d*\s*:?\s*([^.\n]+)/i)?.[1]?.trim();
  if (!u.newTopics.length && chapter) {
    u.newTopics = chapter
      .split(/,|\band\b/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((name) => ({ name: name[0]!.toUpperCase() + name.slice(1), description: `Questions on ${name}.` }));
  }
  const goal = input.message.match(/goal\s*(?:to\s*)?(\d{1,2})\s*\/\s*10\D+(\d{1,2})/i);
  if (goal) u.goal = { threshold: Number(goal[1]), runLength: Number(goal[2]) };
  else if (input.mode === "restart" && !u.goal) u.goal = defaultGoal();
  const fresh = input.attachments.filter((a) => a.kind === "new");
  const extracted = fresh.map((_, i) => ({ attachment: i + 1, label: `Page ${158 + i}`, readable: true, text: "Study notes." }));
  const ready = parentTexts.length >= 2;
  const topics = u.newTopics.map((t) => t.name).join(", ") || "no new topics";
  const goalLine = u.goal ? `the new goal ${goalLabel(u.goal)}; progress starts again at 0` : `the goal stays ${goalLabel(input.track.goal)} with progress ${input.track.goalProgress} of ${input.track.goal.runLength}`;
  const reply = ready
    ? `Agreed. ${input.mode === "restart" ? 'Press "Start the track again".' : 'Press "Apply changes".'}`
    : `I would add ${topics}${input.mode === "restart" ? ", keep the earlier topics as revision" : " from the next exam"}, with ${goalLine}. Shall I go ahead?`;
  return { reply, extracted, update: u, ready };
}

/** Deterministic flashcards: the counts asked for, and one card per missed question. */
export async function fakeWriteFlashcards(input: WriteFlashcardsInput): Promise<WrittenCard[]> {
  const known = new Set(input.knownFronts.map((f) => f.toLowerCase()));
  const cards: WrittenCard[] = [];
  for (const p of input.plan) {
    const name = input.topics.find((t) => t.key === p.topicKey)?.name ?? p.topicKey;
    for (let i = 1, made = 0; made < p.count; i++) {
      const front = `${name}: key idea ${i}?`;
      if (known.has(front.toLowerCase())) continue;
      known.add(front.toLowerCase());
      cards.push({ topicKey: p.topicKey, front, answer: `Answer ${i} on ${name}`, explanation: `Why ${i}: it follows from ${name}.`, missedKey: null });
      made++;
    }
  }
  for (const m of input.missed) {
    cards.push({ topicKey: m.topicKey, front: `In other words: ${m.question}`.slice(0, 200), answer: m.expected.slice(0, 120) || "See the explanation", explanation: (m.explanation || "From your exam.").slice(0, 300), missedKey: m.key });
  }
  return cards;
}

/** A picture for items mentioning an angle or a mirror (the sample scene), none for the rest. */
export async function fakeDrawVisuals(input: DrawVisualsInput): Promise<DrawnVisuals> {
  return new Map(input.items.map((i) => [i.key, /angle|mirror|°/i.test(`${i.prompt} ${i.answer}`) ? sampleVisuals[0]!.scene : null]));
}

/**
 * The missing piece: the misses are "repeated" when at least two answers from different exams are the same wrong
 * answer (ignoring case), like "principle axis" twice. That answer becomes the mistake.
 */
export async function fakeFindMissingPiece(input: FindMissingPieceInput): Promise<FoundMissingPiece> {
  const norm = (t: string) => t.trim().toLowerCase();
  for (const m of input.misses) {
    if (!m.given.trim()) continue;
    const same = input.misses.filter((x) => norm(x.given) === norm(m.given));
    if (new Set(same.map((x) => x.exam)).size >= 2) {
      return {
        repeated: true,
        mistake: `Answers "${m.given.trim()}" when the question asks for "${m.expected}".`,
        idea: `${input.topic.name}: ${m.expected}.`,
        askParent: `What is the difference between "${m.given.trim()}" and "${m.expected}"?`,
        evidenceKeys: same.map((x) => x.key),
      };
    }
  }
  return { repeated: false };
}

/** The missing piece's lesson: four checks of three questions; the right option is always the first. */
export async function fakeWritePieceLesson(input: WritePieceLessonInput): Promise<WrittenPieceLesson> {
  const t = input.topic.name;
  return {
    cardNote: `${input.mistake} Fix it first.`,
    title: input.idea,
    lead: `Here is the idea behind ${t}.`,
    points: [`The first point about ${t}.`, `The second point about ${t}.`, `The third point about ${t}.`],
    fixes: input.misses.map((m) => ({ key: m.key, fix: `The answer was ${m.expected}.` })),
    keyIdea: { title: `The key idea of ${t}.`, lead: "Step through the picture.", picture: `A diagram showing the angle in ${t}.` },
    checks: [1, 2, 3, 4].map((c) => ({
      about: `Part ${c}`,
      variants: [1, 2, 3].map((v) => ({
        question: `Check ${c}, question ${v} on ${t}?`,
        options: [`Right ${c}.${v}`, `Wrong A ${c}.${v}`, `Wrong B ${c}.${v}`, `Wrong C ${c}.${v}`],
        answer: 0,
        why: ["Right.", "Mixes it up.", "Mixes it up.", "Mixes it up."],
      })),
    })),
  };
}

export async function fakeWriteTestSheet(input: WriteTestSheetInput): Promise<TestSheet> {
  const topics = [...new Set(input.misses.map((m) => m.topic))];
  const names = topics.length ? topics : input.topics.map((t) => t.name);
  return {
    intro: `The points you most often got wrong in ${input.trackName}. Read them once the evening before your test.`,
    points: Array.from({ length: Math.max(rules.testPrep.sheet.minPoints, Math.min(names.length, rules.testPrep.sheet.maxPoints)) }, (_, i) => ({
      topic: names[i % names.length]!,
      headline: `Point ${i + 1} on ${names[i % names.length]}`,
      mistake: "You mix up the two cases.",
      rightWay: "Check which case the question asks for first.",
      example: "For example: 2 + 2 = 4.",
    })),
  };
}

/**
 * Facts from history (owner, 2026-12-11). Only for a track whose name contains "(facts)", so the other end-to-end
 * tests keep opening their papers straight away.
 */
export async function fakeWriteFacts(input: WriteFactsInput): Promise<Fact[]> {
  if (!input.trackName.includes("(facts)")) return [];
  return input.topics.slice(0, input.count).map((t, i) => ({
    topic: t.name,
    kind: "Who figured it out",
    when: `${1600 + i * 10} · London, England`,
    title: `The story behind ${t.name}`,
    body: `Long ago, someone first worked out ${t.name}. Today it is in your exam.`,
    pictureQuery: null,
    scene: null,
  }));
}

export async function fakePickFactPicture(): Promise<number | null> {
  return null;
}

/**
 * Fake written questions (checkpoints): one per slot, three points over its topics. The edition number keeps prompts
 * from repeating.
 */
let longWrites = 0;
export async function fakeWriteLongQuestions(input: WriteLongQuestionsInput): Promise<LongQuestion[]> {
  longWrites++;
  return input.slots.map((s, i) => {
    const [a, b] = s.topicKeys.map((k) => input.topics.find((t) => t.key === k)!.name);
    return {
      topicKeys: s.topicKeys,
      prompt: `Written question ${i + 1}: explain how ${a} and ${b} connect, with an example. Show your working. [${longWrites}]`,
      markingPoints: [
        { text: `States the key idea of ${a}`, topicKey: s.topicKeys[0]! },
        { text: `States the key idea of ${b}`, topicKey: s.topicKeys[1]! },
        { text: `Works an example that uses both`, topicKey: s.topicKeys[0]! },
      ],
      modelAnswer: `${a} and ${b} work together: a worked example.`,
      explanation: `Checks ${a} and ${b} together.`,
      difficulty: 3,
    };
  });
}

/** Fake marking of written answers: photos meet every point; typed text meets "point N" when it says so, or all with "all points". */
export async function fakeMarkLongAnswers(answers: LongAnswerToMark[]): Promise<MarkedLongAnswer[]> {
  return answers.map((a) => {
    const t = a.text.toLowerCase();
    const pointsMet = a.points.map((_, i) => a.photos.length > 0 || t.includes("all points") || t.includes(`point ${i + 1}`));
    return {
      key: a.key,
      pointsMet,
      readFromPhoto: a.photos.length ? `Working read from ${a.photos.length} photo${a.photos.length === 1 ? "" : "s"}.` : null,
      feedback: pointsMet.every(Boolean) ? "" : "You explained part of it; add the missing steps.",
    };
  });
}

/** Learn first: a lesson per topic; the right option of every check is the first. */
export async function fakeWriteLessons(input: WriteLessonsInput): Promise<WrittenLesson[]> {
  return input.topics.map((t) => {
    const q = (n: number, kind: string) => ({
      question: `${kind} ${n} on ${t.name}?`,
      options: [`Right ${n}`, `Wrong A ${n}`, `Wrong B ${n}`, `Wrong C ${n}`],
      answer: 0,
      why: ["That's it.", "Mixes it up.", "Mixes it up.", "Mixes it up."],
    });
    return {
      topicKey: t.key,
      picture: `A diagram of ${t.name}.`,
      lesson: {
        idea: `The main idea of ${t.name}.`,
        explain: [input.practised ? `You have met ${t.name} before: ${input.practised.find((p) => p.key === t.key)?.mistakes.length ?? 0} slips to put right.` : `${t.name} starts from one simple fact.`, "Everything else follows from it."],
        example: `You meet ${t.name} at home every day.`,
        remember: ["The first thing.", "The second thing.", "The third thing."],
        simpler: `Put more simply, ${t.name} is like sharing sweets.`,
        checks: [1, 2].map((n) => ({ about: `Part ${n}`, first: q(n, "Check"), retry: q(n, "Another check") })),
      },
    };
  });
}

/** "Recall N on <topic>?", answered by "answer N". */
export async function fakeWriteRecall(input: WriteRecallInput): Promise<WrittenRecall[]> {
  return input.lessons.map((l) => ({ topicKey: l.key, facts: [1, 2].map((n) => ({ question: `Recall ${n} on ${l.topic}?`, answer: `answer ${n}` })) }));
}

/** The hand-made drawings in turn, by the length of the name; "no drawing" in the name gets none. */
export async function fakeDrawCover(input: DrawCoverInput): Promise<Cover | null> {
  if (/no drawing/i.test(input.trackName)) return null;
  return sampleCovers[input.trackName.length % sampleCovers.length]!.cover;
}
