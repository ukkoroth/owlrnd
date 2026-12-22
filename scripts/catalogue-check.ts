import fs from "node:fs";
import path from "node:path";
import { copiedRuns, validateChapter, type CatalogueChapter } from "../src/domain/catalogue";

/**
 * Checks question-bank files: npx tsx scripts/catalogue-check.ts [file…] (all of them without arguments).
 * With the textbook's text in private/textbooks (never committed), it also checks that nothing is copied from it.
 */
const dir = path.join(process.cwd(), "src/content/catalogue");
const books: Record<string, string> = { mathematics: "hegp1", science: "hecu1", social_science: "hees1" };
const files = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));
let failed = false;
for (const f of files) {
  const c = JSON.parse(fs.readFileSync(f, "utf8")) as CatalogueChapter;
  const errors = validateChapter(c);
  const book = path.join(process.cwd(), `private/textbooks/cbse-${c.classLevel}/${books[c.subject]}${String(c.number).padStart(2, "0")}.txt`);
  const qs = c.topics.flatMap((t) => t.questions);
  if (fs.existsSync(book)) {
    const texts = c.topics.flatMap((t) => [
      ...t.questions.flatMap((q) => [q.prompt, q.explanation, q.answer ?? "", ...(q.options ?? [])].map((text) => ({ id: q.id, text }))),
      ...t.cards.flatMap((k) => [k.front, k.answer, k.explanation].map((text) => ({ id: k.id, text }))),
    ]);
    errors.push(...copiedRuns(texts, fs.readFileSync(book, "utf8")));
  }
  const positions = [0, 1, 2, 3].map((i) => qs.filter((q) => q.correctIndex === i && q.angle !== "assertion_reason").length);
  console.log(`${errors.length ? "FAIL" : "ok  "} ${c.id} "${c.title}": ${c.topics.length} topics, ${qs.length} questions, ${c.topics.reduce((n, t) => n + t.cards.length, 0)} cards, right option at ${positions.join("/")}`);
  for (const e of errors) console.log(`   ${e}`);
  failed ||= errors.length > 0;
}
process.exit(failed ? 1 : 0);
