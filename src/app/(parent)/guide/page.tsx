import type { Metadata } from "next";
import { GuidePage } from "@/components/landing/TrackMap";
import { requireShell } from "@/server/auth/current";

export const metadata: Metadata = { title: "How it works · owlrnd" };

export default async function ParentGuidePage() {
  await requireShell("parent");
  return <GuidePage reader="parent" />;
}
