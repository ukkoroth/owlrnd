import type { ReactNode } from "react";
import type { ExamKind } from "@/domain/endGame";

/** What a track's button opens: an exam of some type (domain/endGame.examKind), or one of the other steps. */
export type StepIcon = ExamKind | "lessons" | "piece" | "prep" | "round" | "mock" | "fast" | "done";

const SHAPES: Record<StepIcon, ReactNode> = {
  /** Multiple choice: three options, one of them picked (owner, 2027-01-02). */
  normal: (
    <>
      <circle cx="5" cy="5" r="2.2" />
      <circle cx="5" cy="12" r="2.2" fill="currentColor" />
      <circle cx="5" cy="19" r="2.2" />
      <path d="M11 5h10M11 12h10M11 19h10" />
    </>
  ),
  /** A sprout: what was just learned. */
  easier: <path d="M12 21v-9.5M12 14c0-4-3-6.5-8.5-6.5C3.5 11.5 6.5 14 12 14zM12 11.500c0-4 3-6.5 8.5-6.5 0 4-3 6.5-8.5 6.500z" />,
  /** A clock turning back: from memory, on another day. */
  memory: <path d="M4 12a8.2 8.2 0 1 0 2.6-6L4 8.500M4 3.800v4.700h4.700M12 7.800v4.700l3.2 1.7" />,
  /** A pen: written answers. */
  checkpoint: <path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4" />,
  /** Steps going up. */
  level_up: <path d="M3 20h5v-5h5v-5h5V5h3" />,
  /** The flag at the finish. */
  end_game: <path d="M5.5 21V4M5.5 4.500h13L16 9l2.5 4.500h-13" />,
  lessons: <path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14" />,
  /** The bulb of components/icons.BulbIcon. */
  piece: <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" />,
  /** A target. */
  prep: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  /** A dumbbell: another go at the weak topics. */
  round: <path d="M7 6.500v11M3.5 9.500v5M17 6.500v11M20.5 9.500v5M7 12h10" />,
  /** A clipboard with a tick: like the real test. */
  mock: <path d="M8.5 5H5.500v16h13V5h-3M8.5 3h7v4h-7zM9 14l2.2 2.2 4-4.2" />,
  fast: <path d="M13 3L5 13.500h6L10.5 21 19 10.500h-6z" />,
  done: <path d="M5 12.500l4.5 4.500L19 7.5" />,
};

/** The icon on a track's button, one per type of exam (owner, 2027-01-02; rules §9j), and on the website's track map. */
export function ExamIcon({ kind, size = 18 }: { kind: StepIcon; size?: number }) {
  return (
    <svg aria-hidden="true" data-icon={kind} className="shrink-0" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {SHAPES[kind]}
    </svg>
  );
}
