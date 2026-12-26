/**
 * Hindi typing (owner, 2026-12-26): words typed in English letters become Devanagari, in the browser, with nothing sent
 * anywhere. Two ways:
 * - `suggest`: the way people really type Hindi ("mehnat", "ladkiyan"), matched by sound against a list of common words;
 * - `spellOut`: letter by letter, for questions that test spelling, so every matra is the learner's own choice.
 */

type Token = { s: string; vowel: boolean };

const HALANT = "्";
const NUKTA = "़";

// ── Letter by letter ────────────────────────────────────────────────────────
const CONSONANTS: Record<string, string> = {
  k: "क", kh: "ख", g: "ग", gh: "घ", ch: "च", c: "च", chh: "छ", Ch: "छ", j: "ज", jh: "झ", T: "ट", Th: "ठ", D: "ड", Dh: "ढ", N: "ण",
  t: "त", th: "थ", d: "द", dh: "ध", n: "न", p: "प", ph: "फ", b: "ब", bh: "भ", m: "म", y: "य", r: "र", l: "ल", v: "व", w: "व",
  sh: "श", Sh: "ष", S: "ष", s: "स", h: "ह", z: "ज" + NUKTA, f: "फ" + NUKTA, q: "क" + NUKTA, R: "ड" + NUKTA, Rh: "ढ" + NUKTA, x: "क्ष", jny: "ज्ञ",
};
/** [on its own, as a matra] */
const VOWELS: Record<string, [string, string]> = {
  a: ["अ", ""], aa: ["आ", "ा"], A: ["आ", "ा"], i: ["इ", "ि"], ii: ["ई", "ी"], ee: ["ई", "ी"], I: ["ई", "ी"], u: ["उ", "ु"], uu: ["ऊ", "ू"], oo: ["ऊ", "ू"], U: ["ऊ", "ू"],
  RRi: ["ऋ", "ृ"], e: ["ए", "े"], ai: ["ऐ", "ै"], o: ["ओ", "ो"], au: ["औ", "ौ"], ou: ["औ", "ौ"],
};
const SIGNS: Record<string, string> = { M: "ं", "~": "ँ", H: "ः" };
const SPELL = new RegExp([...Object.keys(CONSONANTS), ...Object.keys(VOWELS), ...Object.keys(SIGNS)].sort((a, b) => b.length - a.length).join("|") + "|.", "gsu");

/** "aashiirvaad" → "आशीर्वाद", "aashirvaad" → "आशिर्वाद": exactly the letters typed. */
export function spellOut(latin: string): string {
  let out = "";
  let open = false; // the last letter is a consonant still waiting for its vowel
  for (const t of latin.match(SPELL) ?? []) {
    if (CONSONANTS[t]) {
      out += (open ? HALANT : "") + CONSONANTS[t];
      open = true;
    } else if (VOWELS[t]) {
      out += VOWELS[t][open ? 1 : 0];
      open = false;
    } else {
      out += SIGNS[t] ?? t;
      open = false;
    }
  }
  return out;
}

const LETTER = "chh|(?!chh)[kgcjtdpbs]h|[kgcjtdpbs](?!h)|[fhlmnqrvwxyz]";
const PAIR = new RegExp(`(${LETTER})(?=(${LETTER}))`, "g");

/** A word the list doesn't have (a name, a rare word), as such words are usually written: "Rohan" → "रोहन". */
function guess(latin: string): string {
  const w = latin
    .toLowerCase()
    .replace(/([aeiou])y(?=i|e)/g, "$1")
    .replace(/iyan$/, "iyaa~")
    .replace(/on$/, "oM")
    .replace(/[mn](?=[bp])|n(?=[kgcjtd])/g, "M")
    .replace(/a$/, "aa")
    .replace(/([^aeiou])i$/, "$1ii")
    .replace(/([^aeiou])u$/, "$1uu");
  // Two consonants together have a silent अ between them ("navketan"), but for the usual pairs ("mitra", "pustak").
  return spellOut(w.replace(PAIR, (c, _, next: string) => (c === next || /^[ryvw]$/.test(next) || (/^sh?$/.test(c) && /^(?:[tkpnm]|th)$/.test(next)) || c + next === "cch" ? c : `${c}a`)));
}

