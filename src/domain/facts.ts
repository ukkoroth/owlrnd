import { rules } from "@/config/rules";
import type { Scene } from "./visualScene";

/**
 * A fact from history before an exam paper (owner, 2026-12-11; preview tmp/history-facts-preview): a short story
 * behind one of the track's topics, with a picture. Pure rules here; storage and AI in server/facts.ts.
 */

/** A real picture (copied from Wikimedia Commons, with the credit its licence asks for) or a drawn one. */
export type FactPicture =
  | { kind: "photo"; fileKey: string; contentType: string; width: number; height: number; author: string; licence: string; sourceUrl: string }
  | { kind: "drawn"; scene: Scene };

export type WrittenFact = { topic: string; kind: string; when: string; title: string; body: string; pictureQuery: string | null };

/** Statuses of a paper that has been handed in: a fact is shown while it is marked (owner, 2026-12-12). */
export const HANDED_IN = ["submitted", "marking", "marked"] as const;

/**
 * While this exam is marked? Every nth exam on the track (never the first), not a test prep round, only once handed
 * in, and no fact on this track yet today. (Until 2026-12-12 the fact came before the paper; learners skipped it.)
 */
export function factDue(e: { number: number; status: string; testPrep: boolean; shownToday: boolean }, every = rules.facts.everyNthExam): boolean {
  if (!rules.facts.enabled || e.testPrep || !(HANDED_IN as readonly string[]).includes(e.status) || e.shownToday) return false;
  return e.number > 1 && e.number % every === 0;
}

/**
 * Which fact: one not shown or flagged yet, on a topic in this paper if any, the learner's weakest of those first
 * (`weakest` lists topic names, weakest first); otherwise any, in the order written.
 */
export function pickFact<F extends { topic: string; position: number; shownAt: Date | null; flaggedAt: Date | null }>(
  facts: F[],
  paperTopics: string[],
  weakest: string[],
): F | null {
  const open = facts.filter((f) => !f.shownAt && !f.flaggedAt).sort((a, b) => a.position - b.position);
  if (!open.length) return null;
  const rank = (t: string) => {
    const i = weakest.indexOf(t);
    return i < 0 ? weakest.length : i;
  };
  const inPaper = open.filter((f) => paperTopics.includes(f.topic)).sort((a, b) => rank(a.topic) - rank(b.topic) || a.position - b.position);
  return inPaper[0] ?? open[0]!;
}

/** Problems with the AI's facts, for one retry: topics must be the track's own, and text short enough for one card. */
export function factProblems(facts: WrittenFact[], topics: string[]): string[] {
  const errs: string[] = [];
  if (!facts.length) errs.push("No facts were written.");
  facts.forEach((f, i) => {
    const n = `Fact ${i + 1}`;
    if (!topics.includes(f.topic)) errs.push(`${n}: topic "${f.topic}" is not one of the track's topics; use a topic name exactly as given.`);
    if (!f.title.trim() || f.title.length > rules.facts.maxTitle) errs.push(`${n}: the title must be 1 to ${rules.facts.maxTitle} characters.`);
    if (!f.body.trim() || f.body.length > rules.facts.maxBody) errs.push(`${n}: the story must be 1 to ${rules.facts.maxBody} characters.`);
    if (!f.when.trim() || f.when.length > 60) errs.push(`${n}: "when" must be a short year and place, at most 60 characters.`);
  });
  return errs;
}

/** Commons licence names we may show with a credit line: public domain, CC0, CC BY and CC BY-SA (any version). */
export function licenceAllowed(name: string): boolean {
  const n = name.trim().toLowerCase();
  if (!n || n.includes("-nc") || n.includes("-nd") || n.includes("fair use")) return false;
  return rules.facts.licences.some((l) => n === l || n.startsWith(`${l} `) || (l === "public domain" && n.startsWith("public domain")) || (l === "pd" && n.startsWith("pd-")));
}
