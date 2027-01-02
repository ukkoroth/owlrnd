import { COVER_SIZE, coverSymbol, type Cover, type CoverColor, type CoverShape } from "@/domain/trackCover";
import { trackColor } from "@/domain/trackColors";
import { ReadyStamp } from "@/components/testPrep/Ready";

type Props = { name: string; colorIndex: number; cover: Cover | null };

/** A track's drawing (owner, 2027-01-02) in the track's own colours, or a sign for its subject. Decoration only. */
function Drawing({ name, colorIndex, cover, className }: Props & { className: string }) {
  const c = trackColor(colorIndex);
  const ink: Record<CoverColor, string> = { dark: c.text, main: c.border, soft: `color-mix(in srgb, ${c.border} 42%, ${c.fill})`, white: "#FFFFFF", yellow: "#FFC94D" };
  const [w, h] = COVER_SIZE;
  const symbol = coverSymbol(name);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} aria-hidden="true" focusable="false" data-track-picture={cover ? "drawing" : "symbol"}>
      {cover ? (
        cover.shapes.map((s, i) => <Shape key={i} s={s} ink={ink} />)
      ) : (
        <text x={w / 2} y={h / 2} dy="0.35em" textAnchor="middle" fontSize={symbol.length > 2 ? 50 : 72} fontWeight={600} fill={c.text}>
          {symbol}
        </text>
      )}
    </svg>
  );
}

function Shape({ s, ink }: { s: CoverShape; ink: Record<CoverColor, string> }) {
  if (s.t === "text")
    return (
      <text x={s.x} y={s.y} fontSize={s.size} fontWeight={700} textAnchor="middle" style={{ fill: ink[s.fill], fontStyle: s.italic ? "italic" : undefined, fontFamily: s.italic ? "var(--font-stix), serif" : undefined }}>
        {s.s}
      </text>
    );
  const stroke = s.stroke && { stroke: ink[s.stroke], strokeWidth: s.sw ?? 3, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const look = { opacity: s.o, style: { fill: "fill" in s && s.fill ? ink[s.fill] : "none", ...stroke } };
  switch (s.t) {
    case "circle": return <circle cx={s.x} cy={s.y} r={s.r} {...look} />;
    case "ellipse": return <ellipse cx={s.x} cy={s.y} rx={s.rx} ry={s.ry} transform={s.turn ? `rotate(${s.turn} ${s.x} ${s.y})` : undefined} {...look} />;
    case "rect": return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={s.round} {...look} />;
    case "line": return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...look} />;
    case "path": return <path d={s.d} {...look} />;
  }
}

/** Across the top of a card that isn't a track's own (the first exam being prepared). The card needs `relative overflow-hidden`. */
export function TrackBanner(p: Props) {
  return (
    <div className="-mx-5 -mt-5 mb-4 flex h-[104px] shrink-0 items-center justify-center md:-mx-6 md:-mt-6" style={{ background: trackColor(p.colorIndex).fill }}>
      <Drawing {...p} className="h-24 w-32" />
    </div>
  );
}

/**
 * The top of a track's card and of its page (owner, 2027-01-02): the drawing, the expected score's ring at the right once
 * there is one, and the Ready stamp at the left once a mock test reached the goal.
 */
export function TrackTop({ score, stamp, ...p }: Props & { score: number | null; stamp: number | null }) {
  return (
    <div className="relative flex h-[104px] w-full shrink-0 items-center justify-center overflow-hidden" style={{ background: trackColor(p.colorIndex).fill }}>
      {stamp !== null && <ReadyStamp score={stamp} colorIndex={p.colorIndex} />}
      <Drawing {...p} className={`h-24 w-32 ${stamp !== null ? "scale-[.85]" : score !== null ? "mr-[72px]" : ""}`} />
      {score !== null && <ScoreRing score={score} colorIndex={p.colorIndex} className="absolute right-3.5 top-[18px]" />}
    </div>
  );
}

/** The expected score out of 100 (rules §4a): a ring in the track's colour around its number. What it is shows on hover and is read out. */
export function ScoreRing({ score, colorIndex, className = "" }: { score: number; colorIndex: number; className?: string }) {
  const c = trackColor(colorIndex);
  const ring = { cx: 34, cy: 34, r: 27, fill: "none", strokeWidth: 6 };
  return (
    <svg width="68" height="68" viewBox="0 0 68 68" role="img" aria-label={`Expected score: ${score} out of 100`} className={className}>
      <title>Expected score</title>
      <circle cx="34" cy="34" r="34" fill="#fff" />
      <circle {...ring} stroke={c.fill} />
      {score > 0 && <circle {...ring} stroke={c.border} strokeLinecap="round" pathLength={100} strokeDasharray={`${score} 100`} transform="rotate(-90 34 34)" />}
      <text x="34" y="34" dy="0.36em" textAnchor="middle" fontSize={score > 99 ? 18 : 21} fontWeight={700} fill={c.text}>
        {score}
      </text>
    </svg>
  );
}

/** Small, beside the track's name: past exams and the top of exams, lessons and flashcards. */
export function TrackMark({ className = "", ...p }: Props & { className?: string }) {
  return (
    <span className={`inline-flex h-9 w-12 shrink-0 overflow-hidden rounded ${className}`} style={{ background: trackColor(p.colorIndex).fill }}>
      <Drawing {...p} className="h-full w-full p-0.5" />
    </span>
  );
}
