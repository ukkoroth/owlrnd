import { GoalProgress } from "@/components/TrackBars";
import { WeakRoundBox } from "@/components/learn/LearnBox";
import { coverageMet, coverageOf } from "@/domain/goals";
import { cardLines } from "@/domain/trackCard";
import { trackSteps } from "@/domain/trackType";
import type { LearnInfo } from "@/server/learnFirst";
import type { TopicWithStrength } from "@/server/progress";
import type { TrackExtras } from "@/server/trackExtras";
import { TrackSteps } from "./TrackSteps";

type T = {
  status: string;
  goalThreshold: number | null;
  goalRunLength: number | null;
  goalProgress: number;
  goalCoverage: Parameters<typeof coverageOf>[0]["goalCoverage"];
  topics: TopicWithStrength[];
  learn: LearnInfo | null;
  extras: Pick<TrackExtras, "type" | "parts">;
};

/** How far the track has come: its steps on a track with lessons, the goal on a Fast Track, or the round on weak topics. */
export function TrackProgress({ track: t, nextExam = null }: { track: T; nextExam?: { number: number; started: boolean } | null }) {
  const reached = t.status === "goal_reached";
  const runLength = t.goalRunLength ?? 3;
  if (t.learn?.weak) return <WeakRoundBox learn={t.learn} />;
  if (t.extras.type !== "fast" && t.extras.parts.length > 0)
    return <TrackSteps steps={trackSteps({ type: t.extras.type, parts: t.extras.parts, learn: t.learn, goalProgress: t.goalProgress, goalRunLength: runLength, reached, nextExam })} />;
  return <GoalProgress threshold={t.goalThreshold ?? 8} runLength={runLength} progress={t.goalProgress} reached={reached} topics={t.topics} coverage={coverageOf(t)} />;
}

/** The card's two lines on a track with lessons (domain/trackCard.ts); null on a Fast Track. */
export function linesOf(t: Omit<T, "extras"> & { extras: TrackExtras }, exam: { number: number; started: boolean; questionCount?: number; checkpoint?: boolean } | null) {
  return cardLines({
    type: t.extras.type,
    learn: t.learn,
    parts: t.extras.parts,
    minutesLeft: t.extras.minutesLeft,
    examToday: t.extras.examToday,
    scored: !!t.extras.expected,
    exam: exam && { number: exam.number, started: exam.started, questionCount: exam.questionCount ?? 10, checkpoint: !!exam.checkpoint },
    goalProgress: t.goalProgress,
    goalRunLength: t.goalRunLength ?? 3,
    goalThreshold: t.goalThreshold ?? 8,
    covered: coverageMet(t.topics, coverageOf(t)),
  });
}
