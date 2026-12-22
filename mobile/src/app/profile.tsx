import { router } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";
import type { Me } from "@api";
import { api, messageOf, setToken, SITE, SUPPORT_EMAIL } from "@/lib/api";
import { shortDate } from "@/lib/text";
import { c } from "@/lib/theme";
import { useLoad } from "@/lib/useLoad";
import { Button, Card, ErrorText, LinkText, Screen, T, Waiting } from "@/lib/ui";

/** 5 · Profile. */
export default function Profile() {
  const { data: me, error, reload } = useLoad<Me>("me");
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string>();
  if (!me) return <Screen tab="profile"><Waiting error={error} retry={reload} /></Screen>;

  const leave = async () => {
    await setToken(null);
    router.dismissTo("/");
  };
  const signOut = async () => {
    await api("POST", "auth/sign-out").catch(() => {});
    await leave();
  };
  const remove = async () => {
    setBusy(true);
    try {
      await api("DELETE", "me");
      await leave();
    } catch (e) {
      setFailed(messageOf(e));
    }
    setBusy(false);
  };
  const k = me.consent;
  const waiting = k.state === "pending" || k.state === "overdue";
  const rows: { label: string; value: string; action?: string; go?: () => void }[] = [
    { label: "Board", value: "CBSE", action: "Change", go: () => router.push("/change-board") },
    { label: "Class", value: me.classLevel ? `Class ${me.classLevel}` : "Not chosen", action: "Change", go: () => router.push("/class") },
    ...(k.state === "not_needed" ? [] : [{ label: "Parent", value: k.state === "agreed" ? `Agreed by a parent${k.answeredAt ? ` on ${shortDate(k.answeredAt)}` : ""}` : k.asked ? `Waiting for ${k.parentEmail}` : "Not asked yet", ...(waiting ? { action: k.asked ? "Send again" : "Ask", go: () => router.push("/parent") } : {}) }]),
  ];
  return (
    <Screen tab="profile" footer={<><Button kind="outline" icon="support" title="Customer support" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("owlrnd app")}`)} /><Button kind="danger" title="Sign out" onPress={() => void signOut()} /></>}>
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}><T size={22} weight="bold" color={c.white}>{me.name.charAt(0).toUpperCase()}</T></View>
        <View style={{ flex: 1 }}>
          <T accessibilityRole="header" size={22} weight="bold">{me.name}</T>
          <T size={14} color={c.soft}>{me.email ?? "Set up by your parent"}</T>
        </View>
      </View>
      <Card style={{ paddingVertical: 4 }}>
        {rows.map((r, i) => (
          <View key={r.label} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 58, borderTopWidth: i ? 1 : 0, borderTopColor: c.wash }}>
            <View style={{ flex: 1 }}>
              <T size={13} color={c.soft}>{r.label}</T>
              <T weight="medium">{r.value}</T>
            </View>
            {r.go && <LinkText title={r.action!} onPress={r.go} />}
          </View>
        ))}
      </Card>
      <View style={{ flexDirection: "row", gap: 20, flexWrap: "wrap" }}>
        <LinkText title="Terms" onPress={() => void Linking.openURL(`${SITE}/terms`)} />
        <LinkText title="Privacy policy" onPress={() => void Linking.openURL(`${SITE}/privacy`)} />
        {me.selfManaged && !deleting && <LinkText color={c.red} title="Delete my account" onPress={() => setDeleting(true)} />}
      </View>
      {deleting && (
        <Card style={{ gap: 12, borderColor: c.redBar }}>
          <T weight="semibold">Delete your account?</T>
          <T size={14} color={c.soft}>This removes your exams, results and flashcards here, and your tracks on owlrnd.com. It can't be undone.</T>
          {failed && <ErrorText>{failed}</ErrorText>}
          <Button kind="danger" title="Yes, delete everything" busy={busy} onPress={() => void remove()} />
          <Button kind="outline" title="Keep my account" onPress={() => setDeleting(false)} />
        </Card>
      )}
    </Screen>
  );
}
