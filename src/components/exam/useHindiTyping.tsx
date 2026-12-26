"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { answeredInEnglish, convertAll, hindiWords, spellOut, suggest, typingMode, wordAt, type HindiWords } from "@/domain/hindiTyping";

/**
 * Hindi typing in an answer box (owner, 2026-12-26: on by default for typed answers). A word in English letters turns
 * into Devanagari at the space after it; the row under the box shows the other likely words while it is typed.
 * Everything happens in the browser: nothing typed is sent anywhere to be converted.
 */
const WORDS_URL = "/hindi/words-1.txt";
const SETTING = "owlrnd:hindi-typing";

// The word list, fetched once per page, by the first Hindi box.
let words: HindiWords | null = null;
let fetching: Promise<void> | null = null;
const wordsReady = new Set<() => void>();
function fetchWords() {
  fetching ??= fetch(WORDS_URL)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
    .then((t) => {
      words = hindiWords(t.trim().split("\n"));
      wordsReady.forEach((f) => f());
    })
    .catch(() => {
      fetching = null; // offline: words stay in English letters, which are marked too; the next box tries again
    });
}
const useWords = () =>
  useSyncExternalStore(
    (f) => {
      wordsReady.add(f);
      return () => wordsReady.delete(f);
    },
    () => words,
    () => null,
  );

// On or off, for every box at once, kept on this device.
let setting: boolean | null = null;
const settingChanged = new Set<() => void>();
function readSetting() {
  if (setting === null) {
    try {
      setting = window.localStorage.getItem(SETTING) !== "off";
    } catch {
      setting = true;
    }
  }
  return setting;
}
function writeSetting(on: boolean) {
  setting = on;
  try {
    window.localStorage.setItem(SETTING, on ? "on" : "off");
  } catch {}
  settingChanged.forEach((f) => f());
}
const useSetting = () =>
  useSyncExternalStore(
    (f) => {
      settingChanged.add(f);
      return () => settingChanged.delete(f);
    },
    readSetting,
    () => true,
  );

type Box = HTMLInputElement | HTMLTextAreaElement;
type Props = { on: boolean; prompt: string; value: string; maxLength: number; measure: boolean; onText: (text: string) => void; onBlurText: () => void };

