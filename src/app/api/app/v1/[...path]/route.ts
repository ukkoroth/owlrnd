import { NextResponse, type NextRequest } from "next/server";
import { handleApp } from "@/server/appApi";
import { lastForwardedIp } from "@/server/auth/current";

export const dynamic = "force-dynamic";

/** Expo's web preview runs on another port in development; the phone apps need no CORS, so production sends none. */
const cors: Record<string, string> =
  process.env.NODE_ENV === "development"
    ? { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, content-type", "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE" }
    : {};

async function handle(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  let body: unknown = {};
  if (req.method !== "GET") {
    const text = await req.text();
    if (text.length > 100_000) return NextResponse.json({ error: "Too much at once." }, { status: 413 });
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      return NextResponse.json({ error: "Bad request." }, { status: 400 });
    }
  }
  const res = await handleApp({
    method: req.method,
    path: (await params).path,
    body: body && typeof body === "object" ? (body as Record<string, unknown>) : {},
    token: req.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1] ?? null,
    ip: lastForwardedIp(req.headers.get("x-forwarded-for")),
    userAgent: req.headers.get("user-agent"),
  });
  return NextResponse.json(res.body, { status: res.status, headers: { ...cors, "Cache-Control": "no-store" } });
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
export const OPTIONS = () => new NextResponse(null, { status: 204, headers: cors });
