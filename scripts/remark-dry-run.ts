/**
 * Dry run of humanities marking (owner, 2026-12-15) on a track's real answers, exported read-only to a JSON file:
 *   npm run ai:remark -- tmp/geo/dump.json
 * Marks every typed short answer again with the humanities marker and prints the old and new marks side by side,
 * with parts and textbook notes. Writes nothing anywhere; needs ANTHROPIC_API_KEY.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { readFileSync } from "node:fs";
import { exactMatch } from "@/domain/scoring";
import { markAnswers, type AnswerToMark } from "@/server/ai/markAnswers";

type Item = { position: number; prompt: string; options: string[]; expected_answer: string | null; marks: number; answer: string | null; marks_awarded: number; reason: string | null };
type Dump = { exams: { number: number; checkpoint: boolean; score: number; items: Item[] }[] };

const file = process.argv[2];
if (!file) throw new Error("Give the exported JSON file.");
const dump = JSON.parse(readFileSync(file, "utf8")) as Dump;

const toMark: (AnswerToMark & { exam: number; item: Item })[] = [];
for (const e of dump.exams) {
  if (e.checkpoint) continue;
  for (const item of e.items) {
    const given = (item.answer ?? "").trim();
    if (item.options.length || !given || exactMatch(item.expected_answer ?? "", given)) continue;
    toMark.push({ key: `A${toMark.length + 1}`, question: item.prompt, expected: item.expected_answer ?? "", given, style: "humanities", parts: [], exam: e.number, item });
  }
}

(async () => {
  // One call per exam, as marking does.
  let before = 0;
  let after = 0;
  let available = 0;
  for (const n of [...new Set(toMark.map((t) => t.exam))]) {
    const batch = toMark.filter((t) => t.exam === n);
    const marked = await markAnswers(batch.map(({ key, question, expected, given, style, parts }) => ({ key, question, expected, given, style, parts })));
    console.log(`\n=== Exam ${n} ===`);
    for (const m of marked) {
      const t = batch.find((b) => b.key === m.key)!;
      const outOf = m.partsMet?.length ?? 1;
      const got = m.partsMet ? m.partsMet.filter(Boolean).length : m.correct ? 1 : 0;
      before += t.item.marks_awarded;
      after += got;
      available += outOf;
      const changed = got !== t.item.marks_awarded || outOf !== 1 ? "  <-- changed" : "";
      console.log(`\nQ${t.item.position}. ${t.question}`);
      console.log(`  textbook: ${t.expected}`);
      console.log(`  Agni:     ${t.given}`);
      console.log(`  before ${t.item.marks_awarded}/1   now ${got}/${outOf}${m.partsFound ? ` parts: ${m.partsFound.join(" | ")} ${JSON.stringify(m.partsMet)}` : ""}${changed}`);
      if (m.reason) console.log(`  reason:   ${m.reason}`);
      if (m.textbookNote) console.log(`  NOTE:     ${m.textbookNote}`);
    }
  }
  console.log(`\nTyped short answers re-marked: ${toMark.length}. Marks before ${before}, now ${after} (out of ${available} with parts).`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
