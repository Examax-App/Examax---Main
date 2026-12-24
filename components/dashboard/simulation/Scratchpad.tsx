"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Eraser, Maximize2, PenLine, Redo2, Trash2, Undo2 } from "lucide-react";
import { Popover } from "@/components/dashboard/Floating";
import { ConfirmDialog } from "@/components/dashboard/kit";
import type { IconComponent } from "@/lib/icon";
import { inkPath, type InkKind } from "@/components/dashboard/simulation/ink";
import { cn } from "@/lib/cn";

/*
 * The drawing core every paper in the product shares: the practice's
 * Brudnopis, a task's "Obliczenia" and the simulation's printed Brudnopis.
 * Each tool has its own job: the pen writes; the eraser (S, M or L, its ring
 * following the pointer) rubs out only the ink under it, splitting a line
 * where it passes; ↶ and ↷ (⌘Z, ⇧⌘Z) undo and redo a step; the bin clears
 * the page after asking, and even that can be undone. Each page is kept in
 * this browser for its owner (a simulation attempt or a practice); it is
 * never graded.
 *
 * Input is Pointer Events only. A stylus ("pen") draws with its pressure and
 * every coalesced sample; its eraser end or barrel button (button 5 /
 * buttons & 32) erases while held, then the tool in hand comes back. Once a
 * stylus has been seen, a finger never draws — a resting palm is ignored
 * and one finger scrolls; before that, one finger draws. Two fingers always
 * scroll, both ways. A mouse draws as before.
 *
 * Three papers (`layout`):
 *   page      the practice's Brudnopis: three boxes wide and three tall,
 *             scrolling both ways inside its box (wheel, shift+wheel,
 *             trackpad, two fingers). x is a share of the paper's width,
 *             y px from its top.
 *   print     the simulation's printed page: one page, ink as on white paper.
 *   fit       "Obliczenia": no scroll, the paper's height a fixed ratio of
 *             its width, and both coordinates shares of the width — so the
 *             same strokes land on the same squares in the task's box and in
 *             its full-screen view (squares: 30 across).
 *
 * Ink is drawn on canvases, not in React: a line in progress goes straight
 * onto its own canvas a frame at a time and reaches the page's state once,
 * when the pointer lifts, so drawing never re-renders the page around it.
 * `smart` tidies a finished line: a nearly straight one becomes straight,
 * any other is smoothed once (Chaikin).
 */

export type ScratchTool = "pen" | "eraser";
export type EraserSize = "s" | "m" | "l";
/** The eraser's radius in pixels, by size. */
const ERASER: Record<EraserSize, number> = { s: 5, m: 11, l: 22 };
/** A point: x and y in the paper's units (see `layout`), and a stylus's pressure (0–1) when there was one. */
type Point = [number, number] | [number, number, number];
export type PenColor = "ink" | "blue" | "red" | "green";
/** A line: its colour (missing on pages saved before colours: ink), its points, and — drawn in a sitting — the pen it was drawn with (ink.ts). */
export type Stroke = { c?: PenColor; k?: InkKind; p: Point[] };
export type ScratchLayout = "page" | "print" | "fit";

const PEN_COLORS: PenColor[] = ["ink", "blue", "red", "green"];
/** Each colour on light paper and on dark (the token colours: charcoal, electric-blue, alert-red, vivid-green). */
const INK: Record<PenColor, [string, string]> = { ink: ["#171717", "#ededed"], blue: ["#2563eb", "#60a5fa"], red: ["#dc2626", "#f87171"], green: ["#16a34a", "#4ade80"] };
const COLOR_LABEL: Record<PenColor, string> = { ink: "Czarny", blue: "Niebieski", red: "Czerwony", green: "Zielony" };
const SWATCH: Record<PenColor, string> = { ink: "bg-charcoal", blue: "bg-electric-blue", red: "bg-alert-red", green: "bg-vivid-green" };

/** The page's paper width, in boxes. */
const PAGE_WIDE = 3;
/** "Obliczenia": squares across, and the paper's height as a share of its width. */
const FIT_SQUARES = 30;
export const FIT_RATIO = 0.5;
/** The grid's square on the page and print papers. */
const SQUARE = 20;

