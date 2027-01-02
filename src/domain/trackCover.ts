import { languageOf } from "./subjectStyle";
import { trackTagLabel } from "./trackColors";

/**
 * A track's drawing (owner, 2027-01-02; rules §9i): one simple picture of its chapter on a 160 × 120 canvas, on the
 * track's cards and beside its name. The AI gives shapes and the role of each colour; the app draws them in the
 * track's own colours, so every track's drawing has one style.
 */
export const COVER_SIZE = [160, 120] as const;
export const COVER_COLORS = ["dark", "main", "soft", "white", "yellow"] as const;
export type CoverColor = (typeof COVER_COLORS)[number];

type Look = { fill?: CoverColor; stroke?: CoverColor; sw?: number; o?: number };
export type CoverShape =
  | ({ t: "circle"; x: number; y: number; r: number } & Look)
  | ({ t: "ellipse"; x: number; y: number; rx: number; ry: number; turn?: number } & Look)
  | ({ t: "rect"; x: number; y: number; w: number; h: number; round?: number } & Look)
  | { t: "line"; x1: number; y1: number; x2: number; y2: number; stroke: CoverColor; sw?: number; o?: number }
  | ({ t: "path"; d: string } & Look)
  | { t: "text"; x: number; y: number; s: string; size: number; fill: CoverColor; italic?: boolean };
export type Cover = { shapes: CoverShape[] };

const SYMBOLS: [RegExp, string][] = [
  [/^math/, "π"],
  [/^physic/, "λ"],
  [/^chemis/, "H₂O"],
  [/^(english|grammar)/, "Aa"],
];
const LETTERS: Record<string, string> = { hi: "अ", sa: "अ", mr: "अ" };

/** Shown until the drawing is there, and when there is none: a sign for the subject, else the chapter's first letter. */
export function coverSymbol(name: string): string {
  const subject = name.trim().toLowerCase();
  const letter = LETTERS[languageOf(name)?.code ?? ""];
  if (letter) return letter;
  const sign = subject.includes(":") && SYMBOLS.find(([re]) => re.test(subject))?.[1];
  return sign || [...trackTagLabel(name).replace(/^the\s+/i, "")].find((c) => /[\p{L}\p{N}]/u.test(c))?.toUpperCase() || "?";
}
