import { NextResponse, type NextRequest } from "next/server";
import { can } from "@/domain/permissions";
import { actorOf, getCurrentUser, getLearnerConsent } from "@/server/auth/current";
import { answerPhoto, removeAnswerPhoto } from "@/server/exams";
import { fromOtherSite } from "@/server/http";

/** A photo of working on one of the learner's own written answers (checkpoints, owner 2026-12-12). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "student") return new NextResponse("Unauthorized", { status: 401 });
  const { id, photoId } = await params;
  const file = await answerPhoto(user.student.id, id, photoId);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), {
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}

/** Takes the photo off the answer, while the exam is in progress. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  if (fromOtherSite(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "student") return new NextResponse("Unauthorized", { status: 401 });
  if (!can(actorOf(user, await getLearnerConsent()), "practise", user.student)) return new NextResponse("Forbidden", { status: 403 });
  const { id, photoId } = await params;
  return (await removeAnswerPhoto(user.student.id, id, photoId)) ? new NextResponse(null, { status: 204 }) : new NextResponse("Not found", { status: 404 });
}
