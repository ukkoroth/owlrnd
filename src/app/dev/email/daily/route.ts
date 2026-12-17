import { renderDailyEmail } from "@/domain/dailyEmail";
import { sampleDailyEmail } from "@/domain/dailyEmailSample";
import { buildDailyEmail, type RecipientKind } from "@/server/dailyEmail";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

/**
 * Dev-only preview of the daily email (owner, 2026-12-17; also served when OWLRND_DEV_PAGES=1). Sample data by
 * default; `?parent=<id>&day=YYYY-MM-DD` (or `?consent=<id>`) builds the real email for that recipient and day.
 * `?format=text` shows the plain-text part.
 */
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production" && process.env.OWLRND_DEV_PAGES !== "1") return new Response("Not found", { status: 404 });
  const q = new URL(req.url).searchParams;
  const kind: RecipientKind | null = q.get("parent") ? "parent" : q.get("consent") ? "consent" : null;
  let model = sampleDailyEmail(env().APP_URL);
  if (kind) {
    const built = await buildDailyEmail(kind, q.get(kind)!, q.get("day") ?? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
    if (!built) return new Response("No such recipient, or they turned the daily email off.", { status: 404 });
    model = built.model;
  }
  const { subject, text, html } = renderDailyEmail(model);
  if (q.get("format") === "text") return new Response(`Subject: ${subject}\n\n${text}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
