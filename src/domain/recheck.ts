import { rules } from "@/config/rules";
import { scoreOutOf10 } from "./scoring";

/**
 * "Check this mark again" (owner, 2026-12-31; rules §6a). The learner or their parent asks for one mark to be looked at
 * again. Normal marking stays as it is; a second check can only raise a mark, never lower it.
 */

/** Why a mark was raised, or that it stays. Stored with the check. */
export const RECHECK_SITUATIONS = ["partly_right", "faulty_question", "another_way", "slip", "marked_wrongly", "stays"] as const;
export type RecheckSituation = (typeof RECHECK_SITUATIONS)[number];

/** What the AI answers (ai/recheckMark.ts). */
export type RecheckVerdict = {
  situation: RecheckSituation;
  /** The whole answer deserves full marks. */
  fullMarks: boolean;
  /** One entry per existing part or marking point; null when the question has none. */
  pointsMet: boolean[] | null;
  /** A one-mark short answer that asked for several things: those things, each met or not; null otherwise. */
  parts: { text: string; met: boolean }[] | null;
  /** To the learner: what was right, or what was missing. */
  message: string;
};

export type RecheckedMark = {
  type: "multiple_choice" | "short" | "long";
  marks: number;
  awarded: number;
  /** Existing parts or marking points, met or not, in order; null when there are none. */
  points: boolean[] | null;
  /** The question is on this paper only, so giving it a mark per part changes no other exam. */
  canSplit: boolean;
};
export type RecheckOutcome = { raised: boolean; marks: number; awarded: number; points: boolean[] | null; /** New parts for the question, a mark each. */ newParts: string[] | null };

/** The mark after a check. Whatever the AI says, nothing already given is taken away. */
export function recheckOutcome(m: RecheckedMark, v: RecheckVerdict): RecheckOutcome {
  const same: RecheckOutcome = { raised: false, marks: m.marks, awarded: m.awarded, points: m.points, newParts: null };
  if (v.situation === "stays" || m.awarded >= m.marks) return same;
  if (v.fullMarks) return { raised: true, marks: m.marks, awarded: m.marks, points: m.points?.map(() => true) ?? null, newParts: null };
  if (m.points?.length) {
    if (v.pointsMet?.length !== m.points.length) return same;
    const points = m.points.map((p, i) => p || v.pointsMet![i]!);
    const awarded = Math.min(m.marks, points.filter(Boolean).length);
    return awarded > m.awarded ? { raised: true, marks: m.marks, awarded, points, newParts: null } : same;
  }
  // One mark for several things: a mark for each from now on, so what was right counts.
  const parts = (v.parts ?? []).filter((p) => p.text.trim());
  if (m.type !== "short" || !m.canSplit || parts.length < 2 || parts.length > rules.subjects.maxShortParts) return same;
  const met = parts.filter((p) => p.met).length;
  // Every part met without "full marks" contradicts itself: left as it is.
  if (met === 0 || met === parts.length) return same;
  return { raised: true, marks: parts.length, awarded: met, points: parts.map((p) => p.met), newParts: parts.map((p) => p.text.trim()) };
}

/** The exam's score after a check: never lower than it was (a question split into parts weighs more on the paper). */
export const recheckedScore = (before: number, awarded: number, available: number) => Math.max(before, scoreOutOf10(awarded, available));

export type RecheckView = {
  status: "checking" | "raised" | "kept" | "failed";
  message: string | null;
  before: { awarded: number; marks: number } | null;
  after: { awarded: number; marks: number } | null;
  /** Who asked. */
  by: "learner" | "parent";
};

const outOf = (m: { awarded: number; marks: number }) => `${m.awarded} of ${m.marks}`;

/** The heading of the result box: "Checked again: now 2 of 3 marks (was 0 of 1)". */
export function recheckTitle(r: RecheckView): string {
  if (r.status === "raised" && r.before && r.after) return `Checked again: now ${outOf(r.after)} ${r.after.marks === 1 ? "mark" : "marks"} (was ${outOf(r.before)})`;
  return "Checked again: the mark stays";
}

/** Whether "Check this mark again" is offered: something was answered, it lost marks, and it wasn't checked before. */
export const canRecheck = (q: { awarded: number; marks: number; answered: boolean; recheck: RecheckView | null }) =>
  rules.recheck.enabled && q.answered && q.awarded < q.marks && (!q.recheck || q.recheck.status === "failed");