/** The pen's cursor: a 20px pen, its nib at the bottom left (the hotspot), ink with a white outline so it reads on dark paper too. */
const PEN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 20 20'><path d='M2 18l1.2-4.4L13.8 3a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L6.4 16.8z' fill='#171717' stroke='#ffffff' stroke-width='1.5' stroke-linejoin='round'/></svg>")}") 2 18, crosshair`;

const keyOf = (ownerId: string) => `examax:dashboard:scratch:${ownerId}`;
/** The stored shape's version: 2 since the Brudnopis became three boxes wide (its pages' x then ÷ 3). */
const VERSION = 2;

/** A saved line, in either shape: a bare list of points (before colours) or `{ c, p }`. Anything else is dropped. */
function strokeOf(value: unknown): Stroke | null {
  if (Array.isArray(value)) return { p: value as Point[] };
  if (value && typeof value === "object" && Array.isArray((value as Stroke).p)) {
    const { c, k, p } = value as Stroke;
    return { ...(c && PEN_COLORS.includes(c) ? { c } : {}), ...(k === "pen" || k === "nib" ? { k } : {}), p };
  }
  return null;
}

/** Whether a stored page is a practice's Brudnopis (keyed by its question), the only paper that widened. */
const isPagePaper = (page: string) => page !== "brudnopis" && !page.includes(":");

function load(ownerId: string): Record<string, Stroke[]> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(keyOf(ownerId)) ?? "{}") as unknown;
    if (!saved || typeof saved !== "object") return {};
    const versioned = (saved as { v?: unknown }).v === VERSION;
    const raw = (versioned ? (saved as { pages?: unknown }).pages : saved) as Record<string, unknown> | undefined;
    if (!raw || typeof raw !== "object") return {};
    const pages = Object.fromEntries(Object.entries(raw).map(([page, strokes]) => [page, Array.isArray(strokes) ? strokes.map(strokeOf).filter((stroke): stroke is Stroke => !!stroke) : []]));
    if (versioned) return pages;
    // Saved before the paper widened: a practice page's x was a share of one box, now of three. Converted once.
    const migrated = Object.fromEntries(Object.entries(pages).map(([page, strokes]) => [page, isPagePaper(page) ? strokes.map((stroke) => ({ ...stroke, p: stroke.p.map((point) => [Math.round((point[0] / PAGE_WIDE) * 10_000) / 10_000, ...point.slice(1)] as Point) })) : strokes]));
    save(ownerId, migrated);
    return migrated;
  } catch {
    return {};
  }
}

function save(ownerId: string, pages: Record<string, Stroke[]>) {
  try {
    window.localStorage.setItem(keyOf(ownerId), JSON.stringify({ v: VERSION, pages }));
  } catch {
    // Storage full or blocked: the page stays for this visit.
  }
}

/**
 * The page's strokes for one task, its history for undo and redo (this
 * visit only), and a way to clear it — shared by the pad and its toolbar.
 * `write(next, true)` folds a change into the last step. Several pads of
 * one owner (a task's Brudnopis and its Obliczenia) each write only their
 * own page into the stored record.
 */
export function useScratch(ownerId: string, questionId: string) {
  const [pages, setPages] = useState<Record<string, Stroke[]>>(() => (typeof window === "undefined" ? {} : load(ownerId)));
  const [history, setHistory] = useState<Record<string, { past: Stroke[][]; future: Stroke[][] }>>({});
  const strokes = useMemo(() => pages[questionId] ?? [], [pages, questionId]);
  const steps = history[questionId] ?? { past: [], future: [] };
  const put = useCallback(
    (next: Stroke[]) => {
      save(ownerId, { ...load(ownerId), [questionId]: next });
      setPages((current) => ({ ...current, [questionId]: next }));
    },
    [ownerId, questionId],
  );
  const write = useCallback(
    (next: Stroke[], coalesce = false) => {
      if (!coalesce) setHistory((current) => ({ ...current, [questionId]: { past: [...(current[questionId]?.past ?? []), strokes].slice(-50), future: [] } }));
      put(next);
    },
    [put, questionId, strokes],
  );
  const undo = () => {
    const previous = steps.past.at(-1);
    if (!previous) return;
    setHistory((current) => ({ ...current, [questionId]: { past: steps.past.slice(0, -1), future: [strokes, ...steps.future] } }));
    put(previous);
  };
  const redo = () => {
    const next = steps.future[0];
    if (!next) return;
    setHistory((current) => ({ ...current, [questionId]: { past: [...steps.past, strokes], future: steps.future.slice(1) } }));
    put(next);
  };
  return { strokes, write, clear: () => write([]), undo, redo, canUndo: steps.past.length > 0, canRedo: steps.future.length > 0 };
}

