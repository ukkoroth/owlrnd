import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { AppState, BackHandler, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { AnswerValue, Paper, PaperQuestion, SubmitResult } from "@api";
import { api, messageOf } from "@/lib/api";
import { pretty } from "@/lib/text";
import { c, font } from "@/lib/theme";
import { Button, ErrorText, IconButton, T, Waiting } from "@/lib/ui";

const blank = (a?: AnswerValue) => !a || (a.chosenOption === null && !(a.text ?? "").trim());

/** 7b · The exam, one question per view. The whole paper is set at the start; nothing is marked until it is handed in. */
export default function Exam() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const inset = useSafeAreaInsets();
  const [paper, setPaper] = useState<Paper>();
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [at, setAt] = useState(0);
  const [sheet, setSheet] = useState<{ title: string; body: string; canSubmit: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  // Answers the server hasn't confirmed yet. Handing in sends every answer again, so a lost save loses nothing.
  const unsaved = useRef<Record<string, AnswerValue>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      const p = await api<Paper>("GET", `exams/${id}`);
      if (p.status !== "in_progress") return router.replace(`/result/${p.id}`);
      setAnswers(p.answers);
      setAt(Math.max(0, p.questions.findIndex((q) => blank(p.answers[q.id]))));
      setPaper(p);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [id]);
  useEffect(() => void load(), [load]);

  const save = useCallback(async () => {
    const sending = unsaved.current;
    if (!Object.keys(sending).length) return;
    unsaved.current = {};
    try {
      await api("PUT", `exams/${id}/answers`, { answers: sending });
    } catch {
      unsaved.current = { ...sending, ...unsaved.current };
    }
  }, [id]);
  useEffect(() => {
    const timer = setInterval(() => void save(), 5000);
    const state = AppState.addEventListener("change", (s) => void (s !== "active" && save()));
    return () => {
      clearInterval(timer);
      state.remove();
      void save();
    };
  }, [save]);

  const leave = useCallback(() => {
    void save();
    if (router.canGoBack()) router.back();
    else router.replace("/home");
  }, [save]);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (at > 0) setAt(at - 1);
      else leave();
      return true;
    });
    return () => back.remove();
  }, [at, leave]);

  if (!paper) return <View style={{ flex: 1, backgroundColor: c.white, justifyContent: "center", padding: 24 }}><Waiting error={error} retry={() => void load()} /></View>;
  const q = paper.questions[at]!;
  const total = paper.questions.length;
  const answer = (a: AnswerValue) => {
    unsaved.current[q.id] = a;
    setAnswers((all) => ({ ...all, [q.id]: a }));
  };
  const move = (to: number) => {
    void save();
    setAt(to);
  };

  const submit = async () => {
    setBusy(true);
    setFailed(undefined);
    try {
      const res = await api<SubmitResult>("POST", `exams/${id}/submit`, { answers });
      if (res.ok) {
        unsaved.current = {};
        setSheet(null);
        router.replace(`/result/${id}`);
      } else setSheet({ title: res.title, body: res.body, canSubmit: false });
    } catch (e) {
      setFailed(messageOf(e));
    }
    setBusy(false);
  };
  const askSubmit = () => {
    const missing = paper.questions.flatMap((x, i) => (blank(answers[x.id]) ? [i + 1] : []));
    const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0];
    setFailed(undefined);
    setSheet({ title: "Hand in this exam?", body: missing.length ? `${missing.length > 1 ? `Questions ${list} are` : `Question ${list} is`} blank. A blank answer counts as wrong.` : "You've answered every question. You can't change your answers after this.", canSubmit: true });
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, backgroundColor: c.white, paddingTop: inset.top }}>
      <View style={{ flex: 1, width: "100%", maxWidth: 560, alignSelf: "center" }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 8 }}>
          <IconButton name="close" label="Leave the exam; your answers are kept" color={c.paperInk} onPress={leave} />
          <T size={14} weight="semibold" color={c.paperInk} numberOfLines={1} style={{ flex: 1, textAlign: "center" }}>{paper.chapterTitle} · Exam {paper.number}</T>
          <Clock startedAt={paper.startedAt} />
        </View>
        <View accessible accessibilityLabel={`Question ${at + 1} of ${total}; ${paper.questions.filter((x) => !blank(answers[x.id])).length} answered`} style={{ flexDirection: "row", gap: 4, paddingHorizontal: 20, paddingTop: 8 }}>
          {paper.questions.map((x, i) => <View key={x.id} style={{ flex: 1, height: 8, borderRadius: 2, backgroundColor: i === at ? c.white : blank(answers[x.id]) ? c.paperRule : c.paperBlue, borderWidth: i === at ? 2 : 0, borderColor: c.paperBlue }} />)}
        </View>
        <Question key={q.id} q={q} label={`Question ${at + 1} of ${total}`} maths={paper.chapterId.includes("mathematics")} value={answers[q.id]} onChange={answer} />
      </View>
      <View style={{ borderTopWidth: 1, borderTopColor: c.paperRule }}>
        <View style={{ flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 + inset.bottom, width: "100%", maxWidth: 560, alignSelf: "center" }}>
          <Button kind="paper" title="Back" disabled={at === 0} onPress={() => move(at - 1)} style={{ flex: 1 }} />
          {at < total - 1 ? <Button kind="dark" title="Next" onPress={() => move(at + 1)} style={{ flex: 1 }} /> : <Button kind="dark" title="Hand in" onPress={askSubmit} style={{ flex: 1 }} />}
        </View>
      </View>
      <Modal visible={!!sheet} transparent animationType="fade" onRequestClose={() => setSheet(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(17,17,17,0.45)", justifyContent: "flex-end" }}>
          <View accessibilityViewIsModal style={{ backgroundColor: c.white, padding: 24, paddingBottom: 24 + inset.bottom, gap: 14, width: "100%", maxWidth: 560, alignSelf: "center" }}>
            <T accessibilityRole="header" size={20} weight="bold" color={c.paperInk}>{sheet?.title}</T>
            <T color={c.paperSoft} line={1.5}>{sheet?.body}</T>
            {failed && <ErrorText>{failed}</ErrorText>}
            {sheet?.canSubmit && <Button kind="dark" title="Hand in" busy={busy} onPress={() => void submit()} />}
            <Button kind="paper" title={sheet?.canSubmit ? "Keep working" : "Back to the exam"} onPress={() => setSheet(null)} />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

/** Time since the exam was started; not shown for one picked up again hours later. */
function Clock({ startedAt }: { startedAt: string }) {
  const start = useMemo(() => new Date(startedAt).getTime(), [startedAt]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const secs = Math.max(0, Math.floor((now - start) / 1000));
  return <T size={14} color={c.paperSoft} style={{ minWidth: 44, textAlign: "right", paddingRight: 6 }}>{secs < 6000 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : ""}</T>;
}

const FIT = [1, 0.92, 0.84, 0.77, 0.7, 0.55, 0.4];
const SHORT_LABELS = ["Both true, and R explains A", "Both true, but R does not explain A", "A is true, R is false", "A is false, R is true"];

/**
 * One question. An exam page never scrolls (rules §5): when the question is taller than the screen, its type and
 * spacing step down (never below 16) until it fits. Only a phone set to very large text can still need to scroll.
 */
function Question({ q, label, maths, value, onChange }: { q: PaperQuestion; label: string; maths: boolean; value?: AnswerValue; onChange: (a: AnswerValue) => void }) {
  const [room, setRoom] = useState(0);
  const [tall, setTall] = useState(0);
  const [step, setStep] = useState(0);
  const typing = q.type === "short";
  useEffect(() => {
    if (room && tall > room + 1 && step < FIT.length - 1 && !typing) {
      setTall(0);
      setStep(step + 1);
    }
  }, [room, tall, step, typing]);
  const k = FIT[step]!;
  const size = (n: number) => Math.max(16, Math.round(n * k));
  const gap = (n: number) => Math.round(n * k * k);
  const tight = step >= 4 ? 1.25 : 1.4;
  const [assertion, reason] = q.assertionReason ? q.prompt.split("\n").map((l) => l.replace(/^(Assertion \(A\)|Reason \(R\)):\s*/, "")) : [];
  const kind = q.assertionReason ? "Assertion and reason" : typing ? "Short answer · 1 mark" : "1 mark";
  const options = q.assertionReason ? SHORT_LABELS : q.options;

  return (
    <ScrollView style={{ flex: 1 }} scrollEnabled={typing || step === FIT.length - 1} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" onLayout={(e) => setRoom(e.nativeEvent.layout.height)}>
      <View onLayout={(e) => setTall(e.nativeEvent.layout.height)} style={{ padding: 24, paddingTop: gap(24), paddingBottom: gap(16), gap: gap(18) }}>
        <T size={13} weight="semibold" color={c.paperSoft} style={{ letterSpacing: 0.4, textTransform: "uppercase" }}>{label} · {kind}</T>
        {q.assertionReason ? (
          <View style={{ gap: gap(10) }}>
            {step < 3 && <T weight="paper" size={size(18)} color={c.paperInk}>Read both statements, then choose.</T>}
            {([["Assertion (A)", assertion], ["Reason (R)", reason]] as const).map(([h, text]) => (
              <View key={h} style={{ borderWidth: 1, borderColor: c.paperLine, borderRadius: 2, padding: gap(14) }}>
                {step < 3 && <T weight="paperBold" size={size(18)} color={c.paperInk}>{h}</T>}
                <T weight="paper" size={size(18)} line={tight} color={c.paperInk}>
                  {step >= 3 && <T weight="paperBold" size={size(18)} line={tight} color={c.paperInk}>{h}: </T>}
                  {pretty(text ?? "")}
                </T>
              </View>
            ))}
          </View>
        ) : (
          <T weight="paper" size={size(q.prompt.length > 160 ? 20 : 23)} line={tight} color={c.paperInk}>{pretty(q.prompt)}</T>
        )}
        {typing ? (
          <ShortAnswer maths={maths} value={value?.text ?? ""} onChange={(text) => onChange({ chosenOption: null, text })} />
        ) : (
          <View accessibilityRole="radiogroup" style={{ gap: gap(10) }}>
            {options.map((o, i) => {
              const on = value?.chosenOption === i;
              return (
                <Pressable key={i} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={`${"abcd"[i]}: ${pretty(o)}`} onPress={() => onChange({ chosenOption: i, text: null })} style={{ minHeight: Math.max(44, Math.round((q.assertionReason ? 50 : 60) * k)), flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 15, paddingVertical: gap(8), borderWidth: on ? 2 : 1, margin: on ? 0 : 1, borderColor: on ? c.paperBlue : c.paperLine, borderRadius: 2, backgroundColor: on ? c.paperTint : c.white }}>
                  <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: on ? c.paperBlue : "#8A8880", backgroundColor: on ? c.paperBlue : c.white, alignItems: "center", justifyContent: "center" }}>
                    <T size={14} weight="semibold" color={on ? c.white : c.paperSoft}>{"abcd"[i]}</T>
                  </View>
                  <T weight="paper" size={size(q.assertionReason ? 17 : 19)} line={1.3} color={c.paperInk} style={{ flex: 1 }}>{pretty(o)}</T>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const KEYS = ["^", "×", "÷", "−", "√", "/"];
function ShortAnswer({ maths, value, onChange }: { maths: boolean; value: string; onChange: (v: string) => void }) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const shown = pretty(value);
  return (
    <View style={{ gap: 8 }}>
      <T size={14} weight="semibold" color={c.paperInk}>Your answer</T>
      <TextInput ref={input} accessibilityLabel="Your answer" value={value} onChangeText={onChange} multiline maxLength={500} autoCorrect={false} autoCapitalize={maths ? "none" : "sentences"} maxFontSizeMultiplier={1.3} style={{ minHeight: 56, maxHeight: 130, borderWidth: 2, borderColor: c.paperBlue, borderRadius: 2, paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.paper, fontSize: 20, color: c.paperInk, textAlignVertical: "top" }} />
      {maths && (
        <View style={{ flexDirection: "row", gap: 6 }}>
          {KEYS.map((key) => (
            <Pressable key={key} accessibilityRole="button" accessibilityLabel={key === "^" ? "Power" : key} onPress={() => { onChange(value + key); input.current?.focus(); }} style={{ flex: 1, maxWidth: 52, minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.paperLine, borderRadius: 2 }}>
              <T size={17} color={c.paperInk}>{key === "^" ? "xⁿ" : key}</T>
            </Pressable>
          ))}
        </View>
      )}
      {maths && shown !== value && <T weight="paper" size={18} color={c.paperInk}>Reads as: {shown}</T>}
      <T size={13} color={c.paperSoft}>A word, a number with its unit, or a short line is enough.{maths ? " For a power, type 3^4." : ""}</T>
    </View>
  );
}
