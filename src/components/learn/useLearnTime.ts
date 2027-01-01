"use client";

import { useCallback, useEffect, useRef } from "react";
import { moveInLessons, openLessons } from "@/app/_actions/learnFirst";

/**
 * Keeps the time spent on a track's lessons (owner, 2027-01-01). A visit runs while the page is in view; leaving the tab
 * or the page ends it, coming back starts another, so time away isn't counted. Returns what to call at each move.
 * A call that fails is let go: lessons never wait for it.
 */
export function useLearnTime(trackId: string): () => void {
  const visit = useRef<Promise<string | null> | null>(null);
  const move = useCallback(() => {
    void visit.current?.then((id) => (id ? moveInLessons(trackId, id) : undefined)).catch(() => undefined);
  }, [trackId]);
  useEffect(() => {
    const open = () => {
      visit.current ??= openLessons(trackId).catch(() => null);
    };
    const leave = () => {
      move();
      visit.current = null;
    };
    const onChange = () => (document.visibilityState === "visible" ? open() : leave());
    onChange();
    document.addEventListener("visibilitychange", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      leave();
    };
  }, [trackId, move]);
  return move;
}
