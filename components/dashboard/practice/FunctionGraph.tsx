"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { GraphSpec } from "@/lib/dashboard/bank";
import { STILL_FIGURE, stopDrag } from "@/lib/cke/InlineFigure";
import { cn } from "@/lib/cn";

/*
 * The graph (fullPlatform.md §20): the axes, a unit grid, the function, and
 * its named points (roots, the vertex). Like every figure in a task it is a
 * still picture: no pointer readout, no drag, no selection (2026-11-16).
 */

const W = 560;
// Short enough that the answer and the action stay in view under it on a laptop.
const H = 280;
const PAD = 28;

const fmt = (value: number) => (Math.round(value * 100) / 100).toString().replace("-", "−").replace(".", ",");

export function FunctionGraph({ graph, className }: { graph: GraphSpec; className?: string }) {
  const id = useId();
  const ref = useRef<SVGSVGElement>(null);
  // The drawing scales with its column; its labels should not. `unit` is one screen pixel in the drawing's units.
  const [unit, setUnit] = useState(1);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setUnit(W / Math.max(1, entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const tick = { fontSize: 11 * unit };
  const [x0, x1] = graph.domain;
  const [y0, y1] = graph.range;
  const sx = (value: number) => PAD + ((value - x0) / (x1 - x0)) * (W - PAD * 2);
  const sy = (value: number) => H - PAD - ((value - y0) / (y1 - y0)) * (H - PAD * 2);

  const path = useMemo(() => {
    const steps = 240;
    let d = "";
    let pen = false;
    for (let step = 0; step <= steps; step++) {
      const value = x0 + ((x1 - x0) * step) / steps;
      const y = graph.fn(value);
      if (!Number.isFinite(y) || y < y0 - (y1 - y0) || y > y1 + (y1 - y0)) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${sx(value).toFixed(1)} ${sy(y).toFixed(1)}`;
      pen = true;
    }
    return d;
    // The spec is static per question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph]);

  const xs = Array.from({ length: Math.floor(x1) - Math.ceil(x0) + 1 }, (_, index) => Math.ceil(x0) + index);
  const ys = Array.from({ length: Math.floor(y1) - Math.ceil(y0) + 1 }, (_, index) => Math.ceil(y0) + index);
  const yStep = ys.length > 14 ? Math.ceil(ys.length / 10) : 1;

  return (
    <figure className={cn("overflow-hidden rounded-cards border border-ash bg-white", STILL_FIGURE, className)} onDragStart={stopDrag}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={`${id}-label`}
        className="block w-full"
      >
        <title id={`${id}-label`}>Wykres: {graph.label}</title>
        {/* Unit grid */}
        {xs.map((value) => (
          <line key={`x${value}`} x1={sx(value)} x2={sx(value)} y1={PAD / 2} y2={H - PAD / 2} stroke="var(--color-paper-mist)" />
        ))}
        {ys.filter((value) => value % yStep === 0).map((value) => (
          <line key={`y${value}`} x1={PAD / 2} x2={W - PAD / 2} y1={sy(value)} y2={sy(value)} stroke="var(--color-paper-mist)" />
        ))}
        {/* Axes */}
        {y0 <= 0 && y1 >= 0 ? <line x1={PAD / 2} x2={W - PAD / 2} y1={sy(0)} y2={sy(0)} stroke="var(--color-smoke)" strokeWidth="1.25" /> : null}
        {x0 <= 0 && x1 >= 0 ? <line x1={sx(0)} x2={sx(0)} y1={PAD / 2} y2={H - PAD / 2} stroke="var(--color-smoke)" strokeWidth="1.25" /> : null}
        {xs.map((value) =>
          value === 0 ? null : (
            <text key={`tx${value}`} x={sx(value)} y={Math.min(H - 8, Math.max(14, sy(0) + 14 * unit))} textAnchor="middle" className="fill-fog tabular-nums" style={tick}>
              {fmt(value)}
            </text>
          ),
        )}
        {ys.filter((value) => value !== 0 && value % yStep === 0).map((value) => (
          <text key={`ty${value}`} x={Math.max(10, Math.min(W - 10, sx(0) - 8 * unit))} y={sy(value) + 4 * unit} textAnchor="end" className="fill-fog tabular-nums" style={tick}>
            {fmt(value)}
          </text>
        ))}
        {/* The function */}
        <path d={path} fill="none" stroke="#2563eb" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        {graph.points?.map((point) => {
          // The label sits on the side away from the y-axis, so it never runs into the axis' numbers.
          const left = x0 <= 0 && x1 >= 0 && point.x < 0;
          return (
            <g key={point.label}>
              <circle cx={sx(point.x)} cy={sy(point.y)} r={4 * unit} fill="#2563eb" stroke="white" strokeWidth={2 * unit} />
              <text x={sx(point.x) + (left ? -8 : 8) * unit} y={sy(point.y) + 16 * unit} textAnchor={left ? "end" : "start"} className="fill-steel font-medium" style={tick}>
                {point.label}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption className="flex min-h-10 flex-wrap items-center justify-between gap-2 border-t border-ash bg-canvas-muted px-3 py-2 text-xs">
        <span className="font-medium text-charcoal">{graph.label}</span>
      </figcaption>
    </figure>
  );
}
