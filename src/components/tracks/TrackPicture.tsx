import { COVER_SIZE, coverSymbol, type Cover, type CoverColor, type CoverShape } from "@/domain/trackCover";
import { trackColor } from "@/domain/trackColors";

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

/** Across the top of a track's card. The card needs `relative overflow-hidden`; TrackEdge lies over it. */
export function TrackBanner(p: Props) {
  return (
    <div className="-mx-5 -mt-5 mb-4 flex h-[120px] shrink-0 justify-center md:-mx-6 md:-mt-6" style={{ background: trackColor(p.colorIndex).fill }}>
      <Drawing {...p} className="h-full w-full max-w-[200px] py-1" />
    </div>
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
