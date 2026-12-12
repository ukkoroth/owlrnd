import { NextResponse, type NextRequest } from "next/server";
import { rules } from "@/config/rules";
import { can } from "@/domain/permissions";
import { actorOf, getCurrentUser, getLearnerConsent } from "@/server/auth/current";
import { addAnswerPhoto } from "@/server/exams";
import { fromOtherSite } from "@/server/http";

const MESSAGES = {
  not_found: "This answer can't take photos now.",
  too_many: `Up to ${rules.checkpoint.maxPhotos} photos per answer.`,
  not_a_photo: "Only photos can be added here.",
  too_big: "That photo is too big. Try a smaller one.",
} as const;

/**
 * A photo of working for a written answer (checkpoints, owner 2026-12-12): multipart, fields `questionId` and `file`.
 * Same checks as saving an answer: the learner's own exam, in progress, its own written question, practice allowed.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (fromOtherSite(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user || user.role !== "student") return new NextResponse("Unauthorized", { status: 401 });
  if (!can(actorOf(user, await getLearnerConsent()), "practise", user.student)) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await params;
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const questionId = form.get("questionId");
  const file = form.get("file");
  if (typeof questionId !== "string" || !(file instanceof File)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (file.size > rules.checkpoint.maxPhotoBytes * 2) return NextResponse.json({ error: MESSAGES.too_big }, { status: 413 });
  const out = await addAnswerPhoto(user.student.id, id, questionId, { name: file.name, type: file.type, data: Buffer.from(await file.arrayBuffer()) });
  if ("error" in out) return NextResponse.json({ error: MESSAGES[out.error] }, { status: out.error === "not_found" ? 404 : 422 });
  return NextResponse.json({ id: out.id });
}