/** A square toolbar button; given `pressed`, a toggle that stays pressed while its tool is on. */
export function IconToggle({ label, pressed, onClick, icon: Icon, tone = "blue", disabled = false }: { label: string; pressed?: boolean; onClick: () => void; icon: IconComponent; tone?: "blue" | "amber"; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "grid size-8 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50 disabled:pointer-events-none disabled:opacity-40",
        pressed ? (tone === "amber" ? "bg-soft-amber text-[#c2410c] [html[data-dashboard-theme=dark]_&]:text-[#fb923c]" : "bg-soft-blue text-electric-blue") : "text-steel hover:bg-paper-mist hover:text-charcoal",
      )}
    >
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
    </button>
  );
}

/**
 * The paper's tools — Pióro with its colour (a popover of four) while it is on, Gumka with
 * its three sizes while it is on, Cofnij and Ponów, Wyczyść (after a
 * confirm) — as the practice's toolbar sets them. With `keys`, ⌘Z and ⇧⌘Z
 * work anywhere outside a text field (one toolbar on the page takes them).
 * `colors` off keeps the pen black (Obliczenia); `onExpand` adds "Pełny ekran".
 */
export function ScratchTools({ tool, onTool, size, onSize, color, onColor, scratch, keys = true, colors = true, clear = true, onExpand }: { tool: ScratchTool; onTool: (tool: ScratchTool) => void; size: EraserSize; onSize: (size: EraserSize) => void; color?: PenColor; onColor?: (color: PenColor) => void; scratch: ReturnType<typeof useScratch>; keys?: boolean; colors?: boolean; clear?: boolean; onExpand?: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const { undo, redo } = scratch;
  useEffect(() => {
    if (!keys) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key?.toLowerCase() !== "z" || (event.target as HTMLElement | null)?.closest("input, textarea, select, [contenteditable=true]")) return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, keys]);
  return (
    <>
      <IconToggle label="Pióro" pressed={tool === "pen"} onClick={() => onTool("pen")} icon={PenLine} />
      <IconToggle label="Gumka" pressed={tool === "eraser"} onClick={() => onTool("eraser")} icon={Eraser} />
      {tool === "pen" && colors && color && onColor ? <PenColorPicker color={color} onColor={onColor} /> : null}
      {tool === "eraser" ? (
        <span role="radiogroup" aria-label="Rozmiar gumki" className="flex items-center gap-0.5 px-0.5">
          {(["s", "m", "l"] as const).map((entry) => (
            <button key={entry} type="button" role="radio" aria-checked={size === entry} aria-label={{ s: "Mała", m: "Średnia", l: "Duża" }[entry]} onClick={() => onSize(entry)} className={cn("grid size-7 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", size === entry ? "bg-soft-blue text-electric-blue" : "text-steel hover:bg-paper-mist")}>
              <span aria-hidden className="rounded-full border-[1.5px] border-current" style={{ width: { s: 6, m: 10, l: 14 }[entry], height: { s: 6, m: 10, l: 14 }[entry] }} />
            </button>
          ))}
        </span>
      ) : null}
      <span aria-hidden className="mx-0.5 h-4 w-px bg-ash" />
      <IconToggle label={keys ? "Cofnij (⌘Z)" : "Cofnij"} disabled={!scratch.canUndo} onClick={undo} icon={Undo2} />
      <IconToggle label={keys ? "Ponów (⇧⌘Z)" : "Ponów"} disabled={!scratch.canRedo} onClick={redo} icon={Redo2} />
      {clear ? <IconToggle label="Wyczyść" disabled={!scratch.strokes.length} onClick={() => setConfirming(true)} icon={Trash2} /> : null}
      {onExpand ? (
        <>
          <span aria-hidden className="mx-0.5 h-4 w-px bg-ash" />
          <IconToggle label="Pełny ekran" onClick={onExpand} icon={Maximize2} />
        </>
      ) : null}
      {clear ? (
        <ConfirmDialog
          open={confirming}
          onClose={() => setConfirming(false)}
          onConfirm={() => {
            scratch.clear();
            setConfirming(false);
          }}
          title="Wyczyścić stronę?"
          description={keys ? "Zniknie wszystko na tej stronie. Możesz to cofnąć (⌘Z)." : "Zniknie wszystko na tej stronie. Możesz to cofnąć."}
          confirmLabel="Wyczyść"
          danger
        />
      ) : null}
    </>
  );
}

