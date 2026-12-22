import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";
import type { CodeSent } from "@api";
import { api, ApiFailure, messageOf, SITE } from "@/lib/api";
import { c } from "@/lib/theme";
import { Button, Card, ErrorText, Field, H1, Icon, LinkText, Screen, T } from "@/lib/ui";

/** A new email: name, date of birth and agreement, then the code (the website's "For me" rules). */
export default function SignUp() {
  const params = useLocalSearchParams<{ email: string }>();
  const [f, setF] = useState({ name: "", email: params.email ?? "", day: "", month: "", year: "" });
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [young, setYoung] = useState<string>();
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  const send = async () => {
    setBusy(true);
    setError(undefined);
    setFields({});
    try {
      const sent = await api<CodeSent>("POST", "auth/sign-up", { ...f, agree, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      router.push({ pathname: "/code", params: { ...sent, toParent: "" } });
    } catch (e) {
      if (e instanceof ApiFailure && e.code === "too_young") setYoung(e.message);
      else {
        setError(messageOf(e));
        if (e instanceof ApiFailure) setFields(e.fields);
      }
    }
    setBusy(false);
  };

  if (young)
    return (
      <Screen back>
        <H1>Ask a parent to set this up</H1>
        <Card><T line={1.5}>{young}</T></Card>
        <Button title="I have a username" onPress={() => router.dismissTo("/")} />
      </Screen>
    );
  return (
    <Screen back footer={<Button title="Send me a 6-digit code" busy={busy} onPress={send} />}>
      <H1>Tell us about you</H1>
      <T color={c.soft}>You're new here, so we need a few details first.</T>
      {error && <ErrorText>{error}</ErrorText>}
      <Field label="Your name" value={f.name} onChangeText={set("name")} error={fields.name} autoComplete="name" />
      <Field label="Your email" value={f.email} onChangeText={set("email")} error={fields.email} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
      <View style={{ gap: 6 }}>
        <T size={14} weight="semibold">Date of birth</T>
        <View style={{ flexDirection: "row", gap: 10 }}>
          {([["day", "Day", 2], ["month", "Month", 2], ["year", "Year", 4]] as const).map(([k, label, max]) => (
            <View key={k} style={{ flex: k === "year" ? 1.4 : 1 }}>
              <Field label={label} value={f[k]} onChangeText={set(k)} keyboardType="number-pad" maxLength={max} placeholder={k === "year" ? "2013" : k === "day" ? "12" : "3"} />
            </View>
          ))}
        </View>
        {fields.dob ? <ErrorText>{fields.dob}</ErrorText> : <T size={13} color={c.soft}>Under 18, we ask a parent to agree. Under 13, a parent sets up the account.</T>}
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: agree }} onPress={() => setAgree(!agree)} style={{ flexDirection: "row", gap: 12, minHeight: 44, alignItems: "center" }}>
        <View style={{ width: 24, height: 24, borderWidth: 2, borderRadius: 2, borderColor: agree ? c.blue : "#A9BCE0", backgroundColor: agree ? c.blue : c.white, alignItems: "center", justifyContent: "center" }}>
          {agree && <Icon name="check" size={16} color={c.white} stroke={3} />}
        </View>
        <T style={{ flex: 1 }}>I agree to the terms and privacy policy.</T>
      </Pressable>
      {fields.agree && <ErrorText>{fields.agree}</ErrorText>}
      <View style={{ flexDirection: "row", gap: 20 }}>
        <LinkText title="Terms" onPress={() => void Linking.openURL(`${SITE}/terms`)} />
        <LinkText title="Privacy policy" onPress={() => void Linking.openURL(`${SITE}/privacy`)} />
      </View>
    </Screen>
  );
}
