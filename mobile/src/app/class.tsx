import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import type { Me } from "@api";
import { api, messageOf } from "@/lib/api";
import { CLASSES } from "@/lib/boards";
import { openApp } from "@/lib/start";
import { c } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";
import { Button, ErrorText, H1, Icon, Screen, T, Waiting } from "@/lib/ui";

/** 3 · Select your class; also "Change" on Profile. Progress is kept for every class. */
export default function PickClass() {
  const { data: me, error, reload } = useLoad<Me>("me");
  const [picked, setPicked] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  useEffect(() => {
    if (me) setPicked((p) => p ?? me.classLevel ?? (me.classes.length === 1 ? me.classes[0] : undefined));
  }, [me]);
  const save = async () => {
    setBusy(true);
    setFailed(undefined);
    try {
      openApp(await api<Me>("PUT", "me/profile", { board: "cbse", classLevel: picked }));
    } catch (e) {
      setFailed(messageOf(e));
    }
    setBusy(false);
  };
  return (
    <Screen back crumb="CBSE" footer={me && <Button title="Continue" busy={busy} disabled={!picked} onPress={() => void save()} />}>
      <H1>Select your class</H1>
      {failed && <ErrorText>{failed}</ErrorText>}
      {!me ? <Waiting error={error} retry={reload} /> : (
        <View accessibilityRole="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 10 }}>
          {CLASSES.map((n) => {
            const ready = me.classes.includes(n);
            const on = n === picked;
            return (
              <Pressable key={n} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !ready }} accessibilityLabel={`Class ${n}${ready ? "" : ", coming soon"}`} disabled={!ready} onPress={() => setPicked(n)} style={{ width: "48.5%", minHeight: 72, paddingHorizontal: 16, borderRadius: 2, borderWidth: on ? 2 : 1, borderStyle: ready ? "solid" : "dashed", borderColor: on ? c.blue : c.line, backgroundColor: on ? c.tint : c.white, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View>
                  <T size={18} weight="semibold" color={ready ? c.ink : c.soft}>Class {n}</T>
                  {!ready && <T size={12} color={c.soft}>Coming soon</T>}
                </View>
                {on && <Icon name="check" color={c.blue} />}
              </Pressable>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
