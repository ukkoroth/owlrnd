import katex from "katex";
import { mathParts } from "@/domain/mathText";

/**
 * Text with its maths typeset like an exam sheet (KaTeX, owner 2026-12-02): "12x^2y^3z" shows with italic letters,
 * real powers and a true minus sign. Words stay as they are. KaTeX also writes MathML, which screen readers read.
 */
export function MathText({ text }: { text: string | null | undefined }) {
  const s = text ?? "";
  const parts = mathParts(s);
  if (parts.length === 1 && "text" in parts[0]!) return <>{s}</>;
  return (
    <>
      {parts.map((p, i) =>
        "math" in p ? <span key={i} className="math" dangerouslySetInnerHTML={{ __html: katex.renderToString(p.math, { throwOnError: false }) }} /> : <span key={i}>{p.text}</span>,
      )}
    </>
  );
}
