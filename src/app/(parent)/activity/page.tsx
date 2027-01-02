import type { Metadata } from "next";
import { ActivityView } from "@/components/activity/ActivityView";
import { requireShell } from "@/server/auth/current";
import { listStudents } from "@/server/students";

export const metadata: Metadata = { title: "Activity · owlrnd" };
export const dynamic = "force-dynamic";

export default async function ParentActivityPage() {
  const { actor } = await requireShell("parent");
  return <ActivityView actor={actor} students={(await listStudents(actor)).map(({ id, name }) => ({ id, name }))} />;
}