export function useHindiTyping({ on: hindi, prompt, value, maxLength, measure, onText, onBlurText }: Props) {
  const list = useWords();
  const wanted = useSetting();
  const english = answeredInEnglish(prompt);
  const [englishOverride, setEnglishOverride] = useState(false);
  const on = hindi && wanted && (!english || englishOverride);
  const mode = typingMode(prompt);
  const boxRef = useRef<Box | null>(null);
  const [caret, setCaret] = useState<number | null>(null);
  /** Where the caret goes once a converted text is on screen. */
  const moveTo = useRef<number | null>(null);
  /** The last word converted, so Backspace straight after it brings the typed letters back. */
  const last = useRef<{ text: string; caret: number; start: number; latin: string; put: string } | null>(null);
  /** Words the learner wants in English letters. */
  const keep = useRef(new Set<string>());

  useEffect(() => {
    if (on && !measure && mode === "sound") fetchWords();
  }, [on, measure, mode]);

  useLayoutEffect(() => {
    if (moveTo.current === null) return;
    const at = moveTo.current;
    moveTo.current = null;
    if (document.activeElement === boxRef.current) boxRef.current?.setSelectionRange(at, at);
  }, [value]);

  const choices = (latin: string): string[] => (mode === "spelling" ? [spellOut(latin)] : list ? suggest(latin, list) : []);
  const active = on && !measure && caret !== null ? wordAt(value, caret) : null;
  const offered = active && !keep.current.has(active.latin) ? choices(active.latin) : [];

  /** Puts `put` in place of the letters from `start` to `end`; the caret lands after it and `tail`. */
  const replace = (text: string, start: number, end: number, put: string, tail = "", added = "") => {
    const latin = text.slice(start, end);
    const next = text.slice(0, start) + put + tail + added + text.slice(end + tail.length);
    if (next.length > maxLength) return onText(text);
    const at = start + put.length + tail.length + added.length;
    moveTo.current = at;
    last.current = put === latin ? null : { text: next, caret: at, start, latin, put };
    setCaret(at);
    onText(next);
  };

  const onChange = (e: React.ChangeEvent<Box>) => {
    const text = e.target.value;
    const at = e.target.selectionStart ?? text.length;
    boxRef.current = e.target;
    setCaret(at);
    const ended = text.length > value.length && /[\s,.!?;:।"')\-+]/.test(text[at - 1] ?? "");
    // While a phone's keyboard is still composing a word, leave it alone.
    if (on && ended && !(e.nativeEvent as InputEvent).isComposing) {
      // Earlier words too: some may have been typed before the word list arrived, or pasted.
      const before = text.slice(0, at - 1);
      const word = wordAt(before, before.length);
      const head = convertAll(before.slice(0, word?.start ?? before.length), (w) => choices(w)[0] ?? w, keep.current);
      const put = word && !keep.current.has(word.latin) ? (choices(word.latin)[0] ?? word.latin) : (word?.latin ?? "");
      if (head + put !== before) return replace(head + (word?.latin ?? "") + text.slice(at - 1), head.length, head.length + (word?.latin.length ?? 0), put, text[at - 1]!);
    }
    onText(text);
  };

  const onKeyDown = (e: React.KeyboardEvent<Box>) => {
    const l = last.current;
    if (!l || e.key !== "Backspace" || value !== l.text || e.currentTarget.selectionStart !== l.caret || e.currentTarget.selectionEnd !== l.caret) {
      if (e.key.length === 1) last.current = null;
      return;
    }
    // Back to the letters typed; they stay so until the learner changes them.
    e.preventDefault();
    last.current = null;
    keep.current.add(l.latin);
    const at = l.start + l.latin.length;
    moveTo.current = at;
    setCaret(at);
    onText(value.slice(0, l.start) + l.latin + value.slice(l.caret));
  };

  const onBlur = () => {
    setCaret(null);
    if (on && (mode === "spelling" || list)) {
      const done = convertAll(value, (w) => choices(w)[0] ?? w, keep.current);
      if (done !== value && done.length <= maxLength) return onText(done);
    }
    onBlurText();
  };

  const pick = (put: string) => {
    if (!active) return;
    if (put === active.latin) keep.current.add(put);
    // A picked word is finished, so the next can be typed straight away.
    replace(value, active.start, active.end, put, "", value[active.end] === undefined ? " " : "");
    boxRef.current?.focus();
  };

  /** Words already there in English letters were meant so: an earlier visit, or Hindi typing was off. */
  const keepWhatIsThere = () => value.match(/[A-Za-z~]+/g)?.forEach((w) => keep.current.add(w));
  const visited = useRef(false);

  const toggle = () => {
    if (!on) keepWhatIsThere();
    if (english && wanted) setEnglishOverride((v) => !v);
    else writeSetting(!wanted);
    boxRef.current?.focus();
  };

  const chip = "flex h-11 shrink-0 items-center rounded px-2.5 font-paper text-[17px] hover:bg-black/5";
  const strip = !hindi ? null : (
    // One row of a fixed height, in the measured copy too, so the page never grows while typing (rules §5).
    <div data-hindi-typing={mode === "spelling" || list ? "ready" : "loading"} className="mt-1 flex h-11 max-w-[640px] items-center gap-1 overflow-hidden whitespace-nowrap font-sans text-[13px] text-paper-muted">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        tabIndex={measure ? -1 : undefined}
        onMouseDown={(e) => e.preventDefault()}
        onClick={toggle}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded pr-2 hover:underline"
      >
        <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded border font-paper text-[15px] ${on ? "border-paper-select bg-paper-select text-white" : "border-paper-circle"}`}>
          अ
        </span>
        Hindi typing {on ? "on" : "off"}
      </button>
      {offered.length > 0 && active ? (
        <span role="group" aria-label="Words for what you typed" className="flex min-w-0 items-center overflow-x-auto">
          {[...offered, ...(mode === "sound" ? [active.latin] : [])].map((w, i) => (
            <button key={w} type="button" lang={w === active.latin ? "en" : "hi"} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(w)} className={`${chip} ${i === 0 ? "font-bold text-paper-select" : "text-paper-ink"}`}>
              {w}
            </button>
          ))}
        </span>
      ) : on ? (
        <span className="min-w-0 overflow-x-auto">{mode === "spelling" ? "aa ा · ii ी · uu ू · T ट · D ड · N ण · R ड़ · M ं · ~ ँ" : "mehnat + space → मेहनत"}</span>
      ) : null}
    </div>
  );

  return {
    strip,
    placeholder: !hindi || !on ? undefined : mode === "spelling" ? "Spell it exactly" : "Type in English letters or Hindi",
    box: {
      onChange,
      onKeyDown,
      onBlur,
      onFocus: () => {
        if (!visited.current) keepWhatIsThere();
        visited.current = true;
      },
      onSelect: (e: React.SyntheticEvent<Box>) => {
        boxRef.current = e.currentTarget;
        if (hindi && document.activeElement === e.currentTarget) setCaret(e.currentTarget.selectionStart);
      },
    },
  };
}
