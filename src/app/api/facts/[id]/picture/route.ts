import { NextResponse, type NextRequest } from "next/server";
import { actorOf, getCurrentUser, getLearnerConsent } from "@/server/auth/current";
import { factPictureFile } from "@/server/facts";

/** A fact's picture (owner, 2026-12-11), copied from Wikimedia Commons to our storage: only for the learner. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "student") return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  const file = await factPictureFile(actorOf(user, await getLearnerConsent()), id);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), {
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
