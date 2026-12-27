"use client";

import { useRef, useState } from "react";
import { Eraser, PenLine, PenTool } from "lucide-react";
import { inkPath, touches, type InkKind, type InkPoint } from "@/components/dashboard/simulation/ink";
import { cn } from "@/lib/cn";

/*
 * The hero's pens: the visitor writes over the header with the sitting's own
 * two inks and rubs out what they drew, never the working underneath. Nothing
 * is saved. A desktop with a mouse only (from 1112px): elsewhere both the
 * sheet and its tools are out of the layout, and the page scrolls as usual.
 *
 * It renders into the hero's right column, but the drawing layer covers the
 * whole header: it is placed against the nearest positioned ancestor, so the
 * elements in between must stay static.
 */

type Tool = InkKind | "eraser";
type Mark = { id: number; kind: InkKind; points: InkPoint[] };
type Point = readonly [number, number];

const TOOLS = [
  { key: "pen", label: "Długopis", icon: PenLine },
  { key: "nib", label: "Pióro", icon: PenTool },
  { key: "eraser", label: "Gumka", icon: Eraser },
] as const;

const ERASER_RADIUS = 10;

export function HeroDrawing() {
  const [tool, setTool] = useState<Tool>("pen");
  const [marks, setMarks] = useState<Mark[]>([]);
  /** Where the pointer was last, while it is down. */
  const last = useRef<Point | null>(null);
  const nextId = useRef(0);

  const at = (event: React.PointerEvent<SVGSVGElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };
  const erase = (from: Point, to: Point) =>
    setMarks((all) => {
      const kept = all.filter((mark) => !touches(mark.points.flatMap(([x, y]) => [x, y]), from, to, ERASER_RADIUS));
      return kept.length === all.length ? all : kept;
    });

  const down = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const point = at(event);
    last.current = point;
    event.currentTarget.setPointerCapture(event.pointerId);
    if (tool === "eraser") return erase(point, point);
    const mark: Mark = { id: nextId.current++, kind: tool, points: [point] };
    setMarks((all) => [...all, mark]);
  };
  const move = (event: React.PointerEvent<SVGSVGElement>) => {
    const from = last.current;
    if (!from || !event.isPrimary) return;
    const point = at(event);
    if (Math.hypot(point[0] - from[0], point[1] - from[1]) < 1.2) return;
    last.current = point;
    if (tool === "eraser") return erase(from, point);
    setMarks((all) => all.map((mark, index) => (index === all.length - 1 ? { ...mark, points: [...mark.points, point] } : mark)));
  };
  const up = () => {
    last.current = null;
  };

  return (
    <>
      <svg
        aria-hidden
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        className={cn(
          "absolute inset-0 z-[1] hidden size-full touch-pan-y select-none text-[#5b21b6] min-[69.5rem]:[@media(hover:hover)]:block",
          tool === "eraser" ? "cursor-cell" : "cursor-crosshair",
        )}
      >
        {marks.map((mark) => (
          <path key={mark.id} d={inkPath(mark.points, mark.kind, 1.3)} fill="currentColor" />
        ))}
      </svg>
      <div
        role="group"
        aria-label="Przybory do pisania"
        className="animate-slide-up-fade relative z-[2] hidden gap-1 rounded-lg border border-smoke bg-white p-[5px] min-[69.5rem]:[@media(hover:hover)]:flex"
        style={{ "--offset": "10px", "--delay": "200ms" } as React.CSSProperties}
      >
        {TOOLS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={tool === key}
            onClick={() => setTool(key)}
            className={cn(
              "focus-ring flex h-[30px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[5px] border text-xs font-medium transition-colors",
              tool === key ? "border-ash bg-paper-mist text-charcoal" : "border-transparent text-fog hover:text-charcoal",
            )}
          >
            <Icon className="size-3.5" strokeWidth={1.75} aria-hidden />
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
