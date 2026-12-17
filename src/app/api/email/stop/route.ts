import { stopDailyEmail } from "@/server/dailyEmail";

/**
 * One-click unsubscribe (RFC 8058) from the daily email's List-Unsubscribe header (owner, 2026-12-17): the mail
 * client POSTs "List-Unsubscribe=One-Click" here. No sign-in; the signed token names the recipient.
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const ok = await stopDailyEmail(token);
  return new Response(ok ? "Daily emails stopped." : "This link doesn't work.", { status: ok ? 200 : 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
