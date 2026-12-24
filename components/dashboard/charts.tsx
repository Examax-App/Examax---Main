"use client";

import { useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { tasks } from "@/lib/dashboard/content";
import { cn } from "@/lib/cn";

/*
 * The dashboard's time chart, after dub's analytics chart (screenshots 02,
 * 07, 08): straight segments over a fill that fades to nothing, dashed
 * gridlines, the y-axis on the left, the first and last dates under it, and
 * a dot on the newest point. Hovering scrubs it: an ink line drops at the
 * nearest day and dub's white card names the day and the value. `smooth`
 * swaps the segments for a monotone curve (dub's earnings chart on its
 * partner overview), which passes through every day without overshooting.
 *
 * Its days are the visitor's last `days` days, so they come from the
 * browser's clock: the server renders the frame and the axis, and the dates
 * arrive with hydration (as ExamCountdown does) — never a mismatch.
 */

function subscribeToNothing() {
  return () => {};
}

/** The last `days` days, oldest first, or null on the server. */
function useRecentDays(days: number) {
  const today = useSyncExternalStore(
    subscribeToNothing,
    () => new Date().toDateString(),
    () => null,
  );
  return useMemo(() => {
    if (!today) return null;
    const end = new Date(today);
    return Array.from({ length: days }, (_, index) => new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1 - index)));
  }, [today, days]);
}

const DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short" });
const WEEKDAY = new Intl.DateTimeFormat("pl-PL", { weekday: "short", day: "numeric", month: "short" });

const W = 1000;
const H = 220;

type Point = { x: number; y: number };

/** A monotone cubic through the points (d3's curveMonotoneX): no bumps above a peak or below zero. */
function monotonePath(points: Point[]) {
  const n = points.length;
  if (n < 3) return points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const dx = points.slice(1).map((point, index) => point.x - points[index].x);
  const slope = points.slice(1).map((point, index) => (point.y - points[index].y) / dx[index]);
  const tangent = points.map((_, index) => {
    if (index === 0) return slope[0];
    if (index === n - 1) return slope[n - 2];
    const [before, after] = [slope[index - 1], slope[index]];
    if (before * after <= 0) return 0;
    return (3 * (dx[index - 1] + dx[index])) / ((2 * dx[index] + dx[index - 1]) / before + (dx[index] + 2 * dx[index - 1]) / after);
  });
  let path = `M${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let index = 0; index < n - 1; index++) {
    const [from, to, third] = [points[index], points[index + 1], dx[index] / 3];
    path += ` C${(from.x + third).toFixed(1)} ${(from.y + tangent[index] * third).toFixed(1)} ${(to.x - third).toFixed(1)} ${(to.y - tangent[index + 1] * third).toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  }
  return path;
}

