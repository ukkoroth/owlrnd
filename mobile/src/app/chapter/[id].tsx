import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { ChapterPage, Paper, TopicStatus } from "@api";
import { api, messageOf } from "@/lib/api";
import { count } from "@/lib/text";
import { c } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";
import { Button, Card, ErrorText, H1, Icon, LinkText, Progress, Screen, T, Waiting } from "@/lib/ui";

const STATUS: Record<TopicStatus, { text: string; bg: string; fg: string; bar: string }> = {
  mastered: { text: "Mastered", bg: c.green, fg: c.white, bar: c.green },
  strong: { text: "Strong", bg: c.blue, fg: c.white, bar: c.blue },
  on_track: { text: "On track", bg: c.tint, fg: c.brand, bar: c.blue },
  needs_work: { text: "Needs work", bg: c.redWash, fg: c.red, bar: c.blue },
  not_tried: { text: "Not tried", bg: c.wash, fg: c.soft, bar: c.blue },
};

/** 6 · A chapter: its topics, marked papers, flashcards and the next exam. */
export default function Chapter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, reload } = useLoad<ChapterPage>(`chapters/${id}`);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  if (!data) return <Screen back tab="home"><Waiting error={error} retry={reload} /></Screen>;
  const { goal, next } = data;

  const start = async () => {
    if (next?.state === "marking") return router.push(`/result/${next.examId}`);
    setBusy(true);
    setFailed(undefined);
    try {
      const paper = await api<Paper>("POST", `chapters/${id}/exams`);
      router.push(`/exam/${paper.id}`);
    } catch (e) {
      setFailed(messageOf(e));
    }
    setBusy(false);
  };
  const label = next && (next.state === "marking" ? `Exam ${next.number} is being marked` : next.state === "in_progress" ? `Continue Exam ${next.number}` : `Start Exam ${next.number} · ${next.questions} questions`);

  return (
    <Screen
      back
      crumb={`${data.subject.name} · Chapter ${data.number}`}
      tab="home"
      footer={
        <>
          {failed && <ErrorText>{failed}</ErrorText>}
          {data.cardsDue > 0 && (
            <Pressable accessibilityRole="button" onPress={() => router.push(`/cards/${id}`)} style={{ minHeight: 48, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: c.blue, borderRadius: 2, backgroundColor: c.white }}>
              <Icon name="cards" size={18} color={c.brand} />
              <T weight="semibold" color={c.brand}>Practise · {count(data.cardsDue, "flashcard")}</T>
            </Pressable>
          )}
          {label && <Button title={label} busy={busy} onPress={() => void start()} />}
        </>
      }
    >
      <View style={{ gap: 4 }}>
        <H1 size={24}>{data.title}</H1>
        <T size={14} color={c.soft}>{next ? `Goal: every topic mastered · ${goal.mastered} of ${goal.topics} so far` : "Goal reached"}</T>
      </View>
      {!next && <Card style={{ backgroundColor: "#EAF5EB", borderColor: c.green }}><T weight="medium" color={c.green}>You reached this chapter's goal: every topic mastered, and {goal.threshold} or more in {goal.runLength} exams in a row.</T></Card>}
      <Card style={{ paddingVertical: 4, paddingHorizontal: 12 }}>
        {data.topics.map((t, i) => {
          const s = STATUS[t.status];
          return (
            <View key={t.key} accessible accessibilityLabel={`${t.name}: ${s.text}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: c.wash }}>
              <View style={{ flex: 1, gap: 5 }}>
                <T size={14} weight="medium" line={1.25}>{t.name}</T>
                <Progress value={t.progress} height={3} color={s.bar} />
              </View>
              <View style={{ width: 88, alignItems: "stretch" }}>
                <View style={{ backgroundColor: s.bg, borderRadius: 2, paddingVertical: 4 }}><T size={12} weight="semibold" color={s.fg} style={{ textAlign: "center" }}>{s.text}</T></View>
              </View>
            </View>
          );
        })}
      </Card>
      {data.papers.length > 0 && (
        <View>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <T accessibilityRole="header" weight="semibold">Marked papers</T>
            <LinkText title={`See all ${data.papers.length}`} onPress={() => router.push(`/papers/${id}`)} />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {data.papers.slice(-4).map((p) => (
              <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`Exam ${p.number}, ${p.score} out of 10`} onPress={() => router.push(`/marked/${p.id}`)} style={{ flex: 1, maxWidth: "25%", minHeight: 54, alignItems: "center", justifyContent: "center", backgroundColor: c.white, borderWidth: 1, borderColor: c.line, borderRadius: 2 }}>
                <T size={12} color={c.soft}>Exam {p.number}</T>
                <T weight="bold">{p.score}/10</T>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </Screen>
  );
}
