import { z } from "zod";
import { RECHECK_SITUATIONS } from "@/domain/recheck";

// Structured-output schemas. Kept to plain types (no min/max), because ranges are enforced by the app afterwards
// (src/domain/tracks.ts, src/domain/examPlan.ts), which also keeps the JSON schema simple for structured outputs.

export const previewSchema = z.object({
  name: z.string().nullable().describe('Track name, "Subject: Chapter or test", e.g. "Physics: Current electricity". Null until known.'),
  topics: z.array(z.object({ name: z.string(), description: z.string().describe("One line.") })),
  testDate: z.string().nullable().describe("YYYY-MM-DD, only if the parent gave a date. Otherwise null."),
  testLabel: z.string().nullable().describe('What the test is called, e.g. "unit test". Null if none.'),
  goal: z.object({ threshold: z.number().int(), runLength: z.number().int() }).nullable(),
  focusNotes: z.string().nullable().describe("Agreed preferences for the questions, in one or two sentences. Null if none."),
  materialWarning: z
    .string()
    .nullable()
    .optional()
    .describe("When the uploaded pages look incomplete for the chapter: one or two plain sentences saying which kinds of pages seem missing. Null when the material looks complete, or when nothing is uploaded yet."),
  subjectStyle: z
    .enum(["science", "humanities", "language"])
    .nullable()
    .optional()
    .describe('"humanities" for geography, history, civics, economics, social studies and the like; "language" for a second language such as Hindi, Sanskrit, Marathi or French; "science" for sciences, maths and English. Null until the subject is known.'),
});

export const trackChatSchema = z.object({
  reply: z.string().describe("Your message to the parent."),
  extracted: z
    .array(
      z.object({
        attachment: z.number().int().describe("1-based number of the new attachment."),
        label: z.string().nullable().describe('Short label such as "Page 142" or "Syllabus", if visible.'),
        readable: z.boolean(),
        text: z.string().describe("The study content of the attachment, transcribed. Empty if unreadable."),
      }),
    )
    .describe("One entry per NEW attachment in this turn."),
  preview: previewSchema,
  ready: z.boolean().describe("True only when the parent has seen and agreed to the name, topics and goal."),
});
export type TrackChatOutput = z.infer<typeof trackChatSchema>;

export const writtenExamSchema = z.object({
  questions: z.array(
    z.object({
      topicKey: z.string(),
      type: z.enum(["multiple_choice", "short"]),
      prompt: z.string(),
      options: z.array(z.string()).describe("Exactly 4 for multiple choice; empty for short answers."),
      correctIndex: z.number().int().nullable().describe("0-3 for multiple choice; null for short answers."),
      expectedAnswer: z.string().nullable().describe("Short answers: a word or one sentence. Null for multiple choice."),
      explanation: z.string().describe("One line shown on the marked paper."),
      difficulty: z.number().int().describe("1 (easy) to 5 (hard), for this class level."),
      howItWorks: z.string().nullable().optional().describe('Only for a plan line marked "explain": the idea in 2-3 short lines and a tiny worked example. Null otherwise.'),
      figure: z.string().nullable().optional().describe('Only for a plan line with the "picture" angle: the figure shown in the question, as scene JSON text. Null otherwise.'),
      parts: z
        .array(z.string())
        .nullable()
        .optional()
        .describe("Only when the paper's rules ask for parts: a short answer asking for several things lists the expected answer for each part, one mark each. Null otherwise."),
    }),
  ),
});
export type WrittenExamOutput = z.infer<typeof writtenExamSchema>;

export const markedAnswersSchema = z.object({
  results: z.array(
    z.object({
      key: z.string().describe("The answer key, e.g. A1."),
      correct: z.boolean(),
      reason: z.string().describe("If wrong: one short, kind sentence to the student saying what was missed. If right: empty."),
      parts: z.array(z.string()).nullable().optional().describe("Humanities and languages, only when the answer came with no parts: the separate things the question asks for, one per part, or null if it asks for one thing."),
      partsMet: z.array(z.boolean()).nullable().optional().describe("Humanities and languages: one per part, in order, true if the answer gives it. Null for an answer with one part."),
      textbookNote: z.string().nullable().optional().describe('Humanities: when you gave marks for an idea worded differently from the expected (textbook) answer, or for a valid point the textbook doesn\'t give, one line: "As per the textbook: …" Languages: "Correct form: …" as your instructions say. Null otherwise.'),
    }),
  ),
});
export const recheckedMarkSchema = z.object({
  situation: z.enum(RECHECK_SITUATIONS).describe("Which of the listed situations this is."),
  fullMarks: z.boolean().describe("True when the whole answer deserves full marks."),
  pointsMet: z.array(z.boolean()).nullable().describe("When <points> are given: one entry per point, in order, true if the answer gives it. Null when none are given."),
  parts: z.array(z.object({ text: z.string().describe("What this part asks for, with its right answer."), met: z.boolean() })).nullable().describe("Only for a short answer with no <points> whose question asked for several things: those things, each met or not. Null otherwise."),
  message: z.string().describe("One or two short, kind sentences to the student."),
});

