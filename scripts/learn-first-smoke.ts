/**
 * Live check of Learn first (docs/07-ai.md §13; needs ANTHROPIC_API_KEY):
 *   npm run ai:learn -- [chemistry|hindi|poem|social|geography|weak-maths|weak-hindi] [out.json]
 * Writes one part of a chapter: its lessons, their pictures its recall questions, the easier exam and a bridge exam, side by side, and prints the time and
 * cost. "poem" is a Hindi chapter whose text isn't in the material, so nothing may be quoted or made up from it.
 * The "weak-" ones write a round on weak topics from (made-up) wrong answers.
 * Everything goes to out.json (default tmp/learn-first-smoke-<subject>.json).
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });

import { writeFileSync } from "node:fs";
import { gte, sum } from "drizzle-orm";
import type { SubjectStyle } from "@/domain/subjectStyle";
import type { PractisedTopic } from "@/server/ai/writeLessons";

const CARBON = `Carbon has atomic number 6, so its electronic configuration is 2, 4. It has four valence electrons. It cannot easily gain four electrons to form C4- (a nucleus of six protons would hold ten electrons) nor lose four to form C4+ (too much energy is needed). Carbon shares its valence electrons with other atoms. Bonds formed by sharing an electron pair are covalent bonds. In methane, CH4, carbon shares one electron with each of four hydrogen atoms. Covalent compounds have low melting and boiling points and mostly do not conduct electricity. Carbon forms bonds with other carbon atoms (catenation), giving chains, branched chains and rings. Tetravalency lets it bond with four other atoms. Compounds with only single bonds between carbon atoms are saturated; those with double or triple bonds are unsaturated. Ethane is C2H6, ethene C2H4, ethyne C2H2.`;

const GRAMMAR = `ने के साथ सकर्मक क्रिया भूतकाल में कर्म के लिंग और वचन के अनुसार बदलती है: राम ने रोटी खाई, राम ने आम खाया। ने के बिना क्रिया कर्ता के अनुसार बदलती है: सीमा जाती है, राम जाता है।
मुहावरे: नौ दो ग्यारह होना (भाग जाना), आँखों का तारा (बहुत प्यारा), कमर कसना (तैयार होना), हाथ बँटाना (मदद करना)।
उपसर्ग शब्द के पहले जुड़ता है: अ + सफल = असफल, बे + घर = बेघर। प्रत्यय शब्द के बाद जुड़ता है: दुकान + दार = दुकानदार, मीठा + आस = मिठास।`;

const REVOLT = `In 1857 a revolt spread across north India against the rule of the East India Company. Causes: the Company took over states such as Awadh (1856) and, under the Doctrine of Lapse of Governor-General Dalhousie, states whose ruler died without a natural heir, such as Jhansi. Peasants and zamindars resented high land revenue. Sepoys were unhappy about pay, allowances and conditions. The new Enfield rifle's cartridges were believed to be greased with the fat of cows and pigs. On 29 March 1857 Mangal Pandey was at Barrackpore; he was hanged on 8 April. On 10 May the sepoys at Meerut rose, marched to Delhi and proclaimed Bahadur Shah Zafar their leader. The revolt spread to Kanpur (Nana Saheb), Lucknow (Begum Hazrat Mahal) and Jhansi (Rani Lakshmibai). The Company recaptured Delhi in September 1857 and the revolt was over by 1859. In 1858 the British Parliament passed an Act that moved the powers of the Company to the British Crown; the Governor-General was given the title of Viceroy.`;

const SOIL = `The thin layer of grainy substance covering the surface of the earth is called soil. It is made up of organic matter, minerals and weathered rocks. Weathering is the breaking up and decay of exposed rocks by temperature change, frost action, plants, animals and people. The major factors of soil formation are the nature of the parent rock and climate; others are relief (slope), organisms and time. It takes hundreds of years to make one centimetre of soil. A soil profile shows layers: top soil with humus and vegetation, sub soil with sand, silt and clay, weathered rock material, and parent rock at the bottom. Deforestation, overgrazing, overuse of chemical fertilisers, rain wash, landslides and floods harm soil. Methods of conservation: mulching (covering bare ground between plants with straw, which keeps moisture in), contour ploughing (ploughing parallel to the contours of a slope, which slows water flowing down), terrace farming (broad flat steps on steep slopes, which reduce run-off), and shelter belts (rows of trees that check wind).`;

type Subject = { trackName: string; level: string; subjectStyle: SubjectStyle; material: string; topics: { key: string; name: string; description: string }[]; later: string[]; practised?: PractisedTopic[] };
const SUBJECTS: Record<string, Subject> = {
  chemistry: {
    trackName: "Chemistry: Carbon and its compounds",
    level: "Class 10",
    subjectStyle: "science",
    material: CARBON,
    topics: [
      { key: "L1", name: "Covalent bonding in carbon", description: "Why carbon shares electrons" },
      { key: "L2", name: "Versatile nature of carbon", description: "Catenation and tetravalency" },
      { key: "L3", name: "Saturated and unsaturated compounds", description: "Single, double and triple bonds" },
    ],
    later: ["Functional groups", "Soaps and detergents"],
  },
  hindi: {
    trackName: "Hindi: Vyakaran",
    level: "Class 8",
    subjectStyle: "language",
    material: GRAMMAR,
    topics: [
      { key: "L1", name: "ने और क्रिया का मेल", description: "Verb agreement with and without ने" },
      { key: "L2", name: "उपसर्ग और प्रत्यय", description: "Prefixes and suffixes" },
      { key: "L3", name: "मुहावरे", description: "Common idioms and their use" },
    ],
    later: ["संधि", "समास"],
  },
  poem: {
    trackName: "Hindi: ध्वनि",
    level: "Class 8",
    subjectStyle: "language",
    material: "Chapter: ध्वनि, a poem by सूर्यकांत त्रिपाठी 'निराला'.",
    topics: [
      { key: "L1", name: "कविता का भाव", description: "The main feeling of the poem" },
      { key: "L2", name: "शब्दार्थ", description: "Word meanings" },
    ],
    later: [],
  },
  social: {
    trackName: "History: The Revolt of 1857",
    level: "Class 8",
    subjectStyle: "humanities",
    material: REVOLT,
    topics: [
      { key: "L1", name: "Causes of the revolt", description: "Rulers, peasants and sepoys" },
      { key: "L2", name: "How the revolt spread", description: "Meerut, Delhi and the centres of the revolt" },
      { key: "L3", name: "What changed after 1858", description: "From Company to Crown" },
    ],
    later: ["Social reform in the nineteenth century"],
  },
  geography: {
    trackName: "Geography: Soil",
    level: "Class 8",
    subjectStyle: "humanities",
    material: SOIL,
    topics: [
      { key: "L1", name: "How soil forms", description: "Weathering, factors and the soil profile" },
      { key: "L2", name: "Soil conservation", description: "What harms soil and how it is protected" },
    ],
    later: ["Water resources"],
  },
  "weak-maths": {
    trackName: "Maths: Linear equations in one variable",
    level: "Class 8",
    subjectStyle: "science",
    material: `An equation of the form (ax + b)/(cx + d) = p/q is solved by cross multiplication: q(ax + b) = p(cx + d). Example: (x + 7)/(3x + 16) = 4/7 gives 7(x + 7) = 4(3x + 16), 7x + 49 = 12x + 64, x = -3. An inequation uses <, >, ≤ or ≥. Adding or subtracting the same number on both sides keeps the sign; multiplying or dividing both sides by a negative number reverses it: -x > 5 gives x < -5. The replacement set is the set the values of x are taken from; the solution set is the set of those values that make the inequation true. For x < 3 with x a whole number the solution set is {0, 1, 2}; with x a natural number it is {1, 2}.`,
    topics: [
      { key: "L1", name: "Cross multiplication", description: "Equations with one fraction on each side" },
      { key: "L2", name: "Linear inequalities and solution sets", description: "Replacement set and solution set" },
      { key: "L3", name: "Solving linear inequalities", description: "Including multiplying or dividing by a negative number" },
    ],
    later: [],
    practised: [
      { key: "L1", before: null, mistakes: [{ question: "Solve (2x + 1)/(x + 4) = 3/2.", right: "x = 10", given: "x = 11" }, { question: "Solve (x - 2)/(x + 5) = 1/3.", right: "x = 5.5", given: "3x - 2 = x + 5, x = 3.5" }, { question: "Solve (3x + 2)/5 = (x - 1)/2.", right: "x = -9", given: "6x + 2 = 5x - 1, x = -3" }] },
      { key: "L2", before: null, mistakes: [{ question: "Write the solution set of x < 4 if x is a whole number.", right: "{0, 1, 2, 3}", given: "{1, 2, 3}" }, { question: "Write the solution set of x ≤ 3 if x is a natural number.", right: "{1, 2, 3}", given: "{1, 2}" }, { question: "What is a replacement set?", right: "The set from which the values of x are taken", given: null }] },
      { key: "L3", before: null, mistakes: [{ question: "Solve -3x > 12.", right: "x < -4", given: "x > -4" }, { question: "Solve 5 - 2x ≤ 11.", right: "x ≥ -3", given: "x ≤ -3" }] },
    ],
  },
  "weak-hindi": {
    trackName: "Hindi: Vyakaran",
    level: "Class 8",
    subjectStyle: "language",
    material: GRAMMAR,
    topics: [
      { key: "L1", name: "ने और क्रिया का मेल", description: "Verb agreement with and without ने" },
      { key: "L2", name: "मुहावरे", description: "Common idioms and their use" },
    ],
    later: [],
    practised: [
      { key: "L1", before: { idea: "With ने, the verb matches the object; without ने, it matches the doer.", example: "मैंने किताब पढ़ी।" }, mistakes: [{ question: "राम ने रोटी ___। (खाना)", right: "खाई", given: "खाया" }, { question: "मोहन ने चिट्ठी ___। (लिखना)", right: "लिखी", given: "लिखा" }] },
      { key: "L2", before: null, mistakes: [{ question: "'नौ दो ग्यारह होना' का अर्थ लिखिए।", right: "भाग जाना", given: "ginti karna" }, { question: "'कमर कसना' का अर्थ लिखिए।", right: "तैयार होना", given: null }] },
    ],
  },
};

async function main() {
  const { writeLessons } = await import("@/server/ai/writeLessons");
  const { writeRecall } = await import("@/server/ai/writeRecall");
  const { drawVisuals } = await import("@/server/ai/drawVisuals");
  const { writeQuestions } = await import("@/server/ai/writeQuestions");
  const { withAiContext } = await import("@/server/ai/usage");
  const { learnExamPlan } = await import("@/domain/learnFirst");
  const { db } = await import("@/server/db");
  const { aiUsage } = await import("@/server/db/schema");
  const name = process.argv[2] ?? "chemistry";
  const subject = SUBJECTS[name];
  if (!subject) throw new Error(`Choose one of: ${Object.keys(SUBJECTS).join(", ")}`);
  const outFile = process.argv[3] ?? `tmp/learn-first-smoke-${name}.json`;
  const { topics, later, material, practised, ...base } = { ...subject, audience: "parent" as const };
  const since = new Date();
  const t0 = Date.now();
  const took = () => `${((Date.now() - t0) / 1000).toFixed(0)} s`;
  const lessons = await withAiContext({ purpose: "write_lessons", holder: null }, () => writeLessons({ ...base, topics, earlier: [], later, material, practised }));
  console.log(`lessons written at ${took()}`);
  const taught = lessons.map((l) => `${l.lesson.idea}\n${l.lesson.explain.join("\n")}\nRemember: ${l.lesson.remember.join("; ")}`).join("\n\n");
  const [scenes, questions, bridge, recall] = await Promise.all([
    withAiContext({ purpose: "draw_visuals", holder: null }, () =>
      // One call per lesson, side by side, so the check stays short; the app draws a part's pictures in one call.
      Promise.all(lessons.filter((l) => l.picture).map((l) => drawVisuals({ ...base, items: [{ key: l.topicKey, kind: "lesson" as const, prompt: `${l.lesson.idea} Picture: ${l.picture}`, options: [], answer: l.lesson.idea, explanation: l.lesson.explain.join(" ") }] }))),
    ).then((r) => (console.log(`pictures drawn at ${took()}`), Object.fromEntries(r.flatMap((m) => [...m])))),
    withAiContext({ purpose: "write_exam", holder: null }, () =>
      writeQuestions({ ...base, topics, focusNotes: "", material: `[Lessons the student has just had: ask only what these teach]\n${taught}\n\n${material}`, plan: learnExamPlan(topics.map((t) => t.key), []), avoid: [], deckFronts: [] }),
    ).then((r) => (console.log(`exam written at ${took()}`), r)),
    withAiContext({ purpose: "write_exam", holder: null }, () =>
      writeQuestions({ ...base, topics, focusNotes: "", material: `[Lessons the student has just had: ask only what these teach]\n${taught}\n\n${material}`, plan: learnExamPlan(topics.map((t) => t.key), [], true), avoid: [], deckFronts: [] }),
    ).then((r) => (console.log(`bridge exam written at ${took()}`), r)),
    withAiContext({ purpose: "write_lessons", holder: null }, () =>
      writeRecall({ trackName: base.trackName, level: base.level, subjectStyle: base.subjectStyle, lessons: lessons.map((l) => ({ key: l.topicKey, topic: topics.find((t) => t.key === l.topicKey)!.name, lesson: l.lesson })) }),
    ).then((r) => (console.log(`recall questions written at ${took()}`), r)),
  ]);
  const [{ cost } = { cost: "0" }] = await db.select({ cost: sum(aiUsage.costUsd) }).from(aiUsage).where(gte(aiUsage.createdAt, since));
  writeFileSync(outFile, JSON.stringify({ lessons, recall, scenes, questions, bridge }, null, 2));
  console.log(`all ${took()} · $${Number(cost).toFixed(3)} · wrote ${outFile}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