/**
 * The pen's colour: one button with a dot in the current colour, opening the dashboard's popover with the
 * four swatches in a row. ← → move between them, Enter or a click picks one and closes it; Esc and a click
 * outside close it.
 */
function PenColorPicker({ color, onColor }: { color: PenColor; onColor: (color: PenColor) => void }) {
  const [open, setOpen] = useState(false);
  const swatches = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => swatches.current[PEN_COLORS.indexOf(color)]?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, color]);
  const onKey = (event: React.KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    swatches.current[(index + step + PEN_COLORS.length) % PEN_COLORS.length]?.focus();
  };
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      label="Kolor pióra"
      className="p-1"
      trigger={(props) => (
        <button {...props} type="button" aria-label={`Kolor pióra: ${COLOR_LABEL[color]}`} title="Kolor pióra" className={cn("grid size-8 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", open ? "bg-paper-mist" : "hover:bg-paper-mist")}>
          <span aria-hidden className={cn("size-3 rounded-full", SWATCH[color])} />
        </button>
      )}
    >
      <div role="radiogroup" aria-label="Kolor pióra" className="flex items-center gap-0.5">
        {PEN_COLORS.map((entry, index) => (
          <button
            key={entry}
            ref={(node) => {
              swatches.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={color === entry}
            aria-label={COLOR_LABEL[entry]}
            title={COLOR_LABEL[entry]}
            tabIndex={color === entry ? 0 : -1}
            onKeyDown={(event) => onKey(event, index)}
            onClick={() => {
              onColor(entry);
              setOpen(false);
            }}
            className={cn("grid size-7 place-items-center rounded-md outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", color === entry ? "bg-soft-blue" : "hover:bg-paper-mist")}
          >
            <span aria-hidden className={cn("size-3 rounded-full", SWATCH[entry])} />
          </button>
        ))}
      </div>
    </Popover>
  );
}

/** The scale from stored units to px: x by the paper's width; y by the width too on a `fit` paper, else as px. */
type Scale = { sx: number; sy: number };

/** A stroke with points filled in along its long segments, so the eraser cuts it where it passes rather than where the pointer happened to sample. */
function densify(stroke: Point[], scale: Scale, step: number): Point[] {
  const out: Point[] = [stroke[0]];
  for (let index = 1; index < stroke.length; index++) {
    const [ax, ay] = stroke[index - 1];
    const [bx, by] = stroke[index];
    const span = Math.hypot((bx - ax) * scale.sx, (by - ay) * scale.sy);
    const parts = Math.max(1, Math.ceil(span / step));
    for (let part = 1; part <= parts; part++) {
      const t = part / parts;
      out.push(part === parts ? stroke[index] : [ax + (bx - ax) * t, ay + (by - ay) * t]);
    }
  }
  return out;
}

/** A stroke's line: thin for a mouse or finger, a touch heavier with a stylus pressed harder. */
function widthOf(points: Point[]) {
  const pressures = points.map((point) => point[2]).filter((value): value is number => typeof value === "number");
  if (!pressures.length) return 1.8;
  const mean = pressures.reduce((sum, value) => sum + value, 0) / pressures.length;
  return 1.4 + Math.min(1, Math.max(0, mean)) * 1.0;
}

