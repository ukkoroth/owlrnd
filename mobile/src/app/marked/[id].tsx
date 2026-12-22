import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { MarkedQuestion, Result } from "@api";
import { pretty } from "@/lib/text";
import { c } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";
import { Screen, T, Waiting } from "@/lib/ui";

type Show = "all" | "wrong" | "right";
/** 9b · The marked paper: every question, the answer given, the right one and why. */
export default function Marked() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: r, error, reload } = useLoad<Result>(`exams/${id}/result`);
  const [show, setShow] = useState<Show>("all");
  if (!r || r.status === "marking") return <Screen back bg={c.white}><Waiting error={error} retry={reload} /></Screen>;
  const right = r.questions.filter((q) => q.correct).length;
  const tabs: [Show, string][] = [["all", `All ${r.questions.length}`], ["wrong", `Not correct ${r.questions.length - right}`], ["right", `Correct ${right}`]];
  return (
    <Screen back crumb={`${r.chapterTitle} · Exam ${r.number}`} bg={c.white} gap={18}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <T accessibilityRole="header" size={24} weight="bold" color={c.paperInk}>Marked paper</T>
        <T size={22} weight="bold" color={c.paperBlue}>{r.score}/10</T>
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {tabs.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: show === k }} onPress={() => setShow(k)} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 13, borderWidth: 1, borderColor: show === k ? c.paperBlue : c.paperLine, borderRadius: 2, backgroundColor: show === k ? c.paperBlue : c.white }}>
            <T size={13} weight="semibold" color={show === k ? c.white : c.paperInk}>{label}</T>
          </Pressable>
        ))}
      </View>
      {r.questions.map((q, i) => (show === "all" || q.correct === (show === "right") ? <Item key={q.id} q={q} n={i + 1} /> : null))}
      {show === "wrong" && right === r.questions.length && <T color={c.paperSoft}>Nothing here: every answer was right.</T>}
    </Screen>
  );
}

function Item({ q, n }: { q: MarkedQuestion; n: number }) {
  const given = q.given.text?.trim();
  return (
    <View style={{ gap: 10, paddingBottom: 18, borderBottomWidth: 1, borderBottomColor: c.paperRule }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
        <T size={13} color={c.paperSoft} style={{ flex: 1 }}>{q.topic}</T>
        <T size={13} weight="semibold" color={q.correct ? c.paperBlue : c.red}>{q.correct ? "✓ Correct · 1 of 1" : "✗ Not correct · 0 of 1"}</T>
      </View>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <T weight="paperBold" size={17} color={c.paperInk}>{n}.</T>
        <T weight="paper" size={17} color={c.paperInk} style={{ flex: 1 }}>{pretty(q.prompt)}</T>
      </View>
      {q.type === "multiple_choice" ? (
        <View style={{ gap: 8 }}>
          {q.options.map((o, i) => {
            const yours = q.given.chosenOption === i;
            const correct = q.correctOption === i;
            const tone = correct ? c.paperBlue : yours ? c.redBar : "#8A8880";
            const note = yours ? "Your answer" : correct ? "Correct answer" : "";
            return (
              <View key={i} accessible accessibilityLabel={`${"abcd"[i]}: ${pretty(o)}. ${note}${yours && !correct ? ", not correct" : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: correct ? 2 : 1, borderColor: tone, backgroundColor: yours ? tone : c.white, alignItems: "center", justifyContent: "center" }}>
                  <T size={12} weight="semibold" color={yours ? c.white : correct ? c.paperBlue : c.paperSoft}>{"abcd"[i]}</T>
                </View>
                <T weight="paper" size={16} line={1.3} color={c.paperInk} style={{ flex: 1 }}>{pretty(o)}</T>
                {!!note && <T size={12} weight="semibold" color={correct ? c.paperBlue : c.red}>{note}</T>}
              </View>
            );
          })}
          {q.given.chosenOption === null && <T size={13} color={c.red}>You left this blank.</T>}
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          <Line label="Your answer" text={given ? pretty(given) : "Left blank"} color={q.correct ? c.paperBlue : c.red} />
          {(!q.correct || given?.toLowerCase() !== q.answer?.toLowerCase()) && <Line label={q.correct ? "Model answer" : "Correct answer"} text={pretty(q.answer ?? "")} color={c.paperBlue} />}
        </View>
      )}
      {!!q.note && <T size={14} weight="medium" color={c.paperInk}>{q.note}</T>}
      <View style={{ backgroundColor: c.paperNote, borderLeftWidth: 3, borderLeftColor: c.paperLine, padding: 12 }}>
        <T size={14} line={1.5} color={c.paperSoft}>{pretty(q.explanation)}</T>
      </View>
    </View>
  );
}

const Line = ({ label, text, color }: { label: string; text: string; color: string }) => (
  <View style={{ flexDirection: "row", gap: 10 }}>
    <T size={13} color={c.paperSoft} style={{ width: 100, paddingTop: 2 }}>{label}</T>
    <T weight="paperBold" size={16} color={color} style={{ flex: 1 }}>{text}</T>
  </View>
);
