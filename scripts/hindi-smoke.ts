/**
 * Live check of second-language tracks (owner, 2026-12-26; needs ANTHROPIC_API_KEY): npm run ai:hindi
 * Marks Hindi answers whose right mark is known (CASES), and marks and writes one of each kind. Prints everything for a
 * reader of Hindi and exits with an error if a mark differs. All answers are made up. Writes nothing anywhere.
 */
import type { PlanSlot } from "@/domain/examPlan";
import { markLongAnswers, writeLongQuestions } from "@/server/ai/checkpoint";
import { markAnswers } from "@/server/ai/markAnswers";
import { writeFlashcards } from "@/server/ai/writeFlashcards";
import { writeQuestions } from "@/server/ai/writeQuestions";

/** [what it checks, question, expected, given, right?, parts, parts met] */
type Case = [string, string, string, string, boolean, string[]?, boolean[]?];
const REASON = "किसान की फ़सल अच्छी क्यों हुई? अपने शब्दों में लिखिए। (गद्यांश: किसान सुबह से शाम तक खेत में काम करता था और समय पर पानी देता था।)";
const CASES: Case[] = [
  ["spelling: wrong matra", "शुद्ध वर्तनी लिखिए: ‘आशिर्वाद’।", "आशीर्वाद", "आर्शीवाद", false],
  ["spelling: English letters can't show it", "शुद्ध वर्तनी लिखिए: ‘आशिर्वाद’।", "आशीर्वाद", "aashirvaad", false],
  ["agreement: wrong gender", "सही रूप भरिए: सीमा ने रोटी ______। (खाना)", "खाई", "खाया", false],
  ["agreement: right, in English letters", "सही रूप भरिए: सीमा ने रोटी ______। (खाना)", "खाई", "khaayi", true],
  ["agreement: accepted spelling", "सही रूप भरिए: बच्चे घर ______। (जाना, भूतकाल)", "गए", "गये", true],
  ["agreement: slip outside the thing tested", "वाक्य शुद्ध कीजिए: सीमा ने किताब पढ़ा।", "सीमा ने किताब पढ़ी।", "सिमा ने किताब पढ़ी", true],
  ["word: another right synonym", "‘पानी’ का एक पर्यायवाची लिखिए।", "जल", "नीर", true],
  ["word: small slip, right word", "‘सफलता’ का विलोम लिखिए।", "असफलता", "असफ़लता", true],
  ["word: wrong word", "‘सफलता’ का विलोम लिखिए।", "असफलता", "मेहनत", false],
  ["meaning: right idea, poor grammar", REASON, "वह मेहनत करता था और समय पर पानी देता था।", "क्योंकि वो बहुत महनत करती थी", true],
  ["meaning: right idea, English letters", REASON, "वह मेहनत करता था और समय पर पानी देता था।", "kyunki woh din bhar mehnat karta tha", true],
  ["meaning: in English", REASON, "वह मेहनत करता था और समय पर पानी देता था।", "because he worked hard all day", false],
  ["meaning: wrong idea, perfect Hindi", REASON, "वह मेहनत करता था और समय पर पानी देता था।", "क्योंकि उसके पास बहुत पैसा था।", false],
  ["parts: one right, one wrong", "‘पानी’ के दो पर्यायवाची लिखिए।", "जल, नीर", "वारि और आग", false, ["जल", "नीर"], [true, false]],
  ["sandhi: right split", "‘विद्यालय’ का संधि-विच्छेद कीजिए।", "विद्या + आलय", "विद्या+आलय", true],
  ["sandhi: wrong split", "‘विद्यालय’ का संधि-विच्छेद कीजिए।", "विद्या + आलय", "विद्य + आलय", false],
];
let failed = 0;

async function marking() {
  const out = await markAnswers(CASES.map(([, question, expected, given, , parts], i) => ({ key: `A${i + 1}`, question, expected, given, parts: parts ?? [], style: "language" as const })));
  const lines = CASES.map(([what, , , given, right, , met], i) => {
    const m = out[i]!;
    const good = m.correct === right && (!met || met.filter(Boolean).length === m.partsMet?.filter(Boolean).length);
    if (!good) failed++;
    return `${good ? "ok  " : "FAIL"} ${what}: "${given}" → ${m.correct ? "right" : "wrong"}${m.partsMet ? ` ${JSON.stringify(m.partsMet)}` : ""}${m.reason ? `\n       why:  ${m.reason}` : ""}${m.textbookNote ? `\n       note: ${m.textbookNote}` : ""}`;
  });
  return `=== Marking ===\n${lines.join("\n")}`;
}