/** Draws one line: a quadratic curve through each point towards the midpoint of the next, as ink flows rather than steps. */
function drawStroke(context: CanvasRenderingContext2D, stroke: Stroke, scale: Scale, dark: boolean, weight = 1) {
  const points = stroke.p;
  if (!points.length) return;
  const colour = INK[stroke.c ?? "ink"][dark ? 1 : 0];
  const line = widthOf(points) * weight;
  const x = (point: Point) => point[0] * scale.sx;
  const y = (point: Point) => point[1] * scale.sy;
  // A sitting's pen: its filled outline, as on the sheet.
  if (stroke.k) {
    context.fillStyle = colour;
    context.fill(new Path2D(inkPath(points.map((point) => [x(point), y(point), point[2]] as const), stroke.k, weight)));
    return;
  }
  context.strokeStyle = colour;
  context.fillStyle = colour;
  context.lineWidth = line;
  if (points.length === 1) {
    context.beginPath();
    context.arc(x(points[0]), y(points[0]), line / 2, 0, Math.PI * 2);
    context.fill();
    return;
  }
  context.beginPath();
  context.moveTo(x(points[0]), y(points[0]));
  for (let index = 1; index < points.length - 1; index++) {
    context.quadraticCurveTo(x(points[index]), y(points[index]), (x(points[index]) + x(points[index + 1])) / 2, (y(points[index]) + y(points[index + 1])) / 2);
  }
  const last = points[points.length - 1];
  context.lineTo(x(last), y(last));
  context.stroke();
}

/**
 * A finished line, tidied (`smart`): nearly straight — no point further from the chord than 4% of its length,
 * and longer than 40px — it becomes the chord; otherwise one Chaikin pass smooths it, its ends kept.
 */
