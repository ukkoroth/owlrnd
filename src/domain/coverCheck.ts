import { z } from "zod";
import { rules } from "@/config/rules";
import { COVER_COLORS, COVER_SIZE, type Cover } from "./trackCover";

const n = z.number().finite();
const ink = z.enum(COVER_COLORS);
const look = { fill: ink.optional(), stroke: ink.optional(), sw: n.optional(), o: n.optional() };
const shape = z.discriminatedUnion("t", [
  z.object({ t: z.literal("circle"), x: n, y: n, r: n, ...look }).strict(),
  z.object({ t: z.literal("ellipse"), x: n, y: n, rx: n, ry: n, turn: n.optional(), ...look }).strict(),
  z.object({ t: z.literal("rect"), x: n, y: n, w: n, h: n, round: n.optional(), ...look }).strict(),
  z.object({ t: z.literal("line"), x1: n, y1: n, x2: n, y2: n, stroke: ink, sw: n.optional(), o: n.optional() }).strict(),
  z.object({ t: z.literal("path"), d: z.string(), ...look }).strict(),
  z.object({ t: z.literal("text"), x: n, y: n, s: z.string(), size: n, fill: ink, italic: z.boolean().optional() }).strict(),
]);
const coverSchema = z.object({ shapes: z.array(shape) }).strict();

export type CoverCheck = { ok: true; cover: Cover } | { ok: false; errors: string[] };

const length = (s: string) => [...s.replace(/\p{M}/gu, "")].length;

/** Everything a drawing must keep to before it is stored. Problems are worded for the AI, which gets one retry. */
export function checkCover(raw: unknown): CoverCheck {
  const parsed = coverSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.slice(0, 6).map((i) => `${i.path.join(".") || "drawing"}: ${i.message}`) };
  const { shapes } = parsed.data;
  const C = rules.covers;
  const errors: string[] = [];
  const [W, H] = COVER_SIZE;
  if (shapes.length < 2 || shapes.length > C.maxShapes) errors.push(`use 2 to ${C.maxShapes} shapes`);
  const texts = shapes.filter((s) => s.t === "text");
  if (texts.length > C.maxTexts) errors.push(`at most ${C.maxTexts} texts`);
  // The widest and tallest the drawing reaches, so that it isn't a dot in the middle.
  let [left, right, top, bottom]: number[] = [W, 0, H, 0];
  shapes.forEach((s, i) => {
    const where = `shape ${i + 1} (${s.t})`;
    const box = (x1: number, y1: number, x2: number, y2: number) => {
      if (x1 < -1 || y1 < -1 || x2 > W + 1 || y2 > H + 1) errors.push(`${where} reaches outside the ${W} × ${H} canvas`);
      [left, right, top, bottom] = [Math.min(left!, x1), Math.max(right!, x2), Math.min(top!, y1), Math.max(bottom!, y2)];
    };
    if ("sw" in s && s.sw !== undefined && (s.sw < 1.5 || s.sw > 12)) errors.push(`${where}: sw must be 1.5–12`);
    if ("o" in s && s.o !== undefined && (s.o < 0.15 || s.o > 1)) errors.push(`${where}: o must be 0.15–1`);
    if (s.t !== "text" && s.t !== "line" && !s.fill && !s.stroke) errors.push(`${where} needs a fill or a stroke`);
    switch (s.t) {
      case "circle": if (s.r <= 0) errors.push(`${where}: r must be above 0`); box(s.x - s.r, s.y - s.r, s.x + s.r, s.y + s.r); break;
      case "ellipse": {
        if (s.rx <= 0 || s.ry <= 0) errors.push(`${where}: rx and ry must be above 0`);
        const a = ((s.turn ?? 0) * Math.PI) / 180;
        const hw = Math.hypot(s.rx * Math.cos(a), s.ry * Math.sin(a)), hh = Math.hypot(s.rx * Math.sin(a), s.ry * Math.cos(a));
        box(s.x - hw, s.y - hh, s.x + hw, s.y + hh);
        break;
      }
      case "rect": if (s.w <= 0 || s.h <= 0) errors.push(`${where}: w and h must be above 0`); box(s.x, s.y, s.x + s.w, s.y + s.h); break;
      case "line": box(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.max(s.x1, s.x2), Math.max(s.y1, s.y2)); break;
      case "path": {
        if (!/^M[MLHVQTCAZ0-9.,\s-]+$/.test(s.d) || s.d.length > 700) { errors.push(`${where}: d starts with M and uses only the capital letters M L H V Q T C A Z and numbers, at most 700 characters`); break; }
        const at = pathPoints(s.d);
        if (!at) errors.push(`${where}: d has a command with the wrong count of numbers`);
        else box(Math.min(...at.map((p) => p[0])), Math.min(...at.map((p) => p[1])), Math.max(...at.map((p) => p[0])), Math.max(...at.map((p) => p[1])));
        break;
      }
      case "text": {
        const k = length(s.s.trim());
        if (k < 1 || k > C.maxText) errors.push(`${where}: a text is 1–${C.maxText} characters`);
        if (s.size < 14 || s.size > 60) errors.push(`${where}: size must be 14–60`);
        box(s.x - k * s.size * 0.28, s.y - s.size * 0.75, s.x + k * s.size * 0.28, s.y + s.size * 0.1);
        break;
      }
    }
  });
  if (!errors.length && (right! - left! < 60 || bottom! - top! < 60)) errors.push("the drawing is too small: let it fill most of the canvas, with a margin of about 8");
  return errors.length ? { ok: false, errors: [...new Set(errors)].slice(0, 10) } : { ok: true, cover: parsed.data };
}

const ARGS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, A: 7, Z: 0 };
/** The end points of a path of capital-letter commands; null when a command has the wrong count of numbers. */
function pathPoints(d: string): [number, number][] | null {
  const out: [number, number][] = [];
  let at: [number, number] = [0, 0];
  for (const [, c, rest] of d.matchAll(/([MLHVQTCAZ])([^MLHVQTCAZ]*)/g)) {
    const v = (rest!.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);
    const k = ARGS[c!]!;
    if (k === 0 ? v.length : !v.length || v.length % k) return null;
    for (let i = 0; i < v.length; i += k) {
      const a = v.slice(i, i + k);
      at = c === "H" ? [a[0]!, at[1]] : c === "V" ? [at[0], a[0]!] : [a[k - 2]!, a[k - 1]!];
      out.push(at);
    }
  }
  return out.length ? out : null;
}

/** A drawing written as JSON text by the AI. */
export function parseCover(json: string): CoverCheck {
  try {
    return checkCover(JSON.parse(json));
  } catch {
    return { ok: false, errors: ["the drawing is not valid JSON"] };
  }
}

