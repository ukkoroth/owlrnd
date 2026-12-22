import { router, useLocalSearchParams } from "expo-router";
import { Pressable, View } from "react-native";
import type { ChapterSummary, SubjectPage } from "@api";
import { ago, count } from "@/lib/text";
import { c } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";
import { H1, Icon, Progress, Screen, T, Waiting } from "@/lib/ui";

const GROUPS = [["in_progress", "In progress"], ["not_started", "Not started"], ["done", "Done"]] as const;

/** 5 · A subject's chapters: in progress, not started, and done at the bottom. */
export default function Subject() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { data, error, reload } = useLoad<SubjectPage>(`subjects/${key}`);
  if (!data) return <Screen back tab="home"><Waiting error={error} retry={reload} /></Screen>;
  const by = (s: ChapterSummary["status"]) => data.chapters.filter((x) => x.status === s);
  return (
    <Screen back crumb={`Class ${data.classLevel} · CBSE`} tab="home">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 44, height: 44, backgroundColor: c.tint, alignItems: "center", justifyContent: "center" }}><Icon name={data.key} color={c.brand} /></View>
        <H1>{data.name}</H1>
      </View>
      <T size={14} color={c.soft}>{by("done").length} of {data.chapters.length} chapters done{by("in_progress").length ? ` · ${by("in_progress").length} in progress` : ""}</T>
      {GROUPS.map(([status, title]) => {
        const list = by(status);
        if (!list.length) return null;
        return (
          <View key={status} style={{ gap: 8, marginTop: 6 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <T accessibilityRole="header" weight="semibold">{title}</T>
              <T size={13} color={c.soft}>{list.length}</T>
            </View>
            {list.map((x) => <Row key={x.id} x={x} />)}
          </View>
        );
      })}
      <T size={13} color={c.soft}>More chapters are on their way.</T>
    </Screen>
  );
}

function Row({ x }: { x: ChapterSummary }) {
  const done = x.status === "done";
  const pct = Math.round(x.progress * 100);
  const line = done ? `Goal reached · ${count(x.exams, "exam")}` : x.last ? `Last: Exam ${x.last.number}, ${x.last.score} of 10 · ${ago(x.last.at)}` : x.status === "in_progress" ? "Exam 1 started" : "Not started";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Chapter ${x.number}, ${x.title}. ${line}`} onPress={() => router.push(`/chapter/${x.id}`)} style={({ pressed }) => ({ flexDirection: "row", gap: 14, alignItems: "center", padding: 12, backgroundColor: pressed ? c.tint : c.white, borderWidth: 1, borderColor: c.line, borderRadius: 2 })}>
      <View style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center", backgroundColor: done ? c.green : x.status === "in_progress" ? c.tint : c.wash }}>
        <T size={18} weight="bold" color={done ? c.white : x.status === "in_progress" ? c.brand : c.soft}>{x.number}</T>
      </View>
      <View style={{ flex: 1, gap: 5 }}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <T weight="semibold" line={1.25} style={{ flex: 1 }}>{x.title}</T>
          {x.status !== "not_started" && <T size={13} weight="semibold" color={done ? c.green : c.blue}>{done ? "Done" : `${pct}%`}</T>}
        </View>
        <Progress value={done ? 1 : x.progress} color={done ? c.green : c.blue} />
        <T size={13} color={c.soft}>{line}</T>
      </View>
    </Pressable>
  );
}
