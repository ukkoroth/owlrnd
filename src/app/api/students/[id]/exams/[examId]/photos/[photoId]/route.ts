import { NextResponse, type NextRequest } from "next/server";
import { actorOf, getCurrentUser } from "@/server/auth/current";
import { answerPhoto } from "@/server/exams";
import { getOwnStudent } from "@/server/students";

/** A photo of working on a child's written answer, for the parent viewing the marked paper (rules §10). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; examId: string; photoId: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role !== "parent") return new NextResponse("Unauthorized", { status: 401 });
  const { id, examId, photoId } = await params;
  const student = await getOwnStudent(actorOf(user), id);
  if (!student) return new NextResponse("Not found", { status: 404 });
  const file = await answerPhoto(student.id, examId, photoId);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.data), {
    headers: { "Content-Type": file.contentType, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
