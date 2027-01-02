import { minutesWords } from "@/domain/trackType";
import type { PlanStep } from "@/domain/trackPlan";

/** The steps as a route: across on a wide screen (up to 6 steps), down on a phone. `first`: the first step is where the track starts. */
export function PlanRoute({ steps, first = false }: { steps: PlanStep[]; first?: boolean }) {
  return (
    <ol className={`plan-route ${steps.length <= 6 ? "plan-route-wide" : ""}`}>
      {steps.map((s, i) => (
        <li key={`${s.name}-${i}`} aria-current={first && i === 0 ? "step" : undefined} className={s.final ? "plan-final" : first && i === 0 ? "plan-here" : undefined}>
          <span aria-hidden="true" className="plan-dot">
            {s.mark}
          </span>
          <strong className="block text-[15px] leading-snug">{s.name}</strong>
          <span className="mt-0.5 block text-[13px] leading-snug text-ink-muted">
            {s.note.map((n) => (
              <span key={n} className="block [overflow-wrap:anywhere]">
                {n}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** One sitting drawn to scale: the parts, then the exams. */
export function TimeBar({ parts, exams }: { parts: number[]; exams: number }) {
  const lessons = parts.reduce((a, b) => a + b, 0);
  const all = lessons + exams;
  const at = (m: number) => `${(m / all) * 100}%`;
  const step = all > 360 ? 120 : 60;
  const gap = all * 0.13;
  const hours = Array.from({ length: Math.floor(all / step) }, (_, i) => (i + 1) * step).filter((m) => Math.abs(m - lessons) > gap && all - m > gap);
  return (
    <div className="mt-6" role="img" aria-label={`${parts.length} ${parts.length === 1 ? "part" : "parts"} of ${parts[0]} minutes, then about ${minutesWords(exams)} of Fast Track exams`}>
      <div className="flex h-[22px] gap-[3px]">
        {parts.map((m, i) => (
          <i key={i} className={`block ${i ? "bg-pale-2" : "bg-brand"}`} style={{ flex: m }} />
        ))}
        <i className="block bg-[#F6E3A8]" style={{ flex: exams }} />
      </div>
      <div className="relative mt-1.5 h-5 text-[13px] text-ink-muted">
        <span className="absolute left-0">Start</span>
        {hours.map((m) => (
          <span key={m} className="absolute -translate-x-1/2" style={{ left: at(m) }}>
            {m / 60} h
          </span>
        ))}
        <span className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: at(lessons) }}>
          {minutesWords(lessons)}: ⚡ exams
        </span>
        <span className="absolute right-0">{minutesWords(all)}</span>
      </div>
    </div>
  );
}
