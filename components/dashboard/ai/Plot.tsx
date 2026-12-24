import { useId } from "react";
import { FIGURE_THEME, STILL_FIGURE, stopDrag } from "@/lib/cke/InlineFigure";
import { readableReply } from "@/lib/ai/replyMarkdown";
import { ticks, type LinePlot, type PlanePlot, type Plot as PlotSpec } from "@/lib/ai/plot";
import { cn } from "@/lib/cn";

/*
 * A drawing in a tutor's reply (AI-core item 7), in the style CKE's figures have here: thin grey axes, one blue line,
 * the page's own text face, on the same framed paper in both themes. The block is read by lib/ai/plot.ts.
 */

const WIDTH = 440;
const polish = (value: number) => String(value).replace(".", ",").replace("-", "−");
const words = (label: string) => readableReply(/[\\^_]/.test(label) && !label.includes("$") ? `$${label}$` : label).trim();
const TEXT = "fill-charcoal font-sans text-[13px]";
const TICK = "fill-[var(--fig-muted)] font-sans text-[11px] tabular-nums";

/** The labels from left to right; one that would run into the one before goes a line higher. */
function placed(plot: LinePlot, at: (x: number) => number) {
  let last = -Infinity;
  let high = false;
  const points = [];
  for (const point of [...plot.points].sort((a, b) => a.x - b.x)) {
    const label = words(point.label);
    const half = label.length * 4;
    high = at(point.x) - half < last + 4 && !high;
    last = at(point.x) + half;
    points.push({ ...point, label, high });
  }
  return points;
}