function tidy(points: Point[], scale: Scale): Point[] {
  if (points.length < 3) return points;
  const px = points.map((point) => [point[0] * scale.sx, point[1] * scale.sy] as const);
  let length = 0;
  for (let index = 1; index < px.length; index++) length += Math.hypot(px[index][0] - px[index - 1][0], px[index][1] - px[index - 1][1]);
  const [ax, ay] = px[0];
  const [bx, by] = px[px.length - 1];
  const chord = Math.hypot(bx - ax, by - ay);
  if (length > 40 && chord > 0) {
    const deviation = Math.max(...px.map(([x, y]) => Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / chord));
    if (deviation < length * 0.04) return [points[0], points[points.length - 1]];
  }
  const out: Point[] = [points[0]];
  for (let index = 0; index < points.length - 1; index++) {
    const a = points[index];
    const b = points[index + 1];
    const mix = (t: number): Point => {
      const base: [number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      return a.length > 2 && b.length > 2 ? [...base, Math.round(((a[2] as number) + ((b[2] as number) - (a[2] as number)) * t) * 100) / 100] : base;
    };
    out.push(mix(0.25), mix(0.75));
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Sizes a canvas for the device's pixel ratio and clears it, ready to draw in CSS pixels. */
function prepare(canvas: HTMLCanvasElement | null, width: number, height: number) {
  const context = canvas?.getContext("2d");
  if (!canvas || !context) return null;
  const ratio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * ratio);
  const pixelHeight = Math.round(height * ratio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.lineCap = "round";
  context.lineJoin = "round";
  return context;
}

/** Whether the dashboard is in its dark theme, following the switch as it happens. */
export function useDarkTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.getAttribute("data-dashboard-theme") === "dark");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["data-dashboard-theme"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

/** A point as it is kept: four places (a share), or y to one place on a page's px. */
const rounded = (entry: Point, fit: boolean): Point => [Math.round(entry[0] * 10_000) / 10_000, fit ? Math.round(entry[1] * 10_000) / 10_000 : Math.round(entry[1] * 10) / 10, ...(entry.length > 2 ? [entry[2]] : [])] as Point;

/** A stylus's eraser end or barrel button. */
const penErasing = (event: { pointerType: string; button: number; buttons: number }) => event.pointerType === "pen" && (event.button === 5 || (event.buttons & 32) === 32);

/**
 * The squared paper (see the file's head for `layout`). `height` is the box
 * on the page and print papers; a `fit` paper takes its height from its width.
 */
export function Scratchpad({ strokes, write, tool, size = "m", color = "ink", height = 288, layout, print = false, smart = false, light = false, ink, label = "Brudnopis", phoneLabel = true, className }: { strokes: Stroke[]; write: (strokes: Stroke[], coalesce?: boolean) => void; tool: ScratchTool; size?: EraserSize; color?: PenColor; height?: number; layout?: ScratchLayout; /** Shorthand for `layout="print"`. */ print?: boolean; smart?: boolean; /** Ink as on white paper in either theme (a sheet of the arkusz). */ light?: boolean; /** A sitting's pen (black only): new lines are drawn with it. */ ink?: InkKind; /** The paper's name, in its corner and to a screen reader; empty for none in the corner. */ label?: string; /** Off where the page names the paper itself on a phone (the practice's tool row). */ phoneLabel?: boolean; className?: string }) {
  const kind: ScratchLayout = layout ?? (print ? "print" : "page");
  const fit = kind === "fit";
  const scroller = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const inkCanvas = useRef<HTMLCanvasElement>(null);
  const liveCanvas = useRef<HTMLCanvasElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const [box, setBox] = useState(0);
  const themeDark = useDarkTheme();
  const dark = kind !== "print" && !light && themeDark;
  const paperWidth = kind === "page" ? box * PAGE_WIDE : box;
  const paperHeight = kind === "print" ? height : fit ? Math.round(box * FIT_RATIO) : height * 3;
  const scale: Scale = { sx: paperWidth, sy: fit ? paperWidth : 1 };
  // A `fit` paper's ink and squares grow with it; the others keep their px.
  const weight = fit && box ? box / 600 : 1;
  const square = fit && box ? box / FIT_SQUARES : SQUARE;
  const radius = ERASER[size];

  // The gesture under way: the line being drawn, the page as the eraser leaves it, a two-finger (or finger after a stylus) scroll.
  const live = useRef<Stroke | null>(null);
  const erased = useRef<Stroke[] | null>(null);
  const lastErase = useRef<[number, number] | null>(null);
  const frame = useRef(0);
  const drawing = useRef(false);
  // The tool this gesture uses: the one in hand, or the eraser while a stylus's eraser is held.
  const gestureTool = useRef<ScratchTool>(tool);
  // A stylus on the paper now; and whether one has been seen at all (then a finger never draws).
  const stylus = useRef(false);
  const penSeen = useRef(false);
  const touches = useRef(new Map<number, [number, number]>());
  const pan = useRef<[number, number] | null>(null);

  useEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setBox(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const scaleKey = `${scale.sx}:${scale.sy}`;
  const paint = useCallback(
    (page: Stroke[]) => {
      const context = prepare(inkCanvas.current, paperWidth, paperHeight);
      const [sx, sy] = scaleKey.split(":").map(Number);
      if (context) for (const stroke of page) drawStroke(context, stroke, { sx, sy }, dark, weight);
    },
    [paperWidth, paperHeight, dark, scaleKey, weight],
  );

  // The saved page is drawn again only when it, the size or the theme changes — and the line just drawn leaves its own canvas in the same frame it lands on this one, so it never flickers.
  useLayoutEffect(() => {
    paint(strokes);
    if (!live.current) prepare(liveCanvas.current, paperWidth, paperHeight);
  }, [paint, strokes, paperWidth, paperHeight]);

  const drawLive = () => {
    frame.current = 0;
    const context = prepare(liveCanvas.current, paperWidth, paperHeight);
    if (context && live.current) drawStroke(context, live.current, scale, dark, weight);
  };
  const schedule = () => {
    if (!frame.current) frame.current = requestAnimationFrame(drawLive);
  };

  /** The point under a pointer event, in the paper's units. */
  const pointOn = (event: { clientX: number; clientY: number; pointerType: string; pressure: number }): Point => {
    const rect = surface.current!.getBoundingClientRect();
    const x = Math.min(rect.width, Math.max(0, event.clientX - rect.left));
    const y = Math.min(rect.height, Math.max(0, event.clientY - rect.top));
    const at: [number, number] = [rect.width ? x / rect.width : 0, fit ? (rect.width ? y / rect.width : 0) : y];
    return event.pointerType === "pen" ? [...at, Math.round(event.pressure * 100) / 100] : at;
  };

  // The eraser rubs out only the ink within its radius of the path the pointer took since the last sample, splitting lines where it passes.
  const erase = (at: Point, first: boolean) => {
    const page = erased.current ?? strokes;
    const [x, y] = at;
    const from = first || !lastErase.current ? ([x, y] as [number, number]) : lastErase.current;
    lastErase.current = [x, y];
    const span = Math.hypot((x - from[0]) * scale.sx, (y - from[1]) * scale.sy);
    const count = Math.max(1, Math.ceil(span / (radius / 2)));
    const stops = Array.from({ length: count + 1 }, (_, index) => [from[0] + ((x - from[0]) * index) / count, from[1] + ((y - from[1]) * index) / count] as const);
    const hit = ([px, py]: Point) => stops.some(([ex, ey]) => Math.hypot((px - ex) * scale.sx, (py - ey) * scale.sy) < radius);
    let changed = false;
    const next: Stroke[] = [];
    for (const stroke of page) {
      const dense = densify(stroke.p, scale, radius / 2);
      if (!stroke.p.some(hit) && !dense.some(hit)) {
        next.push(stroke);
        continue;
      }
      changed = true;
      let run: Point[] = [];
      for (const entry of dense) {
        if (hit(entry)) {
          if (run.length > 1) next.push({ ...stroke, p: run });
          run = [];
        } else run.push(entry);
      }
      if (run.length > 1) next.push({ ...stroke, p: run });
    }
    if (!changed) return;
    erased.current = next;
    paint(next);
  };

  /** Drops the gesture under way without keeping it (a second finger turned it into a scroll). */
  const abandon = () => {
    drawing.current = false;
    live.current = null;
    if (erased.current) paint(strokes);
    erased.current = null;
    prepare(liveCanvas.current, paperWidth, paperHeight);
  };

  const moveRing = (event: React.PointerEvent) => {
    const node = ring.current;
    if (!node || !surface.current) return;
    const rect = surface.current.getBoundingClientRect();
    node.style.transform = `translate(${event.clientX - rect.left - radius}px, ${event.clientY - rect.top - radius}px)`;
    node.style.opacity = "1";
  };

  const centre = () => {
    const all = [...touches.current.values()];
    return [all.reduce((sum, [x]) => sum + x, 0) / all.length, all.reduce((sum, [, y]) => sum + y, 0) / all.length] as [number, number];
  };

  const onDown = (event: React.PointerEvent) => {
    if (event.pointerType === "pen") {
      penSeen.current = true;
      stylus.current = true;
    }
    if (event.pointerType === "touch") {
      // A palm while the stylus writes: ignored.
      if (stylus.current) return;
      touches.current.set(event.pointerId, [event.clientX, event.clientY]);
      // Two fingers — or one, once a stylus has been seen — scroll the paper instead of drawing.
      if (touches.current.size >= 2 || penSeen.current) {
        abandon();
        pan.current = centre();
        return;
      }
    }
    const erasing = penErasing(event);
    if (event.button !== 0 && !erasing) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer tracks: the stroke still draws while it stays over the paper.
    }
    drawing.current = true;
    gestureTool.current = erasing ? "eraser" : tool;
    const at = pointOn(event);
    if (gestureTool.current === "eraser") {
      erased.current = null;
      erase(at, true);
    } else {
      live.current = ink ? { k: ink, p: [at] } : { ...(color === "ink" ? {} : { c: color }), p: [at] };
      schedule();
    }
  };
  const onMove = (event: React.PointerEvent) => {
    if (event.pointerType === "pen") penSeen.current = true;
    if (tool === "eraser" || (drawing.current && gestureTool.current === "eraser")) moveRing(event);
    if (event.pointerType === "touch" && pan.current && touches.current.has(event.pointerId)) {
      touches.current.set(event.pointerId, [event.clientX, event.clientY]);
      const [x, y] = centre();
      if (scroller.current) {
        scroller.current.scrollLeft -= x - pan.current[0];
        scroller.current.scrollTop -= y - pan.current[1];
      }
      pan.current = [x, y];
      return;
    }
    if (!drawing.current || (event.pointerType === "touch" && stylus.current)) return;
    // Every sample since the last event, not only the last one, so a fast stroke keeps its shape.
    const samples = event.nativeEvent.getCoalescedEvents?.() ?? [];
    const events = samples.length ? samples : [event.nativeEvent];
    if (gestureTool.current === "eraser") {
      for (const sample of events) erase(pointOn(sample), false);
      return;
    }
    const stroke = live.current;
    if (!stroke) return;
    for (const sample of events) {
      const next = pointOn(sample);
      const [lx, ly] = stroke.p[stroke.p.length - 1];
      if (Math.hypot((next[0] - lx) * scale.sx, (next[1] - ly) * scale.sy) >= 1.5) stroke.p.push(next);
    }
    schedule();
  };
  const onUp = (event: React.PointerEvent) => {
    if (event.pointerType === "touch") {
      touches.current.delete(event.pointerId);
      if (pan.current) {
        if (!touches.current.size) pan.current = null;
        else pan.current = centre();
        return;
      }
    }
    if (event.pointerType === "pen") stylus.current = false;
    if (!drawing.current || (event.pointerType === "touch" && stylus.current)) return;
    drawing.current = false;
    lastErase.current = null;
    if (gestureTool.current === "eraser") {
      gestureTool.current = tool;
      if (ring.current && tool !== "eraser") ring.current.style.opacity = "0";
      if (erased.current) write(erased.current);
      erased.current = null;
      return;
    }
    const stroke = live.current;
    live.current = null;
    if (stroke?.p.length) write([...strokes, { ...stroke, p: (smart ? tidy(stroke.p, scale) : stroke.p).map((point) => rounded(point, fit)) }]);
    // The saved page repaints before the next frame (a pointer-up commits at once); the line in progress goes then. A read-only page keeps nothing.
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      if (!live.current) prepare(liveCanvas.current, paperWidth, paperHeight);
    });
  };

  // The arkusz prints its squares in a faint grey; the app's own papers take a breath of blue.
  const grid = light ? "#e0e0e0" : dark ? "rgb(96 165 250 / 0.09)" : "rgb(37 99 235 / 0.07)";
  return (
    <div
      ref={scroller}
      tabIndex={kind === "print" ? undefined : 0}
      className={cn(
        // The question card's own edges — its 16px radius and hairline — so paper and question read as one sheet.
        "relative overscroll-contain rounded-2xl border border-ash bg-white outline-none focus-visible:ring-2 focus-visible:ring-black/50 [html[data-dashboard-theme=dark]_&]:bg-transparent",
        kind === "page" ? "overflow-auto" : "overflow-hidden",
        className,
      )}
      style={{ height: fit ? (box ? paperHeight + 2 : undefined) : height, aspectRatio: fit && !box ? `${1 / FIT_RATIO}` : undefined }}
    >
      <div
        ref={surface}
        role="img"
        aria-label={`${label || "Brudnopis"}${strokes.length ? `, ${strokes.length} ${strokes.length === 1 ? "kreska" : "kresek"}` : ", pusty"}`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onPointerLeave={() => {
          if (ring.current && !drawing.current) ring.current.style.opacity = "0";
        }}
        onContextMenu={(event) => {
          // A stylus's barrel button opens no menu over the paper.
          if (stylus.current) event.preventDefault();
        }}
        className={cn("relative touch-none select-none", tool === "eraser" && "cursor-none")}
        style={{
          width: kind === "page" && box ? paperWidth : undefined,
          height: paperHeight,
          cursor: tool === "pen" ? PEN_CURSOR : undefined,
          backgroundSize: `${square}px ${square}px`,
          backgroundImage: `linear-gradient(to right, ${grid} 1px, transparent 1px), linear-gradient(to bottom, ${grid} 1px, transparent 1px)`,
        }}
      >
        {label ? (
          <span aria-hidden className={cn("pointer-events-none absolute left-3 top-2.5 text-[11px] text-steel", !phoneLabel && "max-sm:hidden")}>
            {label}
          </span>
        ) : null}
        <canvas ref={inkCanvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
        <canvas ref={liveCanvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
        <span ref={ring} aria-hidden className="pointer-events-none absolute left-0 top-0 rounded-full border border-steel/70 bg-white/40 opacity-0 [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.08)]" style={{ width: radius * 2, height: radius * 2 }} />
      </div>
    </div>
  );
}
