"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * "Track created." in the corner (owner, 2027-01-02): it closes by itself after a few seconds, or with its button. The
 * address drops ?created=1 only then, so a page that re-reads itself while the exam is written keeps the message.
 */
export function CreatedMessage({ title, children, forMs = 8_000 }: { title: string; children: ReactNode; forMs?: number }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOpen(false), forMs);
    return () => clearTimeout(id);
  }, [forMs]);
  useEffect(() => {
    if (!open) window.history.replaceState(null, "", window.location.pathname);
  }, [open]);
  if (!open) return null;
  return (
    <div role="status" className="fixed bottom-4 right-4 z-30 flex w-[360px] max-w-[calc(100vw-2rem)] items-start gap-3 rounded border border-line-input bg-card py-3 pl-4 pr-1.5 shadow-lg">
      <span aria-hidden="true" className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-white">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </span>
      <p className="flex-1 text-[15px]">
        <strong>{title}</strong> {children}
      </p>
      <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="-mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded text-xl text-ink-muted hover:text-ink">
        ×
      </button>
    </div>
  );
}