export function TimeChart({
  values,
  max,
  ticks,
  label,
  color = "#2563eb",
  format = (value: number) => String(value),
  smooth = false,
  step = 1,
  className,
}: {
  /** One value per day (or per `step` days), oldest first. */
  values: number[];
  /** The top of the y-axis. */
  max: number;
  /** y-axis labels, top to bottom. */
  ticks: string[];
  /** What the values count, for the hover card and screen readers. */
  label: string;
  color?: string;
  format?: (value: number) => string;
  /** A monotone curve instead of straight segments. */
  smooth?: boolean;
  /** How many days one value sums: 3 draws thirty days as ten points. */
  step?: number;
  className?: string;
}) {
  const id = useId();
  const days = useRecentDays(values.length * step);
  // A point's days: the one day, or the first and last of its bucket.
  const span = (index: number) => (days ? ([days[index * step], days[index * step + step - 1]] as const) : null);
  const plotRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const points = values.map((value, index) => ({ x: (index / (values.length - 1)) * W, y: H - (Math.min(value, max) / max) * H }));
  const line = smooth ? monotonePath(points) : points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const last = points[points.length - 1];

  const onMove = (event: React.PointerEvent) => {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setHover(Math.round(ratio * (values.length - 1)));
  };

  const hovered = hover === null ? null : { ...points[hover], value: values[hover], span: span(hover) };

  return (
    <figure className={cn("flex gap-3", className)}>
      <figcaption className="sr-only">
        {label}: {values.reduce((sum, value) => sum + value, 0)} w ostatnich {values.length * step} dniach.
      </figcaption>
      <div aria-hidden className="flex flex-col justify-between pb-6 text-right text-xs tabular-nums text-fog">
        {ticks.map((tick) => (
          <span key={tick} className="-translate-y-1/2 leading-none first:translate-y-0 last:translate-y-0">
            {tick}
          </span>
        ))}
      </div>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div ref={plotRef} className="relative min-h-56 flex-1 touch-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
            <defs>
              <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity="0.16" />
                <stop offset="1" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {ticks.map((tick, index) => (
              <line key={tick} x1="0" x2={W} y1={(index / (ticks.length - 1)) * H} y2={(index / (ticks.length - 1)) * H} stroke="var(--color-ash)" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
            ))}
            <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#${id}-fill)`} />
            <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {hovered ? <line x1={hovered.x} x2={hovered.x} y1="0" y2={H} stroke="#0a0a0a" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
          </svg>
          {/* Dots are HTML so they stay round on a stretched plot */}
          <span aria-hidden className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: "100%", top: `${(last.y / H) * 100}%`, backgroundColor: color }} />
          {hovered ? (
            <>
              <span aria-hidden className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white" style={{ left: `${(hovered.x / W) * 100}%`, top: `${(hovered.y / H) * 100}%`, backgroundColor: color }} />
              <div
                aria-hidden
                className="pointer-events-none absolute top-6 z-10 w-40 rounded-lg border border-ash bg-white text-sm shadow-[0_8px_24px_-6px_rgba(0,0,0,0.14)]"
                style={hovered.x / W > 0.7 ? { right: `calc(${100 - (hovered.x / W) * 100}% + 12px)` } : { left: `calc(${(hovered.x / W) * 100}% + 12px)` }}
              >
                <p className="border-b border-ash px-3 py-2 font-medium text-charcoal">{hovered.span ? (step > 1 ? `${DAY.format(hovered.span[0])} – ${DAY.format(hovered.span[1])}` : WEEKDAY.format(hovered.span[1])) : "—"}</p>
                <p className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="flex items-center gap-2 text-steel">
                    <span className="size-2 rounded-[3px]" style={{ backgroundColor: color }} />
                    {label}
                  </span>
                  <span className="font-medium tabular-nums text-charcoal">{format(hovered.value)}</span>
                </p>
              </div>
            </>
          ) : null}
        </div>
        <div aria-hidden className="mt-2 flex h-4 justify-between text-xs text-fog">
          <span>{days ? DAY.format(days[0]) : ""}</span>
          <span className="font-medium text-charcoal">{days ? DAY.format(days[days.length - 1]) : ""}</span>
        </div>
      </div>
    </figure>
  );
}

/**
 * A small trend line for a stat card (dub's events cards): violet into pink,
 * flat when there is nothing yet. Given `color`, it is TimeChart in small —
 * straight segments in one hue over the same fading fill, with the dot on
 * the newest day — for a card that belongs to an area or a subject.
 */
