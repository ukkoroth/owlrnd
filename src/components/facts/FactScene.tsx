"use client";

import { useEffect, useRef } from "react";
import type { Scene } from "@/domain/visualScene";
import { SceneEngine } from "@/components/visuals/sceneEngine";

/** A fact's drawn picture (owner, 2026-12-11): the finished drawing, filling its box, with its captions read out. */
export function FactScene({ scene }: { scene: Scene }) {
  const svgRef = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!svgRef.current) return;
    const e = new SceneEngine(svgRef.current, scene, () => {});
    e.showAll();
    return () => e.stop();
  }, [scene]);
  const [w, h] = scene.size;
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={[scene.alt, ...scene.steps.map((s) => s.caption)].join(" ")}
      className="block h-auto max-h-[300px] w-full bg-white font-sans"
    />
  );
}