/** Spellings the sound rules can't reach: chat short forms, and English words written in Hindi. */
const USUAL: Record<string, string> = Object.fromEntries(
  `woh:वह voh:वह wo:वो yeh:यह ye:ये mai:मैं main:मैं me:में mein:में mei:में hu:हूँ hun:हूँ hoon:हूँ h:है hai:है hain:हैं hum:हम nhi:नहीं nahi:नहीं nahin:नहीं kyu:क्यों kyun:क्यों kyon:क्यों kyunki:क्योंकि kyuki:क्योंकि kyonki:क्योंकि
  priya:प्रिय aur:और or:और maa:माँ ma:माँ ki:की ka:का ke:के ko:को se:से ne:ने par:पर bhi:भी hi:ही to:तो toh:तो na:न bahut:बहुत bohot:बहुत acha:अच्छा achha:अच्छा accha:अच्छा achchha:अच्छा usne:उसने unhone:उन्होंने inhone:इन्होंने
  school:स्कूल police:पुलिस doctor:डॉक्टर teacher:टीचर train:ट्रेन bus:बस hospital:अस्पताल computer:कंप्यूटर mobile:मोबाइल phone:फ़ोन internet:इंटरनेट cricket:क्रिकेट football:फुटबॉल match:मैच team:टीम class:क्लास film:फ़िल्म
  park:पार्क market:मार्केट station:स्टेशन cycle:साइकिल car:कार time:टाइम table:टेबल bag:बैग pencil:पेंसिल copy:कॉपी january:जनवरी february:फ़रवरी march:मार्च april:अप्रैल may:मई june:जून july:जुलाई august:अगस्त september:सितंबर
  october:अक्टूबर november:नवंबर december:दिसंबर india:इंडिया delhi:दिल्ली`
    .split(/\s+/)
    .map((p) => p.split(":") as [string, string]),
);

// ── By sound ────────────────────────────────────────────────────────────────
const DEVA: Record<string, string> = {
  क: "k", ख: "kh", ग: "g", घ: "gh", ङ: "n", च: "ch", छ: "chh", ज: "j", झ: "jh", ञ: "n", ट: "t", ठ: "th", ड: "d", ढ: "dh", ण: "n", त: "t", थ: "th", द: "d", ध: "dh", न: "n",
  प: "p", फ: "ph", ब: "b", भ: "bh", म: "m", य: "y", र: "r", ल: "l", ळ: "l", व: "v", श: "sh", ष: "sh", स: "s", ह: "h",
};
const WITH_NUKTA: Record<string, string> = { ड: "R", ढ: "Rh", ज: "z", फ: "f" };
const DEVA_VOWELS: Record<string, string> = {
  अ: "a", आ: "A", "ा": "A", इ: "i", "ि": "i", ई: "I", "ी": "I", उ: "u", "ु": "u", ऊ: "U", "ू": "U", ए: "e", "े": "e", ऐ: "E", "ै": "E", ओ: "o", "ो": "o", औ: "O", "ौ": "O", ऑ: "o", "ॉ": "o", ऍ: "E", "ॅ": "E",
};

/** A written word as sounds: "मेहनत" → m e h a n a t. The silent last अ is left out; one inside stays, cheap to skip. */
function sounds(word: string): Token[] {
  const w = word.normalize("NFD");
  const out: Token[] = [];
  let open = false;
  const close = () => {
    if (open) out.push({ s: "a", vowel: true });
    open = false;
  };
  for (let i = 0; i < w.length; i++) {
    const nukta = w[i + 1] === NUKTA;
    const c = w[i]!;
    if (c === "ज" && w[i + 1] === HALANT && w[i + 2] === "ञ") {
      close();
      out.push({ s: "g", vowel: false }, { s: "y", vowel: false });
      i += 2;
      open = true;
    } else if (DEVA[c]) {
      close();
      out.push({ s: (nukta && WITH_NUKTA[c]) || DEVA[c], vowel: false });
      if (nukta) i++;
      open = true;
    } else if (c === "ऋ" || c === "ृ") {
      if (c === "ऋ") close();
      open = false;
      out.push({ s: "r", vowel: false }, { s: "i", vowel: true });
    } else if (DEVA_VOWELS[c]) {
      if (/[अ-औ]/.test(c)) close(); // a vowel of its own, not a matra
      open = false;
      out.push({ s: DEVA_VOWELS[c], vowel: true });
    } else if (c === HALANT) open = false;
    else if (c === "ं" || c === "ँ") {
      close();
      out.push({ s: "~", vowel: false });
    } else if (c === "ः") {
      close();
      out.push({ s: "h", vowel: false });
    }
  }
  // Only a one-letter word says its last अ ("न" = "na").
  if (open && out.length === 1) out.push({ s: "a", vowel: true });
  return out;
}

const TYPED = /chh|ch|ksh|kh|gh|jh|th|dh|ph|bh|sh|aa|ai|ay(?![aeiou])|au|aw|ee|ea|ei|ey(?![aeiou])|ii|oo|ou|ow|uu|[a-z]/g;
const TYPED_AS: Record<string, string> = { c: "k", q: "k", w: "v", aa: "A", ee: "I", ii: "I", ea: "I", oo: "U", uu: "U", ai: "E", ay: "E", ei: "ei", ey: "ei", au: "O", ou: "O", aw: "O", ow: "O" };
const isVowel = (s: string) => /^(?:[aAiIuUeEoO]|ei)$/.test(s);

