"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { startPlan } from "@/app/_actions/learnFirst";
import { enterFullscreen } from "@/components/exam/fullscreen";

/** Start on "Your plan": opens the first exam or lesson, and the plan isn't shown again. */
export function StartPlan({ trackId, href, exam }: { trackId: string; href: string; exam: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="btn-primary h-[52px] shrink-0 px-7 text-base sm:min-w-[150px]"
      disabled={pending}
      onClick={() => {
        if (exam) enterFullscreen(); // only a click may ask for it
        start(async () => {
          await startPlan(trackId).catch(() => {});
          router.replace(href);
        });
      }}
    >
      {pending ? "One moment…" : "Start"}
    </button>
  );
}
