import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import type { Paper, Result as ResultData } from "@api";
import { api, messageOf } from "@/lib/api";
import { c } from "@/lib/theme";
import { Button, Card, ErrorText, H1, IconButton, Progress, Screen, T, Waiting } from "@/lib/ui";

/** 8 · The result. While short answers are being read it waits here (rules §6). */
export default function Result() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [r, setR] = useState<ResultData>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      setR(await api<ResultData>("GET", `exams/${id}/result`));
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    }
  }, [id]);
  useEffect(() => void load(), [load]);
  const marking = r?.status === "marking";
  useEffect(() => {
    if (!marking) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [marking, load]);

  const toChapter = () => (r ? router.dismissTo(`/chapter/${r.chapterId}`) : router.dismissTo("/home"));
  if (!r) return <Screen><Waiting error={error} retry={() => void load()} /></Screen>;
  if (marking)
    return (
      <Screen footer={<Button kind="outline" title="Back to the chapter" onPress={toChapter} />}>
        <View style={{ height: 40 }} />
        <T size={14} color={c.soft}>{r.chapterTitle} · Exam {r.number}</T>
        <H1>Marking your paper</H1>
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <ActivityIndicator color={c.blue} />
          <T style={{ flex: 1 }}>Reading your written answers. This usually takes under a minute.</T>
        </View>
        {error && <ErrorText>{error}</ErrorText>}
      </Screen>
    );

  const start = async () => {
    setBusy(true);
    try {
      const paper = await api<Paper>("POST", `chapters/${r.chapterId}/exams`);
      router.replace(`/exam/${paper.id}`);
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <Screen>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <T size={14} color={c.soft} style={{ flex: 1 }}>{r.chapterTitle} · Exam {r.number} · marked</T>
        <IconButton name="close" label="Back to the chapter" onPress={toChapter} />
      </View>
      <Card style={{ flexDirection: "row", gap: 16, alignItems: "center", padding: 20 }}>
        <View style={{ flex: 1 }}>
          <T accessibilityLabel={`${r.score} out of 10`} size={46} weight="bold" line={1.1}>{r.score}<T size={22} weight="semibold" color={c.soft}>/10</T></T>
          <T size={14} color={c.soft}>{r.headline}</T>
        </View>
        {r.gained && (
          <View style={{ flex: 1 }}>
            <T weight="semibold" color={c.blue} style={{ textAlign: "right" }}>{r.gained.title}</T>
            <T size={13} color={c.soft} style={{ textAlign: "right" }}>{r.gained.detail}</T>
          </View>
        )}
      </Card>
      <Card style={{ gap: 10 }}>
        <T accessibilityRole="header" weight="semibold">By topic</T>
        {r.byTopic.map((t) => (
          <View key={t.name} accessible accessibilityLabel={`${t.name}: ${t.right} of ${t.total}`} style={{ gap: 5 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 10 }}>
              <T size={14} weight="medium" style={{ flex: 1 }}>{t.name}</T>
              <T size={14} color={c.soft}>{t.right} of {t.total}</T>
            </View>
            <Progress value={t.right / t.total} height={5} color={t.right * 2 > t.total ? c.blue : c.redBar} />
          </View>
        ))}
      </Card>
      <View style={{ backgroundColor: r.goalReached ? "#EAF5EB" : c.tint, padding: 16, gap: 4 }}>
        <T weight="semibold" color={r.goalReached ? c.green : c.ink}>{r.goalReached ? "You reached this chapter's goal" : `Next: Exam ${r.next?.number}`}</T>
        <T size={14}>{r.goalReached ? "Every topic is mastered. Flashcards stay open to keep it fresh." : r.next?.focus}</T>
      </View>
      {error && <ErrorText>{error}</ErrorText>}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Button kind="outline" title="Marked paper" onPress={() => router.push(`/marked/${id}`)} style={{ flex: 1 }} />
        {r.goalReached ? <Button title="Back to the chapter" onPress={toChapter} style={{ flex: 1 }} /> : <Button title={`Start Exam ${r.next?.number}`} busy={busy} onPress={() => void start()} style={{ flex: 1 }} />}
      </View>
    </Screen>
  );
}