function typedSounds(latin: string): Token[] {
  return (latin.toLowerCase().match(TYPED) ?? []).flatMap((t) => (t === "x" || t === "ksh" ? ["k", "sh"] : [TYPED_AS[t] ?? t])).map((s) => ({ s, vowel: isVowel(s) }));
}

/** What it costs to read a typed sound as a written one. Pairs not listed: 1.4 between vowels, 3 between consonants. */
const NEAR: Record<string, number> = {};
const near = (cost: number, pairs: string) => pairs.split(" ").forEach((p) => (NEAR[p] = cost));
near(0, "f:ph ph:f"); // "typed:written"
near(0.1, "j:z z:j ei:e ei:E");
near(0.15, "r:R d:R rh:Rh dh:Rh e:e i:I u:U a:A n:~");
near(0.3, "u:a m:~ s:sh ch:chh e:E ai:E o:O I:i U:u E:e");
near(0.5, "O:o e:i i:e u:o o:u sh:s e:I k:kh g:gh t:th d:dh p:ph b:bh j:jh b:v E:I");
near(0.7, "A:a e:a a:u i:a E:a O:a O:U v:b R:r o:a a:o th:d");
near(1.1, "a:e a:i kh:k gh:g th:t dh:d ph:p bh:b jh:j chh:ch");
near(0.7, "o:U e:A y:i i:y I:y u:v v:u v:o o:v v:U");
const swap = (t: string, w: string) => (t === w ? 0 : (NEAR[`${t}:${w}`] ?? (isVowel(t) !== isVowel(w) ? 3 : isVowel(t) ? 1.4 : 3)));

/** How far the typed sounds are from a word's. */
function distance(typed: Token[], word: Token[]): number {
  const skipTyped = (i: number) => {
    const t = typed[i]!;
    if (!t.vowel && typed[i - 1]?.s === t.s) return 0.15; // "chitthi", "acchha"
    if (t.s === "a" && i === typed.length - 1 && /^[ryv]$/.test(typed[i - 1]?.s ?? "") && typed[i - 2] && !typed[i - 2]!.vowel) return 0.1; // "mitra", "satya"
    if (t.s === "a") return i === typed.length - 1 ? 0.7 : 0.6; // "yoga", "karama"
    if (t.s === "h") return 0.8;
    // "khayi", "khaye", "chahiye": the y only joins the vowels of खाई, खाए, चाहिए.
    if (t.s === "y" && typed[i - 1]?.vowel && /^[iIe]$/.test(typed[i + 1]?.s ?? "")) return 0.1;
    return t.s === "y" || t.s === "n" ? 1 : t.vowel ? 1.4 : 2.5;
  };
  const skipWord = (j: number) => {
    const w = word[j]!;
    if (w.s === "a") return j === 0 ? 2 : 0.2; // "karta" for करता
    if (w.s === "~") return 0.6; // "yahan" may drop it: "yaha"
    if (!w.vowel && (word[j - 1]?.s === w.s || word[j + 1]?.s === `${w.s}h`)) return 0.2; // "bacha" for बच्चा, "achha" for अच्छा
    return w.s === "y" || w.s === "h" ? 0.9 : w.vowel ? 1.6 : 2.5;
  };
  // The last vowel carries gender and number (खाया, खाई, खाए), so it is never quietly swapped for another.
  const end = word.length - (word.at(-1)?.s === "~" ? 2 : 1);
  const pair = (i: number, j: number) => {
    if (i === typed.length - 1 && j === end && typed[i]!.s === "a" && word[j]!.s === "A") return 0; // "socha" is सोचा
    const cost = swap(typed[i]!.s, word[j]!.s);
    return i === typed.length - 1 && j === end && (cost > 0.35 || (typed[i]!.s === "E" && word[j]!.s === "e")) ? cost + 1 : cost;
  };
  let row = [0];
  for (let j = 0; j < word.length; j++) row.push(row[j]! + skipWord(j));
  for (let i = 0; i < typed.length; i++) {
    const next = [row[0]! + skipTyped(i)];
    for (let j = 0; j < word.length; j++) {
      next.push(Math.min(row[j]! + pair(i, j), row[j + 1]! + skipTyped(i), next[j]! + skipWord(j)));
    }
    row = next;
  }
  return row[word.length]!;
}

/** The consonants alone, loosely (no h, n or y, which are often left out), to find words worth comparing. */
const LOOSE: Record<string, string> = { kh: "k", gh: "g", chh: "c", ch: "c", jh: "j", z: "j", th: "t", dh: "d", R: "r", Rh: "r", ph: "p", f: "p", bh: "b", sh: "s", v: "v" };
const frame = (tokens: Token[]) => {
  let out = "";
  for (const { s, vowel } of tokens) {
    if (vowel || s === "~" || s === "n" || s === "h" || s === "y") continue;
    const c = LOOSE[s] ?? s;
    if (!out.endsWith(c)) out += c;
  }
  return out;
};

