import { rules } from "@/config/rules";

/** How a track's short answers are written and marked (owner, 2026-12-15). */
export type SubjectStyle = "science" | "humanities" | "language";

/** Words that may follow the language in a track's subject: "Hindi Vyakaran: …", "Hindi (second language): …". */
const LANGUAGE_WORDS = /^(?:[\s(\-–]*(?:grammar|vyakaran|vyakran|व्याकरण|literature|language|2nd|second|third|3rd|lang|course|paper|reader|[ab12])[\s).]*)*$/iu;

/** The language of a second-language track ("Hindi: Sandhi" → Hindi, "hi"), read from its name; null for any other. */
export function languageOf(name: string | null, languages: Record<string, string> = rules.subjects.languages): { name: string; code: string } | null {
  const track = (name ?? "").trim();
  const i = track.search(/[:：]/);
  const subject = (i < 0 ? track : track.slice(0, i)).trim().toLowerCase();
  for (const [language, code] of Object.entries(languages)) {
    const l = language.toLowerCase();
    if (subject.startsWith(l) && LANGUAGE_WORDS.test(subject.slice(l.length))) return { name: language, code };
  }
  return null;
}

/**
 * A track's style: the stored one (set when the track was created), else read from the subject in its name
 * ("Geography: Disasters" → humanities, "Hindi: Sandhi" → language), else "science", which keeps the original marking.
 */
export function subjectStyleOf(track: { subjectStyle?: SubjectStyle | null; name: string | null }, humanities: readonly string[] = rules.subjects.humanities): SubjectStyle {
  if (track.subjectStyle === "humanities" || track.subjectStyle === "language") return track.subjectStyle;
  // Before 2026-12-26 language tracks were stored as "science", so the name decides for them.
  if (languageOf(track.name)) return "language";
  if (track.subjectStyle === "science") return "science";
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

/** A language not written in Latin letters: its papers also take answers typed in English letters. */
export const usesOwnScript = (code: string) => !["fr", "de", "es"].includes(code);

/** How a note on a language answer starts: the answer earned its mark, and this is how to write it (owner, 2026-12-26). */
export const CORRECT_FORM = "Correct form";

/** A stored note's heading and text: "As per the textbook" (humanities) or "Correct form" (languages). */
export function noteParts(note: string): { label: string; text: string } {
  const form = note.match(/^correct form:\s*/i);
  return form ? { label: CORRECT_FORM, text: note.slice(form[0].length) } : { label: "As per the textbook", text: note.replace(/^as per the textbook:\s*/i, "") };
}

/**
 * A humanities or language result, checked: parts met must match the parts (given, or found by the marker, 2–max); otherwise the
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
