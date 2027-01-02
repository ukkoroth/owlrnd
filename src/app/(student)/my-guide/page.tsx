import type { Metadata } from "next";
import { GuidePage } from "@/components/landing/TrackMap";
import { requireShell } from "@/server/auth/current";

export const metadata: Metadata = { title: "How it works · owlrnd" };

export default async function LearnerGuidePage() {
  const { user } = await requireShell("learner");
  return <GuidePage reader={user.student.type === "self_managed" ? "self" : "student"} />;
}