export type HindiWords = { byFrame: Map<string, { word: string; sounds: Token[]; rank: number }[]> };

/** The list of common words (most used first), ready to match. */
export function hindiWords(list: string[]): HindiWords {
  const byFrame: HindiWords["byFrame"] = new Map();
  list.forEach((word, rank) => {
    const s = sounds(word);
    const keys = new Set([frame(s)]);
    // ड़ is typed as r or d; a bindu before प, ब, म as m.
    if (s.some((t) => t.s === "R" || t.s === "Rh")) keys.add(frame(s.map((t) => (t.s === "R" || t.s === "Rh" ? { s: "d", vowel: false } : t))));
    if (s.some((t) => t.s === "~")) keys.add(frame(s.map((t) => (t.s === "~" ? { s: "m", vowel: false } : t))));
    for (const k of keys) byFrame.set(k, [...(byFrame.get(k) ?? []), { word, sounds: s, rank }]);
  });
  return { byFrame };
}

/** Used more often is worth a little sound: the 10th word beats the 10,000th by about 1.1. */
const RANK_WEIGHT = 0.4;
/** Further than this from every word, per typed letter: a name or a word not on the list, so `guess` comes first. */
const TOO_FAR = 0.22;
/** Further than this, the best word on the list is probably another word: what was typed is put in as it sounds. */
const DOUBTFUL = 1.1;

/** The likeliest words for what was typed, best first; the first is the one put in. */
export function suggest(latin: string, words: HindiWords, n = 4): string[] {
  const typed = typedSounds(latin);
  if (!typed.length) return [];
  const usual = USUAL[latin.toLowerCase()]?.normalize("NFC");
  const guessed = guess(latin).normalize("NFC");
  const seen = new Set<string>(usual ? [usual] : []);
  // A last "ai" is ऐ ("hai"), but as often आई ("ladai") or अय ("jai").
  const readings = [{ typed, extra: 0 }];
  if (/[^aeiou]ai$/i.test(latin)) {
    for (const end of [["A", "I"], ["a", "y"]]) readings.push({ typed: [...typed.slice(0, -1), ...end.map((s) => ({ s, vowel: isVowel(s) }))], extra: 0.1 });
  }
  const found = (words.byFrame.get(frame(typed)) ?? [])
    .map((w) => ({ word: w.word, far: Math.min(...readings.map((r) => r.extra + distance(r.typed, w.sounds))), rank: w.rank }))
    .filter((w) => w.far <= 0.6 + typed.length * TOO_FAR)
    .sort((a, b) => a.far + Math.log10(a.rank + 10) * RANK_WEIGHT - (b.far + Math.log10(b.rank + 10) * RANK_WEIGHT))
    .filter((w) => !seen.has(w.word) && seen.add(w.word));
  const doubtful = !!found[0] && found[0].far > DOUBTFUL;
  const listed = found.map((w) => w.word);
  const own = seen.has(guessed) ? [] : [guessed];
  return [...(usual ? [usual] : []), ...(doubtful ? [...own, ...listed] : [...listed, ...own])].slice(0, n);
}

// ── In an answer box ────────────────────────────────────────────────────────
export type TypingMode = "sound" | "spelling";

/** A question on spelling (or on joining sounds, where one matra is the answer) gets no help with its matras. */
export const typingMode = (prompt: string): TypingMode =>
  /वर्तनी|वर्तनियाँ|मात्रा|अनुस्वार|अनुनासिक|चंद्रबिंदु|चन्द्रबिन्दु|बिंदु लगा|नुक्ता|शुद्ध शब्द|शब्दों? को शुद्ध|संधि|सन्धि|spelling/iu.test(prompt) ? "spelling" : "sound";

/** A question answered in English starts with Hindi typing off. */
export const answeredInEnglish = (prompt: string) => /अंग्रेजी|in english/iu.test(prompt.normalize("NFD").replaceAll(NUKTA, ""));

const WORD_BEFORE = /[A-Za-z~]+$/;

/** The word in English letters that ends at `caret`. */
export function wordAt(text: string, caret: number): { start: number; end: number; latin: string } | null {
  const m = text.slice(0, caret).match(WORD_BEFORE);
  if (!m || !/[A-Za-z]/.test(m[0])) return null;
  return { start: caret - m[0].length, end: caret, latin: m[0] };
}

/** Every word still in English letters turned into Devanagari, except those the learner chose to keep. */
export function convertAll(text: string, convert: (latin: string) => string, keep: ReadonlySet<string>): string {
  return text.replace(/[A-Za-z~]+/g, (w) => (keep.has(w) || !/[A-Za-z]/.test(w) ? w : convert(w)));
}
