import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthHeading, AuthLayout } from "@/components/AuthLayout";
import { readStopToken, stopDailyEmail } from "@/server/dailyEmail";

export const metadata: Metadata = { title: "Stop daily emails · owlrnd", robots: { index: false } };

// The "Stop these daily emails" link in the daily email (owner, 2026-12-17). Opening the link changes nothing (mail
// scanners open links); pressing the button does. The one-click header goes to /api/email/stop instead.
export default async function StopDailyEmailPage({ searchParams }: { searchParams: Promise<{ t?: string; done?: string }> }) {
  const { t = "", done } = await searchParams;
  const valid = !!readStopToken(t);

  async function stop(form: FormData) {
    "use server";
    const token = String(form.get("t") ?? "");
    const ok = await stopDailyEmail(token);
    redirect(ok ? "/email/stop?done=1" : "/email/stop");
  }

  if (done) {
    return (
      <AuthLayout variant="tagline">
        <div role="status">
          <AuthHeading title="Daily emails stopped">You won&apos;t get the daily email about practice any more. A parent can turn it back on from their profile.</AuthHeading>
        </div>
        <Link href="/" className="btn-outline">
          Go to owlrnd
        </Link>
      </AuthLayout>
    );
  }
  if (!valid) {
    return (
      <AuthLayout variant="tagline">
        <AuthHeading title="This link doesn't work">Use the link at the end of a daily email, or turn the email off from your profile.</AuthHeading>
        <Link href="/" className="btn-outline">
          Go to owlrnd
        </Link>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout variant="tagline">
      <AuthHeading title="Stop the daily emails?">You&apos;ll no longer get the morning email about the day before&apos;s practice. Sign-in codes and other emails still come.</AuthHeading>
      <form action={stop}>
        <input type="hidden" name="t" value={t} />
        <button className="btn-primary w-full">Stop daily emails</button>
      </form>
    </AuthLayout>
  );
}
