import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { answeredInEnglish, convertAll, hindiWords, spellOut, suggest, typingMode, wordAt } from "./hindiTyping";

const words = hindiWords(readFileSync("public/hindi/words-1.txt", "utf8").trim().split("\n"));
const nfc = (s: string) => s.normalize("NFC");
const typed = (s: string) => nfc(s.split(" ").map((w) => suggest(w, words)[0]).join(" "));

describe("Hindi typing by sound (owner, 2026-12-26)", () => {
  it("writes everyday Hindi typed in English letters", () => {
    for (const [latin, hindi] of [
      ["kyunki woh din bhar mehnat karta tha", "क्योंकि वह दिन भर मेहनत करता था"],
      ["mera priya mitra Rohan hai", "मेरा प्रिय मित्र रोहन है"],
      ["vah meri kaksha mein padhta hai", "वह मेरी कक्षा में पढ़ता है"],
      ["usne roti khayi aur paani piya", "उसने रोटी खाई और पानी पिया"],
      ["main school nahi gaya", "मैं स्कूल नहीं गया"],
      ["ped par chidiya baithi thi", "पेड़ पर चिड़िया बैठी थी"],
    ] as const) expect(typed(latin)).toBe(nfc(hindi));
  });
  it("keeps the learner's own ending: gender and number are never corrected", () => {
    expect([typed("khaya"), typed("khayi"), typed("khaye")]).toEqual(["खाया", "खाई", "खाए"]);
    expect([typed("ladka"), typed("ladki"), typed("ladke")].map(nfc)).toEqual(["लड़का", "लड़की", "लड़के"].map(nfc));
  });
  it("keeps the ending of nearly every common word, typed the casual way", () => {
    // [typed, meant]: one slip here would change the learner's grammar for them.
    for (const [latin, hindi] of [["socha", "सोचा"], ["sochi", "सोची"], ["bada", "बड़ा"], ["badi", "बड़ी"], ["jaega", "जाएगा"], ["jaegi", "जाएगी"], ["dekhie", "देखिए"], ["chahie", "चाहिए"], ["banai", "बनाई"], ["banaye", "बनाए"], ["ladai", "लड़ाई"], ["mitra", "मित्र"], ["satya", "सत्य"]] as const)
      expect(`${latin} ${typed(latin)}`).toBe(`${latin} ${nfc(hindi)}`);
  });
  it("offers the other likely words, and writes a word it doesn't know as it sounds", () => {
    expect(suggest("ki", words)).toEqual(expect.arrayContaining(["की", "कि"]));
    expect(suggest("navketan", words)[0]).toBe("नवकेतन");
    expect(suggest("", words)).toEqual([]);
  });
  it("suggests no abuse to a child", () => {
    const list = readFileSync("public/hindi/words-1.txt", "utf8");
    expect(list).not.toMatch(/मादर|चोद|भोस|रंडी|गांड/);
  });
});

describe("letter by letter, for spelling questions", () => {
  it("every matra is the learner's own", () => {
    expect(spellOut("aashiirvaad")).toBe("आशीर्वाद");
    expect(spellOut("aashirvaad")).toBe("आशिर्वाद");
    expect(spellOut("kRRiShNa")).toBe("कृष्ण");
    expect(spellOut("chaa~d")).toBe("चाँद");
    expect(nfc(spellOut("laRakii"))).toBe(nfc("लड़की"));
    expect(spellOut("jnyaan")).toBe("ज्ञान");
  });
  it("is used where a letter is the answer, and nowhere else", () => {
    for (const p of ["शुद्ध वर्तनी लिखिए: ‘आशिर्वाद’।", "‘विद्यालय’ का संधि-विच्छेद कीजिए।", "सही मात्रा लगाइए: दिपक"]) expect(typingMode(p)).toBe("spelling");
    for (const p of ["वाक्य शुद्ध कीजिए: सीमा ने किताब पढ़ा।", "अनुच्छेद लिखिए। संकेत बिंदु: घर, स्कूल", "‘पानी’ के दो पर्यायवाची लिखिए।"]) expect(typingMode(p)).toBe("sound");
    expect(answeredInEnglish("‘परिश्रम’ का अर्थ अंग्रेज़ी में लिखिए।")).toBe(true);
    expect(answeredInEnglish("‘परिश्रम’ का अर्थ लिखिए।")).toBe(false);
  });
});

describe("words in an answer", () => {
  it("finds the word at the caret, also after Hindi", () => {
    expect(wordAt("वह mehnat", 9)).toEqual({ start: 3, end: 9, latin: "mehnat" });
    expect(wordAt("वह ", 3)).toBeNull();
  });
  it("converts what is left, except words kept in English letters", () => {
    expect(convertAll("वह TV dekhta", (w) => `<${w}>`, new Set(["TV"]))).toBe("वह TV <dekhta>");
  });
});
