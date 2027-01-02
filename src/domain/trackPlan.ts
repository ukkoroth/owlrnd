import { rules } from "@/config/rules";
import { daysWords, learnerDays, minutesWords, quickMinutes, type TrackType } from "./trackType";

/** "Your plan" (owner, 2027-01-02; rules §9h): what a track's steps are, shown once before its first exam or lesson. */
export type PlanStep = { mark: string; name: string; note: string[]; final?: boolean };
export type PlanInput = { type: TrackType; /** The topics of each part, in order; empty on a Fast Track. */ parts: string[][]; topics: number; threshold: number; runLength: number; mastery: boolean; /** Not on a sample track: its questions are written in advance. */ checkpoints: boolean };
export type Plan = {
  steps: { title: string; steps: PlanStep[] };
  /** The Fast Track stretch after the lessons; null on a Fast Track. */
  then: PlanStep[] | null;
  /** In one sitting: minutes of each part and of the exams after them. */
  clock: { parts: number[]; exams: number } | null;
  finish: string;
};

const days = (from: number, to: number) => (from === to ? `Day ${from}` : to === from + 1 ? `Days ${from} and ${to}` : `Days ${from} to ${to}`);

export function trackPlan(i: PlanInput): Plan {
  const good = i.runLength === 1 ? "Good exam" : "Good exams";
  const row = i.runLength === 1 ? "" : " in a row";
  const all = i.mastery ? "every topic mastered" : "every topic strong";
  const aim = `${i.threshold} / 10 or more in ${i.runLength} ${i.runLength === 1 ? "exam" : "exams"}${row}, with ${all}`;
  const inRow = i.runLength === 1 ? [`${i.threshold} / 10 or more`] : ["In a row,", `${i.threshold} / 10 or more`];
  if (i.type === "fast")
    return {
      steps: {
        title: "Exam by exam",
        steps: [
          { mark: "1", name: "Exam 1", note: ["Finds your", "weak topics"] },
          { mark: "2", name: "More exams", note: ["Mostly on your", "weak topics"] },
          ...(i.checkpoints ? [{ mark: "✎", name: "Checkpoints", note: ["Written answers", "now and then"] }] : []),
          { mark: "★", name: `${i.runLength} ${good.toLowerCase()}`, note: inRow },
        ],
      },
      then: null,
      clock: null,
      finish: `${i.runLength} good ${i.runLength === 1 ? "exam" : "exams in a row"}, with ${all}, and the track is finished.`,
    };
  const t = rules.trackTypes;
  const quick = i.type === "fast_learner";
  const perPart = quick ? t.quickMinutesPerPart : t.learnerMinutesPerPart;
  const parts = i.parts.map((names, n): PlanStep => ({ mark: String(n + 1), name: `Part ${n + 1}`, note: [names.length > 1 ? `${names[0]} + ${names.length - 1} more` : (names[0] ?? ""), `${perPart} min`] }));
  const checkpoint: PlanStep[] = i.checkpoints ? [{ mark: "✎", name: "Checkpoint", note: ["Written answers", "10 min"] }] : [];
  if (quick) {
    const m = quickMinutes(i.topics);
    return {
      steps: { title: "Learn the chapter", steps: parts },
      then: [
        { mark: "◎", name: "Weak-topic exams", note: ["About 6 min", "each"] },
        ...checkpoint,
        { mark: `${i.runLength}×`, name: good, note: inRow },
        { mark: "★", name: "Ready for your exam", note: [`About ${minutesWords(m.lessons + m.exams)}`, "in all"], final: true },
      ],
      clock: { parts: i.parts.map(() => t.quickMinutesPerPart), exams: m.exams },
      finish: `The same as Fast Track: ${aim}.`,
    };
  }
  const g = rules.learnFirst.goal;
  const d = learnerDays(i.topics);
  return {
    steps: {
      title: "Day by day",
      steps: [...parts, ...Array.from({ length: g.exams }, (_, n): PlanStep => ({ mark: "★", name: `Good exam ${n + 1}`, note: n ? ["Another day", "20 min"] : ["20 min"] }))],
    },
    then: [
      { mark: "✓", name: "Basics done", note: [`About day ${d.basics}`] },
      { mark: `${rules.learnFirst.gentleExams.chapter}×`, name: "Gentler exams", note: [days(d.gentle[0]!, d.gentle[1]!), "6 min each"] },
      { mark: "◎", name: "Weak-topic exams", note: [days(d.weak[0]!, d.weak[1]!), "6 min each"] },
      ...checkpoint,
      { mark: `${i.runLength}×`, name: good, note: [`${i.runLength === 1 ? "" : "In a row, "}${i.threshold} / 10`, days(d.good[0]!, d.good[1]!)] },
      { mark: "★", name: "Ready for your exam", note: [`About ${daysWords(d.all)}`, "in all"], final: true },
    ],
    clock: null,
    finish: `First the basics: good exams (${g.threshold} / 10 or more) on ${g.exams} different days, and every topic right once. Then Fast Track: ${aim}.`,
  };
}