export type MarkedAnswersOutput = z.infer<typeof markedAnswersSchema>;

export const trackUpdateSchema = z.object({
  reply: z.string().describe("Your message to the parent."),
  extracted: z
    .array(
      z.object({
        attachment: z.number().int(),
        label: z.string().nullable(),
        readable: z.boolean(),
        text: z.string(),
      }),
    )
    .describe("One entry per NEW attachment in this turn."),
  update: z.object({
    newTopics: z.array(z.object({ name: z.string(), description: z.string() })).describe("Topics to add. Never repeat the track's current topics."),
    goal: z.object({ threshold: z.number().int(), runLength: z.number().int() }).nullable().describe("The new goal, or null to keep the current goal."),
    testDate: z.string().nullable().describe("YYYY-MM-DD if the parent gave a new test date, else null."),
    testLabel: z.string().nullable(),
  }),
  ready: z.boolean().describe("True only when the parent has seen the proposed change and agreed to it."),
});
export type TrackUpdateOutput = z.infer<typeof trackUpdateSchema>;

/** 0.3 Flashcards: the cards written for a track's deck. */
export const flashcardsSchema = z.object({
  cards: z.array(
    z.object({
      topicKey: z.string(),
      front: z.string().describe("A question or term, one or two lines."),
      answer: z.string().describe("A word, a number with its unit, or one short sentence."),
      explanation: z.string().describe("One or two sentences on why, shown with the answer."),
      missedKey: z.string().nullable().describe("For a card made from a missed exam question: its key (e.g. M1). Otherwise null."),
    }),
  ),
});
export type FlashcardsOutput = z.infer<typeof flashcardsSchema>;

/** Pictures for questions and cards (docs/07-ai.md §8). Each scene is JSON text, checked by domain/visualScene.ts. */
export const drawVisualsSchema = z.object({
  pictures: z.array(
    z.object({
      key: z.string().describe("The item's key, e.g. Q1 or C1."),
      scene: z.string().nullable().describe("The scene as JSON text, or null when a picture would not make the idea clearer."),
    }),
  ),
});
export type DrawVisualsOutput = z.infer<typeof drawVisualsSchema>;

export const missingPieceSchema = z.object({
  repeated: z.boolean().describe("True only if at least two of the misses, from different exams, show the same mistake or misunderstanding."),
  mistake: z
    .string()
    .describe('If repeated: one sentence about the learner, naming the mistake plainly, e.g. "Gives the focal length when the question asks for the radius of curvature." Otherwise empty.'),
  idea: z.string().describe('If repeated: the right idea in one sentence, e.g. "The bright sun spot is at F, and C is twice as far: R = 2 × f." Otherwise empty.'),
  askParent: z.string().describe("If repeated: one short question a parent could ask to talk the idea through. Otherwise empty."),
  evidenceKeys: z.array(z.string()).describe("If repeated: the keys of the misses that show this mistake, most telling first. Otherwise empty."),
});
export type MissingPieceOutput = z.infer<typeof missingPieceSchema>;

const checkQuestion = z.object({
  question: z.string(),
  options: z.array(z.string()).describe("Exactly 4 options."),
  answer: z.number().int().describe("Index of the right option, 0–3."),
  why: z.array(z.string()).describe("Exactly 4 short reasons, one per option: why it's right, or what that wrong option mixes up."),
});
export const pieceLessonSchema = z.object({
  cardNote: z.string().describe("One or two sentences to the student for their track card: the slip, named plainly and kindly."),
  title: z.string().describe("Step 1 headline: the idea to fix, in one sentence."),
  lead: z.string().describe("One or two sentences under the headline."),
  points: z.array(z.string()).describe("Exactly 3 short points that explain the idea."),
  fixes: z.array(z.object({ key: z.string(), fix: z.string() })).describe("For each miss key given: one short line on what went wrong in that answer."),
  keyIdea: z.object({
    title: z.string().describe("Step 2 headline: the key idea in one sentence."),
    lead: z.string().describe("One or two sentences under it."),
    picture: z.string().describe("If a picture would make the key idea clearly easier to see (geometry, diagrams, positions, motion, processes in stages, comparisons, timelines): one or two sentences saying what it should show. Otherwise empty."),
  }),
  checks: z
    .array(z.object({ about: z.string().describe("2–4 words: the part of the idea this checks."), variants: z.array(checkQuestion).describe("Exactly 3 different questions on this same part.") }))
    .describe("Exactly 4 checks, each on a different part of the idea."),
});
export type PieceLessonOutput = z.infer<typeof pieceLessonSchema>;

