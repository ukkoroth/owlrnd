import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CardSession, Paper } from "@api";
import { api, messageOf } from "@/lib/api";
import { count, pretty } from "@/lib/text";
import { c } from "@/lib/theme";
import { Button, Card, ErrorText, H1, IconButton, Screen, T, Tag, Waiting } from "@/lib/ui";

/** 10–12 · Flashcards: think, turn the card, say whether you knew it. */
export default function Cards() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const inset = useSafeAreaInsets();
  const [s, setS] = useState<CardSession>();
  const [error, setError] = useState<string | null>(null);
  const [turned, setTurned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ topic: string; got: boolean }[]>([]);
  const load = useCallback(async () => {
    setError(null);
    try {
      setS(await api<CardSession>("GET", `chapters/${id}/cards`));
    } catch (e) {
      setError(messageOf(e));
    }
  }, [id]);
  useEffect(() => void load(), [load]);
  const leave = () => router.dismissTo(`/chapter/${id}`);

  if (!s) return <Screen back><Waiting error={error} retry={() => void load()} /></Screen>;
  const card = s.cards[done.length];

  if (!card) {
    const got = done.filter((d) => d.got).length;
    const topics = [...new Set(done.map((d) => d.topic))].map((name) => ({ name, got: done.filter((d) => d.topic === name && d.got).length, again: done.filter((d) => d.topic === name && !d.got).length }));
    const start = async () => {
      setBusy(true);
      try {
        const paper = await api<Paper>("POST", `chapters/${id}/exams`);
        router.replace(`/exam/${paper.id}`);
      } catch (e) {
        setError(messageOf(e));
      }
      setBusy(false);
    };
    return (
      <Screen footer={<>{error && <ErrorText>{error}</ErrorText>}{s.nextExam && <Button title={`Go to Exam ${s.nextExam}`} busy={busy} onPress={() => void start()} />}<Button kind="outline" title="Back to the chapter" onPress={leave} /></>}>
        <T size={14} color={c.soft}>Flashcards · {s.chapterTitle}</T>
        <H1>{done.length ? `${count(done.length, "card")} done` : "No cards due now"}</H1>
        {done.length > 0 && (
          <>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Card style={{ flex: 1 }}><T size={30} weight="bold" color={c.green}>{got}</T><T size={13} color={c.soft}>Got it</T></Card>
              <Card style={{ flex: 1 }}><T size={30} weight="bold" color={c.red}>{done.length - got}</T><T size={13} color={c.soft}>To see again</T></Card>
            </View>
            <Card style={{ gap: 10 }}>
              <T weight="semibold">By topic</T>
              {topics.map((t) => (
                <View key={t.name} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <T size={14} weight="medium" style={{ flex: 1 }}>{t.name}</T>
                  {t.got > 0 && <Tag text={`${t.got} got it`} bg={c.green} fg={c.white} />}
                  {t.again > 0 && <Tag text={`${t.again} again`} bg={c.redWash} fg={c.red} />}
                </View>
              ))}
            </Card>
          </>
        )}
        <T size={14} color={c.soft}>Cards you didn't get come back tomorrow. The ones you got come back in a few days. Flashcards don't change your exam scores or chapter goal.</T>
      </Screen>
    );
  }

  const answer = async (got: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api("POST", `chapters/${id}/cards`, { cardId: card.id, result: got ? "got_it" : "not_yet" });
      setDone([...done, { topic: card.topic, got }]);
      setTurned(false);
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: inset.top + 8, paddingBottom: inset.bottom + 20, width: "100%", maxWidth: 560, alignSelf: "center" }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8 }}>
        <IconButton name="close" label="Stop practising" onPress={leave} />
        <T size={14} weight="semibold" numberOfLines={1} style={{ flex: 1, textAlign: "center" }}>Flashcards · {s.chapterTitle}</T>
        <T size={14} color={c.soft} style={{ minWidth: 44, textAlign: "right", paddingRight: 8 }}>{done.length + 1}/{s.cards.length}</T>
      </View>
      <View style={{ flexDirection: "row", gap: 4, paddingHorizontal: 20, paddingVertical: 10 }}>
        {s.cards.map((x, i) => <View key={x.id} style={{ flex: 1, height: 6, borderRadius: 2, backgroundColor: i < done.length ? c.blue : i === done.length ? c.white : c.tint, borderWidth: i === done.length ? 2 : 0, borderColor: c.blue }} />)}
      </View>
      <Card style={{ flex: 1, margin: 20, padding: 0 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 24, gap: 18 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Tag text={card.topic} bg={c.tint} fg={c.ink} />
            {card.fromMiss && <Tag text="From a missed exam question" bg={c.amberWash} fg={c.amber} />}
          </View>
          {turned ? (
            <>
              <T size={18} color={c.soft}>{pretty(card.front)}</T>
              <View style={{ height: 1, backgroundColor: c.line }} />
              <T size={13} weight="semibold" color={c.soft} style={{ letterSpacing: 0.6 }}>ANSWER</T>
              <T size={card.answer.length > 60 ? 20 : 26} weight="bold" line={1.3}>{pretty(card.answer)}</T>
              <T line={1.5}>{pretty(card.explanation)}</T>
            </>
          ) : (
            <>
              <View style={{ flex: 1, justifyContent: "center" }}><T size={card.front.length > 110 ? 21 : 25} weight="bold" line={1.35}>{pretty(card.front)}</T></View>
              <T size={13} color={c.soft} style={{ textAlign: "center" }}>Think of the answer, then turn the card.</T>
            </>
          )}
        </ScrollView>
      </Card>
      <View style={{ paddingHorizontal: 20, gap: 8 }}>
        {error && <ErrorText>{error}</ErrorText>}
        {turned ? (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button kind="danger" title="Not yet" disabled={busy} onPress={() => void answer(false)} style={{ flex: 1 }} />
            <Button kind="good" title="Got it" disabled={busy} onPress={() => void answer(true)} style={{ flex: 1 }} />
          </View>
        ) : (
          <Button title="Show answer" onPress={() => setTurned(true)} />
        )}
      </View>
    </View>
  );
}
