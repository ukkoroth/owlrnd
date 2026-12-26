import { rules } from "@/config/rules";

/** Rules §6: the score shown is out of 10, scaled from total marks and rounded. */
export function scoreOutOf10(awarded: number, available: number): number {
  if (available <= 0) return 0;
  return Math.round((awarded / available) * rules.marks.scoreOutOf);
}

/**
 * Lower case, no punctuation, no spaces: "Ohm's Law." and "ohms law" compare equal; "10 V" and "10V" too. Combining
 * marks are kept: without them "की", "का" and "कि" were all "क", and a wrong matra was marked right (found 2026-12-26).
 */
export function normaliseShortAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{M}\p{N}.Ω°%/]+/gu, "")
    .replace(/\.(?!\d)/g, "");
}

/** An exact match is marked correct without asking the AI. Anything else (except blank) goes to the AI. */
export function exactMatch(expected: string, given: string): boolean {
  const g = normaliseShortAnswer(given);
  return g.length > 0 && g === normaliseShortAnswer(expected);
}

/**
 * Second languages (owner, 2026-12-26): punctuation, capitals and word breaks can be what a question tests, so only the
 * very same text (spaces evened out) is marked right without the AI.
 */
export function exactLanguageMatch(expected: string, given: string): boolean {
  const same = (s: string) => s.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim();
  return !!same(given) && same(given) === same(expected);
}
