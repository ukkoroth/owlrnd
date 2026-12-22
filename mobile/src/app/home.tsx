import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import type { Home as HomeData, SubjectSummary } from "@api";
import { c, shades } from "@/lib/theme";
import { count } from "@/lib/text";
import { useLoad } from "@/lib/useLoad";
import { Button, Card, H1, Icon, Progress, Screen, T, Waiting } from "@/lib/ui";

/** 4 · Home: the subjects as square tiles, then the activity grid. */
export default function Home() {
  const { data, error, reload } = useLoad<HomeData>("home");
  if (!data) return <Screen tab="home"><Waiting error={error} retry={reload} /></Screen>;
  const { me } = data;
  return (
    <Screen tab="home">
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T size={14} color={c.soft}>Class {me.classLevel} · CBSE</T>
          <H1 size={24}>Hi {me.name.split(" ")[0]}</H1>
        </View>
        {data.streak > 0 && (
          <Card style={{ paddingVertical: 8, paddingHorizontal: 10 }}><T size={13} weight="semibold">{data.streak}-day streak</T></Card>
        )}
      </View>
      <ConsentNote me={me} />
      <T accessibilityRole="header" size={16} weight="semibold">Your subjects</T>
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
        {data.subjects.map((s) => <Tile key={s.key} s={s} />)}
      </View>
      <Activity activity={data.activity} />
    </Screen>
  );
}

function ConsentNote({ me }: { me: HomeData["me"] }) {
  const { state, asked, parentEmail } = me.consent;
  if (state !== "pending" && state !== "overdue") return null;
  const paused = state === "overdue";
  return (
    <Card style={{ backgroundColor: c.amberWash, borderColor: "#E9C98F", gap: 10 }}>
      <T size={14} color={c.amber}>{paused ? "Practice is paused until your parent agrees." : asked ? `Waiting for your parent to agree. We emailed ${parentEmail}.` : "A parent needs to agree to you using owlrnd."}</T>
      {(paused || !asked) && <Button kind="outline" title={asked ? "Send a new link" : "Ask my parent"} onPress={() => router.push("/parent")} />}
    </Card>
  );
}

function Tile({ s }: { s: SubjectSummary }) {
  const line = s.done || s.started ? `${s.done} of ${s.chapters} chapters done` : "Not started";
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${s.name}. ${line}`} onPress={() => router.push(`/subject/${s.key}`)} style={({ pressed }) => ({ width: "48%", aspectRatio: 1, justifyContent: "space-between", padding: 16, backgroundColor: pressed ? c.tint : c.white, borderWidth: 1, borderColor: c.line, borderRadius: 2 })}>
      <View style={{ width: 60, height: 60, backgroundColor: c.tint, borderRadius: 2, alignItems: "center", justifyContent: "center" }}>
        <Icon name={s.key} size={34} color={c.brand} stroke={1.6} />
      </View>
      <View style={{ gap: 6 }}>
        <T size={17} weight="semibold" line={1.2}>{s.name}</T>
        <Progress value={s.done / s.chapters} height={5} />
        <T size={13} color={c.soft} line={1.25}>{line}</T>
      </View>
    </Pressable>
  );
}

const WEEKS = 16;
function Activity({ activity }: { activity: HomeData["activity"] }) {
  const cut = activity.weeks.length - WEEKS;
  const weeks = activity.weeks.slice(cut);
  const months = activity.months.filter((m) => m.column >= cut).map((m) => ({ ...m, column: m.column - cut }));
  const total = weeks.flat().reduce((n, d) => n + d.count, 0);
  const row = { flexDirection: "row", gap: 3, alignItems: "center" } as const;
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <T accessibilityRole="header" size={16} weight="semibold">Activity</T>
        <T size={13} color={c.soft}>{count(total, "exam")} in {WEEKS} weeks</T>
      </View>
      <View accessible accessibilityRole="image" accessibilityLabel={`Activity: ${count(total, "exam")} in the last ${WEEKS} weeks`} style={{ gap: 3 }}>
        <View style={{ height: 16, marginLeft: 33 }}>
          {months.map((m) => <T key={m.column} size={11} color={c.soft} style={{ position: "absolute", left: `${(m.column / WEEKS) * 100}%` }}>{m.label}</T>)}
        </View>
        {Array.from({ length: 7 }, (_, d) => (
          <View key={d} style={row}>
            <T size={11} color={c.soft} line={1} style={{ width: 30 }}>{{ 1: "Mon", 3: "Wed", 5: "Fri" }[d] ?? ""}</T>
            {weeks.map((w, i) => {
              const cell = w[d]!;
              return (
                <View key={i} style={{ flex: 1, aspectRatio: 1, borderRadius: 2, backgroundColor: cell.future ? "transparent" : shades[cell.shade] }}>
                  {cell.isToday && <View style={[StyleSheet.absoluteFill, { borderWidth: 2, borderColor: c.ink, borderRadius: 2 }]} />}
                </View>
              );
            })}
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 4, alignItems: "center", justifyContent: "flex-end" }}>
        <T size={11} color={c.soft}>Less</T>
        {shades.map((x) => <View key={x} style={{ width: 12, height: 12, borderRadius: 2, backgroundColor: x }} />)}
        <T size={11} color={c.soft}>More</T>
      </View>
    </Card>
  );
}
