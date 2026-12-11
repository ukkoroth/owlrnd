"use client";

import { useEffect, useRef } from "react";
import type { Scene } from "@/domain/visualScene";
import { SceneEngine } from "./sceneEngine";

/**
 * A picture question's figure (owner, 2026-12-11; docs/plan-topic-mastery.md): the scene drawn finished and still, in
 * the question itself, with its caption as a title. No steps or Replay: it is part of the question, not an
 * explanation. Same height every time, so paging measures it correctly (rules §5).
 */
export function FigureView({ scene, className = "" }: { scene: Scene; className?: string }) {
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current) return;
    const e = new SceneEngine(svgRef.current, scene, () => {});
    e.showAll();
    return () => e.stop();
  }, [scene]);
  const [w, h] = scene.size;
  const title = scene.steps[0]?.caption;
  return (
    <figure className={`font-sans ${className}`}>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={scene.alt}
        className="block h-auto max-h-[min(220px,28dvh)] w-full max-w-[460px] border border-[#E6E3DA] bg-white font-sans"
      />
      {title && <figcaption className="mt-1 text-[13px] text-paper-ink">{title}</figcaption>}
    </figure>
  );
}
