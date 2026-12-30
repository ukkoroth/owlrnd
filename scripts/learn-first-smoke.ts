/**
 * Live check of Learn first (docs/07-ai.md §13; needs ANTHROPIC_API_KEY):
 *   npm run ai:learn -- [out.json]
 * Writes one part of a class 10 chemistry chapter: three lessons, their pictures and the easier exam, side by side, and
 * prints the time and cost. Everything goes to out.json (default tmp/learn-first-smoke.json).
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { writeFileSync } from "node:fs";
import { gte, sum } from "drizzle-orm";

const MATERIAL = `Carbon has atomic number 6, so its electronic configuration is 2, 4. It has four valence electrons. It cannot easily gain four electrons to form C4- (a nucleus of six protons would hold ten electrons) nor lose four to form C4+ (too much energy is needed). Carbon shares its valence electrons with other atoms. Bonds formed by sharing an electron pair are covalent bonds. In methane, CH4, carbon shares one electron with each of four hydrogen atoms. Covalent compounds have low melting and boiling points and mostly do not conduct electricity. Carbon forms bonds with other carbon atoms (catenation), giving chains, branched chains and rings. Tetravalency lets it bond with four other atoms. Compounds with only single bonds between carbon atoms are saturated; those with double or triple bonds are unsaturated. Ethane is C2H6, ethene C2H4, ethyne C2H2.`;

async function main() {
  const { writeLessons } = await import("@/server/ai/writeLessons");
  const { drawVisuals } = await import("@/server/ai/drawVisuals");
  const { writeQuestions } = await import("@/server/ai/writeQuestions");
  const { withAiContext } = await import("@/server/ai/usage");
  const { learnExamPlan } = await import("@/domain/learnFirst");
  const { db } = await import("@/server/db");
  const { aiUsage } = await import("@/server/db/schema");
  const outFile = process.argv[2] ?? "tmp/learn-first-smoke.json";
  const topics = [
    { key: "L1", name: "Covalent bonding in carbon", description: "Why carbon shares electrons" },
    { key: "L2", name: "Versatile nature of carbon", description: "Catenation and tetravalency" },
    { key: "L3", name: "Saturated and unsaturated compounds", description: "Single, double and triple bonds" },
  ];
  const base = { audience: "parent" as const, trackName: "Chemistry: Carbon and its compounds", level: "Class 10", subjectStyle: "science" as const };
  const since = new Date();
  const t0 = Date.now();
  const took = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;
  const lessons = await withAiContext({ purpose: "write_lessons", holder: null }, () => writeLessons({ ...base, topics, earlier: [], later: ["Functional groups", "Soaps and detergents"], material: MATERIAL }));
  console.log(`lessons written at ${took()}`);
  const taught = lessons.map((l) => `${l.lesson.idea}\n${l.lesson.explain.join("\n")}\nRemember: ${l.lesson.remember.join("; ")}`).join("\n\n");
  const [scenes, questions] = await Promise.all([
    withAiContext({ purpose: "draw_visuals", holder: null }, () =>
      drawVisuals({ ...base, items: lessons.filter((l) => l.picture).map((l) => ({ key: l.topicKey, kind: "question" as const, prompt: `${l.lesson.idea} Picture: ${l.picture}`, options: [], answer: l.lesson.idea, explanation: l.lesson.explain.join(" ") })) }),
    ).then((r) => (console.log(`pictures drawn at ${took()}`), Object.fromEntries(r))),
    withAiContext({ purpose: "write_exam", holder: null }, () =>
      writeQuestions({ ...base, topics, focusNotes: "", material: `[Lessons the student has just had: ask only what these teach]\n${taught}\n\n${MATERIAL}`, plan: learnExamPlan(["L1", "L2", "L3"], []), avoid: [], deckFronts: [] }),
    ).then((r) => (console.log(`exam written at ${took()}`), r)),
  ]);
  const [{ cost } = { cost: "0" }] = await db.select({ cost: sum(aiUsage.costUsd) }).from(aiUsage).where(gte(aiUsage.createdAt, since));
  writeFileSync(outFile, JSON.stringify({ lessons, scenes, questions }, null, 2));
  console.log(`all ${took()} · $${Number(cost).toFixed(3)} · wrote ${outFile}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
