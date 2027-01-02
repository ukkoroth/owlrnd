const base = {
  "aria-hidden": true,
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function StudentsIcon() {
  return (
    <svg {...base}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c2.2.7 3.5 2.4 3.5 5.2" />
    </svg>
  );
}

export function ExamsIcon() {
  return (
    <svg {...base}>
      <path d="M4 20V10M10 20V4M16 20v-7M2 20h20" />
    </svg>
  );
}

/** A bell: the Activity page (owner, 2027-01-02). */
export function ActivityIcon() {
  return (
    <svg {...base}>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 8h-17C3.5 16 6 15 6 9Z" />
      <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
    </svg>
  );
}

/** A question mark: "How it works" (owner, 2027-01-02). */
export function GuideIcon() {
  return (
    <svg {...base}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.3 9.5a2.8 2.8 0 1 1 4.2 2.4c-1 .6-1.5 1-1.5 2.1M12 17.2v.1" />
    </svg>
  );
}

/** Stacked layers: "Tracks" in a self-managed learner's sidebar (sm-3c). */
export function TracksIcon() {
  return (
    <svg {...base}>
      <path d="M12 3 2.5 8 12 13l9.5-5L12 3Z" />
      <path d="m2.5 12.5 9.5 5 9.5-5" />
    </svg>
  );
}

export function StarIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z" />
    </svg>
  );
}

export function ChevronUpIcon() {
  return (
    <svg {...base} width={16} height={16} strokeWidth={2.4}>
      <path d="M6 15l6-6 6 6" />
    </svg>
  );
}

/** The missing piece's bulb (owner, 2026-12-02). */
export function BulbIcon({ size = 22 }: { size?: number }) {
  return (
    <svg {...base} width={size} height={size}>
      <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
      <path d="M9 18h6M10 22h4" />
    </svg>
  );
}