export function MiniTrend({ values, smooth = false, tall = false, fill = false, color, className }: { values: number[]; smooth?: boolean; /** 96px instead of 32, for a card whose body is the trend. */ tall?: boolean; /** At least 96px, growing to the foot of a card that a taller neighbour stretches. */ fill?: boolean; color?: string; className?: string }) {
  const id = useId();
  const top = Math.max(1, ...values);
  const points = values.map((value, index) => ({ x: (index / (values.length - 1)) * 100, y: 30 - (value / top) * 26 }));
  const line = smooth && !color ? monotonePath(points) : points.map((point, index) => `${index ? "L" : "M"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <span aria-hidden className={cn("relative block w-full", fill ? "min-h-24 flex-1" : tall ? "h-24" : "h-8", className)}>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <defs>
          <linearGradient id={`${id}-stroke`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor={color ?? "#7c3aed"} />
            <stop offset="1" stopColor={color ?? "#db2777"} />
          </linearGradient>
          <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color ?? "#c084fc"} stopOpacity={color ? 0.16 : 0.28} />
            <stop offset="1" stopColor={color ?? "#f472b6"} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L100 32 L0 32 Z`} fill={`url(#${id}-fill)`} />
        <path d={line} fill="none" stroke={`url(#${id}-stroke)`} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* TimeChart's dot on the newest day, in HTML so it stays round on the stretched plot. */}
      {color && last ? <span className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white [html[data-dashboard-theme=dark]_&]:ring-[#111111]" style={{ left: "100%", top: `${(last.y / 32) * 100}%`, backgroundColor: color }} /> : null}
    </span>
  );
}

/* ── Activity graph ──────────────────────────────────────────────────────── */

const WEEKDAYS = ["pon", "", "śr", "", "pt", "", ""];
const MONTH = new Intl.DateTimeFormat("pl-PL", { month: "short" });
const DAY_LONG = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long" });

export type HeatCell = { day: string; date: Date; future: boolean; answered: number; practices: number; simulations: number };

const LEVEL_CLASS = ["bg-paper-mist", "bg-[#16a34a]/25", "bg-[#16a34a]/45", "bg-[#16a34a]/70", "bg-[#16a34a]"];

/**
 * The activity graph (fullPlatform.md §10, §44), after GitHub's: one square
 * per day, a column per week starting on Monday, darker for more work. It
 * shows consistency without a streak counter (§86: no pressure mechanics).
 * Hovering a day names it and what was done.
 */
const PHONE_WEEKS = 20;

export function ActivityHeatmap({ cells, level, className }: { cells: HeatCell[]; level: (answered: number) => number; className?: string }) {
  const [hover, setHover] = useState<HeatCell | null>(null);
  const weeks: HeatCell[][] = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  const total = cells.reduce((sum, cell) => sum + cell.answered, 0);
  const days = cells.filter((cell) => cell.answered > 0).length;

  return (
    <figure className={cn("min-w-0", className)}>
      <figcaption className="sr-only">
        Aktywność: {total} zadań w {days} dniach.
      </figcaption>
      {/* One grid, so the cells share the card's width and stay square; a phone shows the recent weeks at a readable size. */}
      <div
        aria-hidden
        onPointerLeave={() => setHover(null)}
        style={{ "--weeks": weeks.length, "--weeks-phone": Math.min(weeks.length, PHONE_WEEKS) } as React.CSSProperties}
        className="grid grid-flow-col grid-rows-[12px_repeat(7,auto)] gap-[3px] [grid-template-columns:auto_repeat(var(--weeks),minmax(0,1fr))] max-sm:[grid-template-columns:auto_repeat(var(--weeks-phone),minmax(0,1fr))]"
      >
        <span />
        {WEEKDAYS.map((label, index) => (
          <span key={index} className="flex items-center pr-1.5 text-[10px] leading-none text-fog">
            {label}
          </span>
        ))}
        {weeks.map((week, index) => {
          const first = week[0];
          // A month is named on the week it starts in.
          const showMonth = index > 0 && first.date.getDate() <= 7;
          return (
            <div key={first.day} className={cn("contents", index < weeks.length - PHONE_WEEKS && "max-sm:hidden")}>
              <span className="w-0 whitespace-nowrap text-[10px] leading-[12px] text-fog">{showMonth ? MONTH.format(first.date) : ""}</span>
              {week.map((cell) => (
                <span
                  key={cell.day}
                  onPointerEnter={() => setHover(cell)}
                  className={cn("aspect-square w-full rounded-[3px] transition-[outline] duration-75", cell.future ? "bg-transparent" : LEVEL_CLASS[level(cell.answered)], hover?.day === cell.day && !cell.future ? "outline outline-1 outline-charcoal/40" : null)}
                />
              ))}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex min-h-5 flex-wrap items-center justify-between gap-2 text-xs text-fog">
        <span aria-live="polite" className="truncate">
          {hover && !hover.future ? (
            <>
              <span className="font-medium text-charcoal">{DAY_LONG.format(hover.date)}</span>
              {" · "}
              {hover.answered ? tasks(hover.answered) : "bez nauki"}
              {hover.practices ? ` · ${hover.practices} tren.` : ""}
              {hover.simulations ? ` · symulacja` : ""}
            </>
          ) : (
            `${days} ${days === 1 ? "dzień" : "dni"} nauki · ${tasks(total)}`
          )}
        </span>
        <span aria-hidden className="flex items-center gap-1">
          Mniej
          {LEVEL_CLASS.map((shade) => (
            <span key={shade} className={cn("size-[10px] rounded-[3px]", shade)} />
          ))}
          Więcej
        </span>
      </div>
    </figure>
  );
}

/* ── Bars ────────────────────────────────────────────────────────────────── */

/**
 * Vertical bars over dashed gridlines (dub's Logs chart, screenshot "image
 * copy 14") — the simulation's time per question, a day's answers.
 */
export function BarChart({
  bars,
  max,
  label,
  format = (value: number) => String(value),
  className,
  height = 160,
}: {
  bars: Array<{ key: string; label: string; value: number; tone?: "neutral" | "slow" | "fast" | "accent" }>;
  max?: number;
  label: string;
  format?: (value: number) => string;
  className?: string;
  height?: number;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const top = Math.max(1, max ?? Math.max(...bars.map((bar) => bar.value)));
  const tone = { neutral: "bg-smoke", slow: "bg-[#f59e0b]", fast: "bg-vivid-green", accent: "bg-electric-blue" };
  const hovered = bars.find((bar) => bar.key === hover);
  return (
    <figure className={cn("relative", className)}>
      <figcaption className="sr-only">{label}</figcaption>
      <div className="relative flex items-end gap-1" style={{ height }} onPointerLeave={() => setHover(null)}>
        {[0, 0.5, 1].map((line) => (
          <span key={line} aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-ash" style={{ bottom: `${line * 100}%` }} />
        ))}
        {bars.map((bar) => (
          <span key={bar.key} className="relative flex h-full min-w-0 flex-1 items-end" onPointerEnter={() => setHover(bar.key)}>
            <span className={cn("w-full rounded-t-[3px] transition-[height,opacity] duration-500 ease-out", tone[bar.tone ?? "neutral"], hover && hover !== bar.key && "opacity-50")} style={{ height: `${Math.max(2, (bar.value / top) * 100)}%` }} />
          </span>
        ))}
      </div>
      <div aria-hidden className="mt-2 flex gap-1 text-[10px] tabular-nums text-fog">
        {bars.map((bar) => (
          <span key={bar.key} className="min-w-0 flex-1 truncate text-center">
            {bar.label}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="mt-2 h-4 text-xs text-steel">
        {hovered ? (
          <>
            <span className="font-medium text-charcoal">{hovered.label}</span> · {format(hovered.value)}
          </>
        ) : null}
      </p>
    </figure>
  );
}

/* ── Funnel ──────────────────────────────────────────────────────────────── */

/**
 * dub's analytics funnel (screenshot 03): each stage a band whose height is
 * its share of the first, flowing into the next with an S-curve, a softer
 * halo around it, and the share in a white pill at its middle.
 */
export function Funnel({ stages, className }: { stages: Array<{ label: string; value: number; color: string }>; className?: string }) {
  const W = 900;
  const H = 260;
  const mid = H / 2;
  const top = Math.max(1, stages[0]?.value ?? 1);
  const width = W / stages.length;
  const half = (value: number) => Math.max(2, (value / top) * (H * 0.42));

  const band = (index: number, grow: number) => {
    const from = half(stages[index].value) + grow;
    const to = half(stages[index + 1]?.value ?? stages[index].value) + grow;
    const x0 = index * width;
    const x1 = x0 + width;
    const bend = x0 + width * 0.55;
    const ease = x0 + width * 0.85;
    return `M${x0} ${mid - from} L${bend} ${mid - from} C${ease} ${mid - from} ${ease} ${mid - to} ${x1} ${mid - to} L${x1} ${mid + to} C${ease} ${mid + to} ${ease} ${mid + from} ${bend} ${mid + from} L${x0} ${mid + from} Z`;
  };

  return (
    <figure className={cn("relative", className)}>
      <figcaption className="sr-only">{stages.map((stage) => `${stage.label}: ${stage.value}`).join(", ")}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="block h-64 w-full">
        {stages.map((stage, index) => (
          <g key={stage.label}>
            <path d={band(index, 14)} fill={stage.color} fillOpacity="0.12" />
            <path d={band(index, 0)} fill={stage.color} className="animate-band-grow origin-center" style={{ transformBox: "fill-box" }} />
            {index > 0 ? <line x1={index * width} x2={index * width} y1="0" y2={H} stroke="var(--color-ash)" /> : null}
          </g>
        ))}
      </svg>
      <div aria-hidden className="pointer-events-none absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${stages.length}, minmax(0, 1fr))` }}>
        {stages.map((stage) => (
          <span key={stage.label} className="grid place-items-center">
            <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium tabular-nums text-charcoal shadow-subtle ring-1 ring-black/5">{Math.round((stage.value / top) * 1000) / 10}%</span>
          </span>
        ))}
      </div>
    </figure>
  );
}