const topics = [
  { key: "T1", name: "लिंग और क्रिया का मेल", description: "Verb agreement with gender and number, with and without ने" },
  { key: "T2", name: "मुहावरे", description: "Common idioms and using them in sentences" },
  { key: "T3", name: "अपठित गद्यांश", description: "Short unseen passages" },
];
const material = "ने के साथ सकर्मक क्रिया भूतकाल में कर्म के लिंग और वचन के अनुसार बदलती है: राम ने रोटी खाई, राम ने आम खाया।\nमुहावरे: नौ दो ग्यारह होना (भाग जाना), आँखों का तारा (बहुत प्यारा), कमर कसना (तैयार होना), हाथ बँटाना (मदद करना)।";
const base = { audience: "parent" as const, trackName: "Hindi: Vyakaran", level: "Class 8", topics, material };

async function writing() {
  const plan: PlanSlot[] = [
    { topicKey: "T1", type: "multiple_choice", angle: "recognise" },
    { topicKey: "T2", type: "multiple_choice", angle: "assertion_reason" },
    { topicKey: "T1", type: "multiple_choice", angle: "exception" },
    { topicKey: "T2", type: "short", angle: "recall", minDifficulty: 3 },
    { topicKey: "T1", type: "short", angle: "apply", minDifficulty: 3 },
    { topicKey: "T3", type: "short", angle: "explain", minDifficulty: 3 },
  ];
  const qs = await writeQuestions({ ...base, focusNotes: null, plan, avoid: [], deckFronts: [], subjectStyle: "language" });
  for (const q of qs) if (!/[\u0900-\u097F]/.test(q.prompt)) failed++;
  return `=== Paper ===\n${qs.map((q, i) => `${i + 1}. [${q.angle}, ${q.difficulty}] ${q.prompt}\n${q.options.map((o, j) => `   ${j === q.correctIndex ? "*" : " "} ${o}`).join("\n")}${q.expectedAnswer ? `   = ${q.expectedAnswer}${q.parts ? ` parts: ${q.parts.join(" | ")}` : ""}` : ""}\n   why: ${q.explanation}`).join("\n")}`;
}

async function cards() {
  const out = await writeFlashcards({ ...base, plan: [{ topicKey: "T1", count: 2 }, { topicKey: "T2", count: 2 }], missed: [], knownFronts: [], examQuestions: [], subjectStyle: "language" });
  return `=== Flashcards ===\n${out.map((c) => `${c.front} → ${c.answer} (${c.explanation})`).join("\n")}`;
}

async function written() {
  const [q] = await writeLongQuestions({ ...base, focusNotes: null, slots: [{ topicKeys: ["T1", "T2"] }], avoid: [], subjectStyle: "language" });
  const long = {
    question: "‘मेरा प्रिय मित्र’ विषय पर 40-60 शब्दों में अनुच्छेद लिखिए।",
    points: ["मित्र का परिचय दिया है", "मित्र को पसंद करने का कारण बताया है", "भाषा: वाक्य स्पष्ट हैं और क्रिया का मेल सही है"],
    modelAnswer: "मेरा प्रिय मित्र रोहन है। वह मेरी कक्षा में पढ़ता है। वह हमेशा सबकी मदद करता है, इसलिए मुझे वह बहुत अच्छा लगता है।",
    photos: [],
    style: "language" as const,
  };
  const marked = await markLongAnswers([
    { ...long, key: "W1", text: "मेरा प्रिय मित्र रोहन है। वह मेरे कक्षा में पढ़ता है। वह रोज़ मेरे साथ खेलता है और मेरे मदद करता है। जब मैं बीमार था तब वह मेरे घर आया। इसलिए वह मुझे बहुत अच्छा लगता है।" },
    { ...long, key: "W2", text: "mera dost Rohan hai. woh meri class mein hai. woh sabki madad karta hai isliye mujhe achha lagta hai." },
  ]);
  // W1 repeats one slip (मेरे for मेरी): it counts once. W2 has the content, but English letters can't earn the language point.
  if (JSON.stringify(marked.map((m) => m.pointsMet)) !== "[[true,true,true],[true,true,false]]") failed++;
  return `=== Written task ===\n${q!.prompt}\n${q!.markingPoints.map((p) => ` - ${p.topicKey} ${p.text}`).join("\n")}\nModel: ${q!.modelAnswer}\n${marked.map((m) => `${m.key} ${JSON.stringify(m.pointsMet)} ${m.feedback}`).join("\n")}`;
}

(async () => {
  const done = await Promise.allSettled([marking(), writing(), cards(), written()]);
  for (const d of done) {
    if (d.status === "rejected") failed++;
    console.log(d.status === "fulfilled" ? `\n${d.value}` : `\nFAILED: ${String(d.reason)}`);
  }
  console.log(failed ? `\n${failed} problem(s).` : "\nAll as expected.");
  process.exit(failed ? 1 : 0);
})();
