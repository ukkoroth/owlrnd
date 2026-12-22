import { useState } from "react";
import { View } from "react-native";
import { api, messageOf } from "@/lib/api";
import { BOARDS } from "@/lib/boards";
import { c } from "@/lib/theme";
import { Button, Card, ErrorText, H1, Screen, T, Tag } from "@/lib/ui";

/** Profile → Board: the boards to come, and starting a board again. */
export default function ChangeBoard() {
  const [state, setState] = useState<"idle" | "sure" | "busy" | "done">("idle");
  const [error, setError] = useState<string>();
  const reset = async () => {
    setState("busy");
    setError(undefined);
    try {
      await api("POST", "me/reset", { board: "cbse" });
      setState("done");
    } catch (e) {
      setError(messageOf(e));
      setState("sure");
    }
  };
  return (
    <Screen back crumb="Profile" tab="profile">
      <H1>Board</H1>
      <T size={14} color={c.soft}>Switching board keeps your progress on each one. Come back any time and pick up where you left off.</T>
      <Card style={{ paddingVertical: 4 }}>
        {BOARDS.map((b, i) => (
          <View key={b.key} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 54, borderTopWidth: i ? 1 : 0, borderTopColor: c.wash }}>
            <T size={16} weight="semibold" color={b.ready ? c.ink : c.soft}>{b.name}</T>
            <Tag text={b.ready ? "Current" : "Coming soon"} bg={b.ready ? c.blue : c.wash} fg={b.ready ? c.white : c.soft} />
          </View>
        ))}
      </Card>
      <Card style={{ gap: 12 }}>
        <T size={16} weight="semibold">Start CBSE again</T>
        <T size={14} color={c.soft}>Clears your CBSE exams, marked papers, topic progress and flashcards for every class. Your account stays. This can't be undone.</T>
        {error && <ErrorText>{error}</ErrorText>}
        {state === "done" ? <T weight="medium" color={c.green}>Done. Your CBSE chapters start fresh.</T> : state === "idle" ? (
          <Button kind="danger" title="Reset CBSE progress" onPress={() => setState("sure")} />
        ) : (
          <>
            <Button kind="danger" title="Yes, clear it all" busy={state === "busy"} onPress={() => void reset()} />
            <Button kind="outline" title="Keep my progress" onPress={() => setState("idle")} />
          </>
        )}
      </Card>
    </Screen>
  );
}