/** Learn first (owner, 2026-12-30): one short lesson per topic of a part. */
export const topicLessonsSchema = z.object({
  lessons: z.array(
    z.object({
      topicKey: z.string().describe("The topic's key exactly as given."),
      idea: z.string().describe("The main idea of the topic in one plain sentence."),
      explain: z.array(z.string()).describe("2 or 3 short paragraphs that teach the idea from nothing, each new term explained as it appears."),
      example: z.string().describe("One everyday example the student knows, in one or two sentences."),
      remember: z.array(z.string()).describe("Exactly 3 short things to remember."),
      simpler: z.string().describe("The same idea again in 2-3 even simpler sentences, with a different comparison, for a student who missed a check."),
      picture: z.string().describe("One or two sentences: what a simple labelled diagram of the idea should show. Empty only when a diagram could do no more than repeat the words."),
      checks: z
        .array(z.object({ about: z.string().describe("2-4 words: what this checks."), first: checkQuestion, retry: checkQuestion.describe("A different, simpler question on the same thing, asked after a miss.") }))
        .describe("Exactly 2 checks, each on a different part of the lesson."),
    }),
  ),
});

/** Learn first (owner, 2027-01-02): questions answered from memory after a part's lessons. */
export const recallSchema = z.object({
  topics: z.array(
    z.object({
      topicKey: z.string().describe("The lesson's key exactly as given."),
      facts: z.array(z.object({ question: z.string(), answer: z.string().describe("One word, a number with its unit, or a short phrase.") })).describe("Exactly 2 questions; the first is on the most important fact."),
    }),
  ),
});

export const testSheetSchema = z.object({
  intro: z.string().describe("One or two sentences to the student: what this sheet is and how to use it the day before the test."),
  points: z
    .array(
      z.object({
        topic: z.string().describe("The topic's name exactly as given."),
        headline: z.string().describe("The point in a few words, e.g. \"HCF: lowest powers, not highest\"."),
        mistake: z.string().describe("One sentence: what the student tends to do wrong, from their answers."),
        rightWay: z.string().describe("One or two sentences: the right method or idea."),
        example: z.string().describe("A tiny worked example in one or two lines, with different numbers from the student's questions."),
      }),
    )
    .describe("The points the student most often gets wrong, most important first."),
});

/** Facts from history before an exam paper (owner, 2026-12-11). */
export const writeFactsSchema = z.object({
  facts: z.array(
    z.object({
      topic: z.string().describe("The topic's name exactly as given."),
      kind: z.string().describe('A short label: "Invention", "Who figured it out", "First time", "Myth tested", "Then and now", "Why it\'s called that", "Oldest trick" or similar.'),
      when: z.string().describe('Year and place, e.g. "1668 · Cambridge, England" or "about 300 BC · Alexandria".'),
      title: z.string().describe("A short, curious headline."),
      body: z.string().describe("Two or three sentences telling the story and linking it to the topic."),
      pictureQuery: z.string().nullable().describe("Words to search Wikimedia Commons for a real picture of this fact (the person, the object, the place, their own drawing, a print from the time), or null if none would show it."),
      scene: z.string().nullable().describe("A simple drawn picture of the idea in the scene format (JSON text), or null."),
    }),
  ),
});

export const checkFactsSchema = z.object({
  verdicts: z.array(
    z.object({
      index: z.number().int().describe("The fact's number as given."),
      keep: z.boolean().describe("True only if every claim is well documented and correctly stated, and the fact suits a school student."),
      problem: z.string().describe("Empty when kept; otherwise what is wrong or doubtful."),
    }),
  ),
});

export const pickPictureSchema = z.object({
  choice: z.number().int().nullable().describe("The number of the picture that clearly shows this fact, or null if none does or any is unsuitable."),
});

/** Checkpoints (owner, 2026-12-12): written answers, each with one marking point per mark. */
export const longQuestionsSchema = z.object({
  questions: z.array(
    z.object({
      topicKeys: z.array(z.string()).describe("The topic keys of this written question, exactly as given in its plan line."),
      prompt: z.string(),
      markingPoints: z
        .array(z.object({ text: z.string().describe("One thing a full answer must show, worth 1 mark."), topicKey: z.string().describe("The topic this point shows.") }))
        .describe("Exactly one per mark."),
      modelAnswer: z.string().describe("A full-marks answer with its working, shown to the student after marking."),
      explanation: z.string().describe("One line on what the question was checking."),
      difficulty: z.number().int().describe("1 (easy) to 5 (hard)."),
    }),
  ),
});
export type LongQuestionsOutput = z.infer<typeof longQuestionsSchema>;

export const markedLongSchema = z.object({
  results: z.array(
    z.object({
      key: z.string().describe("The answer key, e.g. W1."),
      readFromPhoto: z.string().nullable().describe("If the answer had photos: what you read from them, transcribed plainly (working included). Null if no photos."),
      pointsMet: z.array(z.boolean()).describe("One per marking point, in order: true if the answer shows it."),
      feedback: z.string().describe("One or two short, kind sentences to the student: what was good and what was missing. Empty if every point was met."),
    }),
  ),
});
export type MarkedLongOutput = z.infer<typeof markedLongSchema>;
