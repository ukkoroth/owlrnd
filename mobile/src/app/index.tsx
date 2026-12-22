import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { CodeSent } from "@api";
import { api, ApiFailure, loadToken, messageOf } from "@/lib/api";
import { openAppFresh } from "@/lib/start";
import { c } from "@/lib/theme";
import { Button, Field, Logo, T } from "@/lib/ui";

/** 1 · Welcome and sign-in. */
export default function Welcome() {
  const inset = useSafeAreaInsets();
  const [checking, setChecking] = useState(true);
  const [identifier, setIdentifier] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const resume = async () => {
    setChecking(true);
    setError(undefined);
    try {
      if (await loadToken()) return await openAppFresh();
    } catch (e) {
      if (!(e instanceof ApiFailure && e.status === 401)) setError(messageOf(e));
    }
    setChecking(false);
  };
  useEffect(() => void resume(), []);

  const send = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const sent = await api<CodeSent>("POST", "auth/start", { identifier });
      router.push({ pathname: "/code", params: { ...sent, toParent: sent.toParent ? "1" : "" } });
    } catch (e) {
      if (e instanceof ApiFailure && e.code === "new_email") router.push({ pathname: "/sign-up", params: { email: identifier.trim() } });
      else setError(messageOf(e));
    }
    setBusy(false);
  };

  if (checking)
    return (
      <View style={{ flex: 1, backgroundColor: c.brand, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator accessibilityLabel="Loading" color={c.white} size="large" />
      </View>
    );
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.brand }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, width: "100%", maxWidth: 560, alignSelf: "center", padding: 28, paddingTop: inset.top + 36, paddingBottom: inset.bottom + 28, justifyContent: "space-between", gap: 40 }}>
        <View style={{ gap: 20 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 36 }}>
            <Logo />
            <T size={24} weight="bold" color={c.white}>owlrnd</T>
          </View>
          <T accessibilityRole="header" size={40} weight="bold" line={1.1} color={c.white}>
            Exam-ready, <T size={40} weight="bold" line={1.1} color={c.gold}>every day.</T>
          </T>
          <T size={16} line={1.5} color="#D6E3FF">Practice exams for your board and class, chapter by chapter. Each exam you write shapes the next one.</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {["CBSE now", "ICSE and more soon"].map((t) => (
              <View key={t} style={{ borderWidth: 1, borderColor: "#7AA2FF", borderRadius: 2, paddingHorizontal: 10, paddingVertical: 6 }}>
                <T size={13} weight="medium" color={c.white}>{t}</T>
              </View>
            ))}
          </View>
        </View>
        <View style={{ gap: 14 }}>
          <Field light label="Your email" value={identifier} onChangeText={setIdentifier} error={error} placeholder="you@example.com" autoCapitalize="none" autoCorrect={false} autoComplete="email" keyboardType="email-address" returnKeyType="go" onSubmitEditing={send} />
          <Button kind="light" title="Send me a 6-digit code" busy={busy} onPress={send} />
          <T size={13} color={c.white} style={{ textAlign: "center" }}>No password. We email a code each time you sign in. If a parent set up your account, enter your username.</T>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
