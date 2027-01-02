"use client";

import { useId, useState, type ReactNode } from "react";

/**
 * A small "i" beside a heading (owner, 2026-12-30). What it explains shows on hover, on keyboard focus and on a tap;
 * Escape, tapping again or leaving it closes it. The box spans the nearest positioned parent, above it.
 */
export function InfoTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const open = hover || pinned;
  const close = () => {
    setHover(false);
    setPinned(false);
  };
  return (
    <span className="static inline-flex" onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)} onPointerLeave={(e) => e.pointerType === "mouse" && close()}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        className="-my-2.5 flex h-11 w-11 items-center justify-center text-brand"
        onClick={() => setPinned(!pinned)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHover(true)}
        onBlur={close}
        onKeyDown={(e) => e.key === "Escape" && close()}
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="9.5" />
          <path d="M12 11v6M12 7.2v.1" />
        </svg>
      </button>
      {open && (
        <span id={id} role="tooltip" className="absolute inset-x-0 bottom-full z-20 block whitespace-normal rounded bg-ink px-3.5 py-3 text-sm font-normal text-white shadow-lg">
          {children}
        </span>
      )}
    </span>
  );
}
