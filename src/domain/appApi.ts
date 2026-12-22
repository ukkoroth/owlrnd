/**
 * What the mobile app and the server say to each other (/api/app/v1). Types only: the app imports them from here, so
 * the two can't drift apart. Dates travel as ISO strings.
 */
export type SubjectKey = "mathematics" | "science" | "social_science";
/** on_track: every answer so far is right, but there are too few to call the topic strong (rules §4). */
export type TopicStatus = "mastered" | "strong" | "on_track" | "needs_work" | "not_tried";

export type ApiError = { error: string; fields?: Record<string, string>; code?: "signed_out" | "new_email" | "too_young" | "practice_paused" | "not_found" };

/** `step` is passed back with the code; it says whose sign-in this is and expires after a few minutes. */
export type CodeSent = { step: string; sentTo: string; toParent: boolean; notice?: string };
export type SignedIn = { token: string };

export type Me = {
  name: string;
  email: string | null;
  /** A self-managed learner can delete their account here; a parent-managed child's parent does it on the web. */
  selfManaged: boolean;
  board: "cbse" | null;
  classLevel: number | null;
  /** Classes with question banks today. */
  classes: number[];
  consent: { state: "not_needed" | "pending" | "overdue" | "agreed" | "declined"; asked: boolean; parentEmail: string | null; answeredAt: string | null };
};

export type SubjectSummary = { key: SubjectKey; name: string; chapters: number; done: number; started: number };
export type ActivityCell = { date: string; count: number; shade: 0 | 1 | 2 | 3 | 4; isToday: boolean; future: boolean };
export type Home = { me: Me; streak: number; subjects: SubjectSummary[]; activity: { weeks: ActivityCell[][]; months: { column: number; label: string }[]; total: number } };

export type ChapterSummary = {
  id: string;
  number: number;
  title: string;
  status: "in_progress" | "not_started" | "done";
  /** 0 to 1 towards the goal. */
  progress: number;
  exams: number;
  last: { number: number; score: number; at: string } | null;
};
export type SubjectPage = { key: SubjectKey; name: string; classLevel: number; chapters: ChapterSummary[] };

export type ExamSummary = { id: string; number: number; score: number; at: string; questions: number };
export type ChapterPage = ChapterSummary & {
  subject: { key: SubjectKey; name: string };
  goal: { threshold: number; runLength: number; run: number; mastered: number; topics: number };
  topics: { key: string; name: string; status: TopicStatus; progress: number }[];
  /** Marked papers, oldest first. */
  papers: ExamSummary[];
  /** The exam to open: the one in progress or being marked, or the next. Null once the goal is reached. */
  next: { number: number; questions: number; state: "new" | "in_progress" | "marking"; examId: string | null } | null;
  cardsDue: number;
};

export type AnswerValue = { chosenOption: number | null; text: string | null };
export type PaperQuestion = { id: string; type: "multiple_choice" | "short"; assertionReason: boolean; prompt: string; options: string[] };
export type Paper = {
  id: string;
  chapterId: string;
  chapterTitle: string;
  number: number;
  status: "in_progress" | "marking" | "marked";
  startedAt: string;
  questions: PaperQuestion[];
  answers: Record<string, AnswerValue>;
};
export type SubmitResult = { ok: true; status: "marking" | "marked" } | { ok: false; title: string; body: string };

export type MarkedQuestion = PaperQuestion & {
  topic: string;
  correct: boolean;
  given: AnswerValue;
  correctOption: number | null;
  answer: string | null;
  explanation: string;
  /** Why it was marked down, or the textbook's wording. */
  note: string | null;
};
export type Result = {
  id: string;
  chapterId: string;
  chapterTitle: string;
  number: number;
  status: "marking" | "marked";
  score: number;
  headline: string;
  gained: { title: string; detail: string } | null;
  byTopic: { name: string; right: number; total: number }[];
  next: { number: number; focus: string } | null;
  goalReached: boolean;
  questions: MarkedQuestion[];
};

export type Card = { id: string; topic: string; front: string; answer: string; explanation: string; fromMiss: boolean };
export type CardSession = { chapterId: string; chapterTitle: string; cards: Card[]; nextExam: number | null };
