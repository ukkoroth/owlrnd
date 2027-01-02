import type { Metadata } from "next";
import { ActivityView } from "@/components/activity/ActivityView";
import { requireShell } from "@/server/auth/current";

export const metadata: Metadata = { title: "Activity · owlrnd" };
export const dynamic = "force-dynamic";

// A self-managed learner's own. A parent's child has no such page (rules §10a): ActivityView answers not found.
export default async function MyActivityPage() {
  const { actor } = await requireShell("learner");
  return <ActivityView actor={actor} students={[]} />;
}
