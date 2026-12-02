"use client";

import { MathText } from "@/components/MathText";
import { useEffect, useRef, useState } from "react";
import type { Scene } from "@/domain/visualScene";
import { SceneEngine } from "./sceneEngine";

/**
 * A picture the learner steps through (the missing piece's key idea, owner 2026-12-02): Back and Next move one
 * step, each step's new part animates in, and its caption shows below. Replay starts again from step 1.
 */
export function SceneStepper({ scene }: { scene: Scene }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const engine = useRef<SceneEngine | null>(null);
  const total = scene.steps.length;
  const [k, setK] = useState(total ? 1 : 0);

  useEffect(() => {
    if (!svgRef.current) return;
    engine.current = new SceneEngine(svgRef.current, scene, () => {});
    return () => engine.current?.stop();
  }, [scene]);

  useEffect(() => {
    void engine.current?.goTo(k);
  }, [k, scene]);

  const [w, h] = scene.size;
  return (
    <figure className="font-sans">
      <svg ref={svgRef} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={scene.alt} className="block h-auto max-h-[min(360px,45dvh)] w-full bg-white" />
      <figcaption className="mt-3 min-h-[52px] rounded bg-page px-3.5 py-3 text-base text-ink" aria-live="polite">
        {total ? (
          <>
            <span className="mr-2 text-sm font-semibold text-ink-muted">
              Part {k} of {total}
            </span>
            <MathText text={scene.steps[k - 1]?.caption} />
          </>
        ) : (
          scene.alt
        )}
      </figcaption>
      {total > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="btn-outline min-h-touch px-4" onClick={() => setK((x) => Math.max(1, x - 1))} disabled={k <= 1}>
            ← Back
          </button>
          <button type="button" className="btn-primary min-h-touch px-4" onClick={() => setK((x) => Math.min(total, x + 1))} disabled={k >= total}>
            Next step →
          </button>
          <button
            type="button"
            className="btn-outline min-h-touch px-4"
            onClick={() => {
              setK(1);
              void engine.current?.goTo(1);
            }}
          >
            ↻ From the start
          </button>
        </div>
      )}
    </figure>
  );
}
