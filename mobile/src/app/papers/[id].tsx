import { router, useLocalSearchParams } from "expo-router";
import { Pressable, View } from "react-native";
import type { ChapterPage } from "@api";
import { ago, capital } from "@/lib/text";
import { c } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";
import { Card, H1, Icon, Progress, Screen, T, Waiting } from "@/lib/ui";

const TALL = 88;
/** 9c · Every marked paper of a chapter, with the last scores against the goal. */
export default function Papers() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useLoad<ChapterPage>(`chapters/${id}`);
  if (!data) return <Screen back tab="home"><Waiting error={error} retry={reload} /></Screen>;
  const recent = data.papers.slice(-8);
  return (
    <Screen back crumb={`${data.subject.name} · ${data.title}`} tab="home">
      <H1>Marked papers</H1>
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
          <T size={14} weight="semibold">Scores</T>
          <T size={13} color={c.soft}>Goal: {data.goal.threshold} or more, {data.goal.runLength} in a row</T>
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel={`Scores: ${recent.map((p) => `exam ${p.number}, ${p.score}`).join("; ")}`}>
          <View style={{ height: TALL + 18, flexDirection: "row", alignItems: "flex-end", gap: 10 }}>
            <View style={{ position: "absolute", left: 0, right: 0, bottom: (TALL * data.goal.threshold) / 10, borderTopWidth: 1, borderStyle: "dashed", borderColor: c.soft }} />
            {recent.map((p) => (
              <View key={p.id} style={{ flex: 1, alignItems: "center" }}>
                <T size={12} weight="semibold">{p.score}</T>
                <View style={{ width: "100%", maxWidth: 36, height: Math.max(2, (TALL * p.score) / 10), backgroundColor: p.score >= data.goal.threshold ? c.green : c.bar }} />
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
            {recent.map((p) => <T key={p.id} size={12} color={c.soft} style={{ flex: 1, textAlign: "center" }}>E{p.number}</T>)}
          </View>
        </View>
      </Card>
      <T accessibilityRole="header" weight="semibold">All exams · newest first</T>
      {[...data.papers].reverse().map((p) => (
        <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Exam ${p.number}, ${p.score} out of 10, ${ago(p.at)}`} onPress={() => router.push(`/marked/${p.id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderRadius: 2, padding: 14 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <T weight="semibold">Exam {p.number}</T>
              <T weight="bold">{p.score}/10</T>
            </View>
            <Progress value={p.score / 10} />
            <T size={13} color={c.soft}>{capital(ago(p.at))} · {p.questions} questions</T>
          </View>
          <Icon name="next" size={18} color={c.blue} />
        </Pressable>
      ))}
    </Screen>
  );
}
