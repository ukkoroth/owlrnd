import { rules } from "@/config/rules";

/** How a track's short answers are written and marked (owner, 2026-12-15). */
export type SubjectStyle = "science" | "humanities";

/**
 * A track's style: the stored one (set when the track was created), else read from the subject in its name
 * ("Geography: Disasters" → humanities), else "science", which keeps the original marking.
 */
export function subjectStyleOf(track: { subjectStyle?: SubjectStyle | null; name: string | null }, humanities: readonly string[] = rules.subjects.humanities): SubjectStyle {
  if (track.subjectStyle === "science" || track.subjectStyle === "humanities") return track.subjectStyle;
  const name = (track.name ?? "").trim();
  const i = name.indexOf(":");
  if (i <= 0) return "science";
  const subject = name.slice(0, i).trim().toLowerCase();
  return humanities.some((h) => h.toLowerCase() === subject) ? "humanities" : "science";
}

/**
 * The parts of a humanities short answer (owner, 2026-12-15): a question asking for several things ("name three…",
 * "town and state") lists each one and earns a mark per part. Fewer than 2 parts means an ordinary 1-mark answer.
 */
export function partsOf(q: { type: string; parts?: string[] | null }): string[] {
  if (q.type !== "short") return [];
  const parts = (q.parts ?? []).map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts.slice(0, rules.subjects.maxShortParts) : [];
}

/** A short answer's marks and stored marking points: one per part, or the usual single mark. */
export function shortMarking(q: { type: string; parts?: string[] | null }, topicId: string): { marks: number; markingPoints: { text: string; topicId: string }[] | null } {
  const parts = partsOf(q);
  return parts.length ? { marks: parts.length, markingPoints: parts.map((text) => ({ text, topicId })) } : { marks: rules.marks.short, markingPoints: null };
}

/**
 * A humanities result, checked: parts met must match the parts (given, or found by the marker, 2–max); otherwise the
 * answer is marked as one thing. With parts, it is correct only when every part is met.
 */
export function humanitiesResult(
  a: { key: string; parts?: string[] },
  r: { correct: boolean; reason: string; parts?: string[] | null; partsMet?: boolean[] | null; textbookNote?: string | null },
): { key: string; correct: boolean; reason: string; partsMet: boolean[] | null; partsFound: string[] | null; textbookNote: string | null } {
  const given = a.parts ?? [];
  const found = given.length ? [] : (r.parts ?? []).map((p) => p.trim()).filter(Boolean);
  const parts = given.length ? given : found.length >= 2 && found.length <= rules.subjects.maxShortParts ? found : [];
  const partsMet = parts.length && r.partsMet?.length === parts.length ? r.partsMet : null;
  const correct = partsMet ? partsMet.every(Boolean) : r.correct;
  const note = r.textbookNote?.trim() || null;
  const credited = partsMet ? partsMet.some(Boolean) : correct;
  return {
    key: a.key,
    correct,
    reason: correct ? "" : r.reason.trim(),
    partsMet,
    partsFound: partsMet && !given.length ? parts : null,
    textbookNote: credited ? note : null,
  };
}
