/**
 * Maths in text, typeset like an exam sheet (owner, 2026-12-02). Questions, options, answers and explanations keep
 * the plain notation the AI writes ("12x^2y^3z", "(x + 2)^2 - 16", "√9 = 3"); this finds the maths in it and turns
 * each piece into LaTeX for KaTeX. Nothing stored changes, so marking is untouched.
 *
 * Prose stays prose. A span is maths only when it has a power, a digit next to a letter, brackets or an operator
 * between maths terms, and no run of three or more letters ("and", "HCF" stay text). Chemical formulas (an upper-case
 * letter followed by a digit: H2O, CO2) stay text, as do lone numbers and lone letters.
 */
export type MathPart = { text: string } | { math: string };

const SYM = String.raw`0-9a-zA-Z^+\-−=×÷±√. `;
const TERM = String.raw`(?:√?\d+(?:\.\d+)?(?:\^\d+)?|√?[a-zA-Z](?:\^\d+)?|\((?:[${SYM}]|\([${SYM}]*\))+\)(?:\^\d+)?)+`;
const OP = String.raw`\s*(?:[+\-−=×÷/]|±)\s*`;
const CHAIN = new RegExp(String.raw`(?<![A-Za-z0-9^])-?${TERM}(?:${OP}${TERM})*(?![A-Za-z])`, "g");

export function looksMath(s: string): boolean {
  if (/[A-Za-z]{3,}/.test(s)) return false;
  if (/[A-Z][a-z]?\d/.test(s)) return false; // H2O, CO2, Q1
  if (/^-?\d+(\.\d+)?$/.test(s) || /^[A-Za-z]$/.test(s)) return false;
  return /\^|\d[a-zA-Z]|[a-zA-Z]\d|[()]|[+\-−=×÷±√]/.test(s) && /[a-zA-Z0-9]/.test(s);
}

export function toTex(s: string): string {
  return s
    .replace(/−/g, "-")
    .replace(/×/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/±/g, "\\pm ")
    .replace(/√(\d+|[a-zA-Z])/g, "\\sqrt{$1}")
    .replace(/\^(\d+)/g, "^{$1}")
    // A bracket stays whole: a line may break between groups, never inside (p - 2).
    .replace(/\(/g, "{(")
    .replace(/\)/g, ")}");
}

/** A number with a unit raised to a power ("36 m^2", "8 cm^3"): one piece of maths, the unit upright. */
const UNIT = /(\d+(?:\.\d+)?)\s?(mm|cm|km|m|in|ft)\^(\d)(?![A-Za-z0-9])/g;

/** The text split into prose and maths (as LaTeX). Text with no maths comes back as one text part. */
export function mathParts(text: string): MathPart[] {
  // Units first, so "m^2" isn't read as a variable m.
  const units = [...text.matchAll(UNIT)];
  if (units.length) {
    const out: MathPart[] = [];
    let last = 0;
    for (const u of units) {
      out.push(...mathPartsNoUnits(text.slice(last, u.index)));
      out.push({ math: `${u[1]}\\,\\mathrm{${u[2]}}^{${u[3]}}` });
      last = u.index! + u[0].length;
    }
    out.push(...mathPartsNoUnits(text.slice(last)));
    return out.filter((p) => !("text" in p) || p.text !== "");
  }
  return mathPartsNoUnits(text);
}

function mathPartsNoUnits(text: string): MathPart[] {
  if (!text) return [];
  const out: MathPart[] = [];
  let last = 0;
  for (const m of text.matchAll(CHAIN)) {
    let s = m[0];
    const start = m.index!;
    // A closing bracket that belongs to the prose, as in "(see 4x)", stays text.
    while ((s.match(/\)/g) ?? []).length > (s.match(/\(/g) ?? []).length && s.endsWith(")")) s = s.slice(0, -1);
    const core = s.trim();
    if (!looksMath(core)) continue;
    const lead = s.length - s.trimStart().length;
    if (start + lead > last) out.push({ text: text.slice(last, start + lead) });
    out.push({ math: toTex(core) });
    last = start + lead + core.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out.length ? out : [{ text }];
}

/** Whether any maths would be typeset (for the typed-answer preview). */
export const hasMath = (text: string) => mathParts(text).some((p) => "math" in p);
