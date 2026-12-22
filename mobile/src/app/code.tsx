import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import type { CodeSent, SignedIn } from "@api";
import { api, ApiFailure, messageOf, setToken } from "@/lib/api";
import { openAppFresh } from "@/lib/start";
import { c, font } from "@/lib/theme";
import { Button, ErrorText, Field, H1, LinkText, Screen, T } from "@/lib/ui";

/** The 6-digit code (rules §1). It goes to whoever controls the account: a parent, for a child's username. */
export default function Code() {
  const p = useLocalSearchParams<{ step: string; sentTo: string; toParent: string; notice?: string }>();
  const [step, setStep] = useState(p.step);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>(p.notice);
  const [notice, setNotice] = useState<string>();
  const [busy, setBusy] = useState(false);

  const verify = async (entered = code) => {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    setNotice(undefined);
    try {
      const { token } = await api<SignedIn>("POST", "auth/verify", { step, code: entered });
      await setToken(token);
      await openAppFresh();
    } catch (e) {
      setError(messageOf(e));
      setCode("");
      if (e instanceof ApiFailure && e.code === "signed_out") router.dismissTo("/");
    }
    setBusy(false);
  };
  const resend = async () => {
    setError(undefined);
    try {
      const sent = await api<CodeSent>("POST", "auth/resend", { step });
      setStep(sent.step);
      if (sent.notice) setError(sent.notice);
      else setNotice("We sent a new code. Use the one in the latest email.");
    } catch (e) {
      setError(messageOf(e));
    }
  };

  return (
    <Screen back footer={<Button title="Continue" busy={busy} disabled={code.length !== 6} onPress={() => void verify()} />}>
      <H1>{p.toParent ? "Ask your parent for the code" : "Check your email"}</H1>
      <T color={c.soft}>{p.sentTo ? `We sent a 6-digit code to ${p.toParent ? "your parent at " : ""}${p.sentTo}. It works for 10 minutes.` : "Enter the 6-digit code from the latest email."}</T>
      <Field
        label="6-digit code"
        value={code}
        onChangeText={(v) => {
          const digits = v.replace(/\D/g, "").slice(0, 6);
          setCode(digits);
          if (digits.length === 6) void verify(digits);
        }}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        autoFocus
        style={{ fontSize: 28, letterSpacing: 10, fontFamily: font.semibold, minHeight: 60 }}
      />
      {error && <ErrorText>{error}</ErrorText>}
      {notice && <T size={14} color={c.green} weight="medium">{notice}</T>}
      <LinkText title="Send a new code" onPress={() => void resend()} />
    </Screen>
  );
}
