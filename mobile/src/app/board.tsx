import { router } from "expo-router";
import { View } from "react-native";
import { BOARDS } from "@/lib/boards";
import { c } from "@/lib/theme";
import { Button, H1, Icon, Screen, T, Tag } from "@/lib/ui";

/** 2 · Select your board. Only CBSE has question banks today. */
export default function Board() {
  return (
    <Screen footer={<Button title="Continue" onPress={() => router.push("/class")} />}>
      <View style={{ height: 40 }} />
      <H1>Select your board</H1>
      {BOARDS.map((b) => (
        <View key={b.key} accessible accessibilityLabel={`${b.name}, ${b.ready ? "selected" : "coming soon"}`} style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 16, borderRadius: 2, borderWidth: b.ready ? 2 : 1, borderStyle: b.ready ? "solid" : "dashed", borderColor: b.ready ? c.blue : "#A9BCE0", backgroundColor: b.ready ? c.tint : c.white }}>
          <View style={{ flex: 1 }}>
            <T size={18} weight="semibold" color={b.ready ? c.ink : c.soft}>{b.name}</T>
            <T size={13} color={c.soft}>{b.full}</T>
          </View>
          {b.ready ? <Icon name="check" color={c.blue} /> : <Tag text="Coming soon" bg={c.wash} fg={c.soft} />}
        </View>
      ))}
    </Screen>
  );
}
