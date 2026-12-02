/**
 * Live check of the missing piece (docs/07-ai.md §9–§10; needs ANTHROPIC_API_KEY):
 *   npm run ai:piece -- <in.json> [out.json]
 * in.json: [{ track, level, topic: { name, description }, misses: [{ exam, question, options, expected, given, reason }] }].
 * For each: finds the repeated mistake, writes the lesson, draws the key idea's picture, checks the lesson, and prints
 * the time and cost. Writes everything to out.json (default tmp/missing-piece-smoke.json).
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { readFileSync, writeFileSync } from "node:fs";
import { gte, sum } from "drizzle-orm";

type In = {
  track: string;
  level: string;
  topic: { name: string; description: string };
  misses: { exam: number; question: string; options?: string[]; expected: string; given: string; reason?: string }[];
};

async function main() {
  const { findMissingPiece, writePieceLesson } = await import("@/server/ai/findMissingPiece");
  const { drawVisuals } = await import("@/server/ai/drawVisuals");
  const { withAiContext } = await import("@/server/ai/usage");
  const { lessonProblems } = await import("@/domain/missingPiece");
  const { db } = await import("@/server/db");
  const { aiUsage } = await import("@/server/db/schema");
  const [file, outFile = "tmp/missing-piece-smoke.json"] = process.argv.slice(2);
  if (!file) throw new Error("usage: npm run ai:piece -- <in.json> [out.json]");
  const cases: In[] = JSON.parse(readFileSync(file, "utf8"));
  const out = [];
  for (const c of cases) {
    const since = new Date();
    const t0 = Date.now();
    const misses = c.misses.map((m, i) => ({ key: `M${i + 1}`, exam: m.exam, question: m.question, options: m.options ?? [], expected: m.expected, given: m.given, reason: m.reason ?? "" }));
    const found = await withAiContext({ purpose: "find_missing_piece", holder: null }, () => findMissingPiece({ trackName: c.track, level: c.level, topic: c.topic, misses }));
    const t1 = Date.now();
    let lesson = null;
    let scene = null;
    let problems: string[] = [];
    if (found.repeated) {
      const ev = misses.filter((m) => found.evidenceKeys.includes(m.key)).map((m, i) => ({ ...m, key: `E${i + 1}` }));
      lesson = await withAiContext({ purpose: "find_missing_piece", holder: null }, () =>
        writePieceLesson({ trackName: c.track, level: c.level, topic: c.topic, mistake: found.mistake, idea: found.idea, misses: ev }),
      );
      problems = lessonProblems({ ...lesson, checks: lesson.checks.slice(0, 4) });
      if (lesson.keyIdea.picture.trim()) {
        const drawn = await withAiContext({ purpose: "draw_visuals", holder: null }, () =>
          drawVisuals({ audience: "parent", trackName: c.track, level: c.level, items: [{ key: "K1", kind: "question", prompt: `${lesson!.keyIdea.title} Picture: ${lesson!.keyIdea.picture}`, options: [], answer: found.idea, explanation: lesson!.points.join(" ") }] }),
        );
        scene = drawn.get("K1") ?? null;
      }
    }
    const [{ cost } = { cost: "0" }] = await db.select({ cost: sum(aiUsage.costUsd) }).from(aiUsage).where(gte(aiUsage.createdAt, since));
    console.log(`\n=== ${c.topic.name}: repeated=${found.repeated} · find ${((t1 - t0) / 1000).toFixed(0)} s · all ${((Date.now() - t0) / 1000).toFixed(0)} s · $${Number(cost).toFixed(3)}`);
    if (found.repeated) {
      console.log(`  mistake: ${found.mistake}\n  idea:    ${found.idea}\n  evidence: ${found.evidenceKeys.join(", ")}`);
      console.log(`  lesson:  "${lesson!.title}" · ${lesson!.checks.length} checks × ${lesson!.checks.map((x) => x.variants.length).join("/")} · picture: ${scene ? `yes, ${scene.steps.length} steps` : lesson!.keyIdea.picture ? "asked, none drawn" : "not asked"}`);
      console.log(`  problems: ${problems.length ? problems.join("; ") : "none"}`);
    }
    out.push({ ...c, found, lesson, scene, problems, cost: Number(cost) });
  }
  writeFileSync(outFile, JSON.stringify(out, null, 2));
  console.log(`\nWrote ${outFile}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
