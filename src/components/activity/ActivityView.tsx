import { notFound } from "next/navigation";
import type { Actor } from "@/domain/permissions";
import { activityPage, activitySeenAt } from "@/server/activity";
import { PageHeader } from "../PageHeader";
import { ActivityList } from "./ActivityList";

/** The Activity page for a parent, or for a self-managed learner's own tracks (owner, 2027-01-02; rules §10a). */
export async function ActivityView({ actor, students }: { actor: Actor; students: { id: string; name: string }[] }) {
  const openedAt = new Date();
  const since = await activitySeenAt(actor);
  const first = since && (await activityPage(actor, {}, { since, now: openedAt }));
  if (!first) notFound();
  return (
    <>
      <PageHeader title="Activity" subtitle={actor.kind === "parent" ? "Everything that happened on your students' tracks, newest first." : "Everything that happened on your tracks, newest first."} />
      <ActivityList first={first} since={since.toISOString()} openedAt={openedAt.toISOString()} students={students} />
    </>
  );
}
