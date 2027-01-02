import { rules } from "@/config/rules";
import { minutesWords, type TrackType } from "./trackType";

/** The two lines of a card on a track with lessons (owner, 2027-01-02): where it stands, and what comes next. Fast Track keeps its own. */
export type CardInput = {
  type: TrackType;
  learn: { weak: boolean; quick: boolean; part: number; parts: number; step: string; started: boolean; practising: boolean; recallLeft: number; goodExams: number; topics: { name: string; done: boolean }[] } | null;
  parts: { score: unknown }[];
  minutesLeft: number;
  examToday: boolean;
  /** Whether an expected score is shown, for stopping on the day of the test. */
  scored: boolean;
  exam: { number: number; started: boolean; questionCount: number; checkpoint: boolean } | null;
  goalProgress: number;
  goalRunLength: number;
  goalThreshold: number;
  /** Every topic mastered (or strong, by the track's rule). */
  covered: boolean;
};

const lessons = (n: number) => `${n} short ${n === 1 ? "lesson" : "lessons"}`;
const WORDS = ["No", "One", "Two", "Three", "Four", "Five"];

export function cardLines(i: CardInput): { line: string; text: string } | null {
  const l = i.learn;
  const left = i.type === "fast_learner" ? ` · about ${minutesWords(i.minutesLeft)} left` : "";
  const days = rules.learnFirst.goal.exams;
  const stop = i.examToday && i.scored ? "Happy with your expected score? Stop here and go over what you missed." : null;
  if (l) {
    const where = l.weak ? `Weakest topics: ${l.topics.map((t) => t.name).join(" · ")}` : l.practising ? `${Math.min(l.goodExams, days)} of ${days} good days` : `Part ${l.part} of ${l.parts}`;
    const line = where + (l.weak ? "" : left);
    if (stop) return { line, text: stop };
    if (l.step === "lessons") {
      const done = l.topics.filter((t) => t.done).length;
      if (done === l.topics.length) return { line, text: "Lessons read. Answers from memory come next, then the exam." };
      return { line, text: l.started || done ? `Topic ${done + 1} of ${l.topics.length}. You can stop here and come back.` : `${lessons(l.topics.length)}, then answers from memory and an exam.` };
    }
    if (i.exam?.started) return { line, text: "Your answers are saved." };
    if (l.step === "writing" && !i.exam && !l.practising && !l.weak && !l.topics.some((t) => t.done)) return { line, text: "The lessons are being written." };
    const n = i.exam?.questionCount ?? rules.learnFirst.questions;
    return { line, text: l.practising || l.weak ? `${n} questions on what you've learned, mostly typed.` : `Lessons done. ${n} questions on ${l.part > 1 ? "what you've learned so far" : "this part"}, half of them typed.` };
  }
  if (i.type !== "fast_learner") return null;
  const run = i.goalRunLength;
  const more = run - i.goalProgress;
  const taught = i.parts.filter((p) => p.score).length;
  const line = i.goalProgress > 0 ? `${Math.min(i.goalProgress, run)} of ${run} good exams${left}` : taught > 0 && taught === i.parts.length && i.exam?.number === taught + 1 ? `All ${taught} parts done${left}` : `${i.exam ? `Exam ${i.exam.number}` : "Exams"}${left}`;
  if (stop) return { line, text: stop };
  if (i.exam?.started) return { line, text: "Your answers are saved." };
  if (i.exam?.checkpoint) return { line, text: "A checkpoint, with written answers." };
  if (i.goalProgress > 0) {
    if (more <= 0) return { line, text: "Once every topic is mastered too, you're ready." };
    return { line, text: `${WORDS[more] ?? more} more at ${i.goalThreshold} / 10${i.covered ? "" : ", with every topic mastered"}, and you're ready.` };
  }
  return { line, text: "Only exams from here, mostly on your weak topics." };
}