function NumberLine({ plot }: { plot: LinePlot }) {
  const pad = 24;
  const y = 44;
  const at = (x: number) => pad + ((x - plot.range[0]) / (plot.range[1] - plot.range[0])) * (WIDTH - 2 * pad);
  const points = placed(plot, at);
  return (
    <svg viewBox={`0 0 ${WIDTH} 76`} role="img" aria-label={`Oś liczbowa: ${points.map((point) => point.label || polish(point.x)).join(", ")}`} className="block h-auto w-full">
      <path d={`M 6 ${y} H ${WIDTH - 6} m -7 -4 l 7 4 l -7 4`} fill="none" stroke="var(--fig-muted)" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round" />
      {ticks(plot.range, 8).map((tick) => (
        <g key={tick}>
          <path d={`M ${at(tick)} ${y - 4} v 8`} stroke="var(--fig-muted)" strokeWidth={1.25} />
          <text x={at(tick)} y={y + 20} textAnchor="middle" className={TICK}>
            {polish(tick)}
          </text>
        </g>
      ))}
      {points.map((point, index) => (
        <g key={index}>
          <circle cx={at(point.x)} cy={y} r={4} fill="var(--fig-accent)" />
          <text x={at(point.x)} y={point.high ? y - 26 : y - 11} textAnchor="middle" className={TEXT}>
            {point.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

/** A curve as paths: broken where it leaves the numbers or jumps across the window (1/x, tg x). */
function trace(plot: PlanePlot, at: (x: number) => number, px: (x: number) => number, py: (y: number) => number) {
  const [low, high] = plot.y;
  const tall = high - low;
  const steps = 400;
  let path = "";
  let before: number | null = null;
  for (let step = 0; step <= steps; step++) {
    const x = plot.x[0] + ((plot.x[1] - plot.x[0]) * step) / steps;
    const y = at(x);
    if (!Number.isFinite(y)) {
      before = null;
      continue;
    }
    const jump = before !== null && ((before > high && y < low) || (before < low && y > high) || Math.abs(y - before) > tall * 4);
    // Far outside the window the exact height doesn't show, and huge numbers draw badly.
    path += `${before === null || jump ? "M" : "L"}${px(x).toFixed(1)} ${py(Math.max(low - tall, Math.min(high + tall, y))).toFixed(1)}`;
    before = y;
  }
  return path;
}

function Plane({ plot }: { plot: PlanePlot }) {
  const clip = useId();
  const pad = 18;
  const wide = plot.x[1] - plot.x[0];
  const tall = plot.y[1] - plot.y[0];
  // Shapes keep their proportions; a curve alone fills the frame.
  const shapes = plot.circles.length + plot.polygons.length > 0;
  let unitX = (WIDTH - 2 * pad) / wide;
  const height = shapes ? Math.min(360, Math.max(160, unitX * tall + 2 * pad)) : 280;
  let unitY = (height - 2 * pad) / tall;
  if (shapes) unitX = unitY = Math.min(unitX, unitY);
  const left = (WIDTH - unitX * wide) / 2;
  const top = (height - unitY * tall) / 2;
  const px = (x: number) => left + (x - plot.x[0]) * unitX;
  const py = (y: number) => top + (plot.y[1] - y) * unitY;
  const right = px(plot.x[1]);
  const bottom = py(plot.y[0]);
  // The axes stay in sight at the frame's edge when zero is outside the window.
  const axisX = Math.max(left, Math.min(right, px(0)));
  const axisY = Math.max(top, Math.min(bottom, py(0)));
  const across = ticks(plot.x, shapes ? 8 : 10);
  const up = ticks(plot.y, shapes ? 6 : 7);
  const name = [...plot.curves.map((curve) => `y = ${curve.text.replace(/^\s*(y|f\(x\))\s*=\s*/i, "")}`), ...plot.points.filter((point) => point.label).map((point) => `${words(point.label)} (${polish(point.x)}; ${polish(point.y)})`)].join(", ");
  return (
    <svg viewBox={`0 0 ${WIDTH} ${height}`} role="img" aria-label={name ? `Wykres: ${name}` : "Rysunek"} className="block h-auto w-full">
      <clipPath id={clip}>
        <rect x={left} y={top} width={right - left} height={bottom - top} />
      </clipPath>
      <g stroke="var(--fig-grid)" strokeWidth={0.75} opacity={0.6}>
        {across.map((tick) => (
          <path key={tick} d={`M ${px(tick)} ${top} V ${bottom}`} />
        ))}
        {up.map((tick) => (
          <path key={tick} d={`M ${left} ${py(tick)} H ${right}`} />
        ))}
      </g>
      <g fill="none" stroke="var(--fig-muted)" strokeWidth={1.25} strokeLinecap="round" strokeLinejoin="round">
        <path d={`M ${left} ${axisY} H ${right + 8} m -6 -4 l 6 4 l -6 4`} />
        <path d={`M ${axisX} ${bottom} V ${top - 8} m -4 6 l 4 -6 l 4 6`} />
      </g>
      {across.map((tick) =>
        tick === 0 ? null : (
          <text key={tick} x={px(tick)} y={Math.min(axisY + 14, height - 3)} textAnchor="middle" className={TICK}>
            {polish(tick)}
          </text>
        ),
      )}
      {up.map((tick) =>
        tick === 0 ? null : (
          <text key={tick} x={axisX - 5 < 14 ? axisX + 5 : axisX - 5} y={py(tick) + 4} textAnchor={axisX - 5 < 14 ? "start" : "end"} className={TICK}>
            {polish(tick)}
          </text>
        ),
      )}
      <g clipPath={`url(#${clip})`} fill="none" stroke="var(--fig-accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round">
        {plot.polygons.map((corners, index) => (
          <path key={index} d={`M ${corners.map(([x, y]) => `${px(x)} ${py(y)}`).join(" L ")} Z`} fill="var(--fig-tint-soft)" />
        ))}
        {plot.circles.map(([x, y, r], index) => (
          <circle key={index} cx={px(x)} cy={py(y)} r={r * unitX} fill="var(--fig-tint-soft)" />
        ))}
        {plot.curves.map((curve, index) => (
          <path key={index} d={trace(plot, curve.at, px, py)} strokeDasharray={[undefined, "7 5", "2 5"][index]} />
        ))}
        {plot.segments.map(([x1, y1, x2, y2], index) => (
          <path key={index} d={`M ${px(x1)} ${py(y1)} L ${px(x2)} ${py(y2)}`} />
        ))}
      </g>
      {plot.points.map((point, index) => {
        if (point.x < plot.x[0] || point.x > plot.x[1] || point.y < plot.y[0] || point.y > plot.y[1]) return null;
        const flip = px(point.x) > WIDTH - 70;
        return (
          <g key={index}>
            <circle cx={px(point.x)} cy={py(point.y)} r={3.5} fill="var(--fig-accent)" />
            <text x={px(point.x) + (flip ? -8 : 8)} y={py(point.y) < 24 ? py(point.y) + 16 : py(point.y) - 7} textAnchor={flip ? "end" : "start"} className={TEXT}>
              {words(point.label)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function Plot({ plot }: { plot: PlotSpec }) {
  return (
    <figure className={cn("my-3 w-full max-w-[460px] rounded-lg border border-ash bg-[var(--fig-paper)] p-2", FIGURE_THEME, STILL_FIGURE)} onDragStart={stopDrag}>
      {plot.kind === "line" ? <NumberLine plot={plot} /> : <Plane plot={plot} />}
    </figure>
  );
}
