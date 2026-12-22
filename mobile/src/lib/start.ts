import { router } from "expo-router";
import type { Me } from "@api";
import { api } from "./api";

/** Where a signed-in learner goes: whatever set-up is left, then Home. */
export function openApp(me: Me) {
  if (router.canDismiss()) router.dismissAll();
  if (me.consent.state === "pending" && !me.consent.asked) router.replace("/parent");
  else if (!me.board || !me.classLevel) router.replace("/board");
  else router.replace("/home");
}
export const openAppFresh = async () => openApp(await api<Me>("GET", "me"));
