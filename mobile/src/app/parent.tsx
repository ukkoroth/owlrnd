import { useState } from "react";
import type { Me } from "@api";
import { api, ApiFailure, messageOf } from "@/lib/api";
import { openApp } from "@/lib/start";
import { c } from "@/lib/theme";
import { Button, Card, ErrorText, Field, H1, Screen, T } from "@/lib/ui";
import { router } from "expo-router";

/** Under 18: a parent agrees by email, on the website's consent page. Also opened from Profile to send it again. */
export default function AskParent() {
  const [parentName, setName] = useState("");
  const [parentEmail, setEmail] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    setError(undefined);
    setFields({});
    try {
      openApp(await api<Me>("POST", "me/consent", { parentName, parentEmail }));
    } catch (e) {
      setError(messageOf(e));
      if (e instanceof ApiFailure) setFields(e.fields);
    }
    setBusy(false);
  };
  return (
    <Screen back={router.canGoBack()} footer={<Button title="Email my parent" busy={busy} onPress={() => void send()} />}>
      <H1>Tell us your parent's email</H1>
      <T color={c.soft}>You're under 18, so a parent or guardian needs to agree. We'll email them a link.</T>
      {error && <ErrorText>{error}</ErrorText>}
      <Field label="Parent's name" value={parentName} onChangeText={setName} error={fields.parentName} />
      <Field label="Parent's email" value={parentEmail} onChangeText={setEmail} error={fields.parentEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
      <Card><T size={14}>You can start practising while you wait.</T></Card>
    </Screen>
  );
}
