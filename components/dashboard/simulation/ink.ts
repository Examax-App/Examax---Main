/*
 * The sitting's two black inks, as filled outlines (an SVG path's `d`, drawn
 * as it is on the sheet's SVG layer and through Path2D on a canvas):
 *
 *   pen   Długopis — a fine ballpoint, 1.6px, a stylus's pressure thickening
 *         it a little.
 *   nib   Pióro — a fountain pen: an italic nib held at 40°, so the line is
 *         broad across that angle and fine along it, thinner when moved fast,
 *         tapered where it starts and ends.
 *
 * Points are in px, with an optional pressure (0–1). One Chaikin pass
 * smooths the outline's spine first, so the edges don't show the sampling.
 */

export type InkKind = "pen" | "nib";
export type InkPoint = readonly [number, number, number?];

const NIB_ANGLE = (40 * Math.PI) / 180;

function smooth(points: readonly InkPoint[]): InkPoint[] {
  if (points.length < 3) return [...points];
  const out: InkPoint[] = [points[0]];
  for (let index = 0; index < points.length - 1; index++) {
    const [ax, ay, ap] = points[index];
    const [bx, by, bp] = points[index + 1];
    const pressure = (t: number) => (ap === undefined || bp === undefined ? undefined : ap + (bp - ap) * t);
    out.push([ax + (bx - ax) * 0.25, ay + (by - ay) * 0.25, pressure(0.25)], [ax + (bx - ax) * 0.75, ay + (by - ay) * 0.75, pressure(0.75)]);
  }
  out.push(points[points.length - 1]);
  return out;
}

/** The line's width at one point: the ink's own rule, scaled by `scale` (a paper drawn larger). */
function widthAt(kind: InkKind, points: readonly InkPoint[], index: number, scale: number) {
  const pressure = points[index][2] ?? 0.5;
  if (kind === "pen") return 1.6 * (0.75 + 0.5 * pressure) * scale;
  const before = points[Math.max(0, index - 1)];
  const after = points[Math.min(points.length - 1, index + 1)];
  const dx = after[0] - before[0];
  const dy = after[1] - before[1];
  const direction = Math.atan2(dy, dx);
  const speed = Math.hypot(dx, dy) / Math.max(1, Math.min(index, 1) + Math.min(points.length - 1 - index, 1));
  const across = Math.abs(Math.sin(direction - NIB_ANGLE));
  const fast = Math.min(1.1, Math.max(0.6, 1.15 - speed / 40));
  const ends = Math.min(1, 0.3 + Math.min(index, points.length - 1 - index) * 0.18);
  return (0.7 + 2.8 * across) * (0.75 + 0.5 * pressure) * fast * ends * scale;
}

const f = (value: number) => Math.round(value * 10) / 10;

/** The ink's outline as an SVG path. A dot for a single point. */
export function inkPath(raw: readonly InkPoint[], kind: InkKind, scale = 1): string {
  if (!raw.length) return "";
  if (raw.length === 1) {
    const [x, y] = raw[0];
    const r = widthAt(kind, raw, 0, scale) / 2 + 0.3;
    return `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0Z`;
  }
  const points = smooth(raw);
  const left: string[] = [];
  const right: string[] = [];
  for (let index = 0; index < points.length; index++) {
    const before = points[Math.max(0, index - 1)];
    const after = points[Math.min(points.length - 1, index + 1)];
    const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    const nx = -(after[1] - before[1]) / length;
    const ny = (after[0] - before[0]) / length;
    const half = widthAt(kind, points, index, scale) / 2;
    const [x, y] = points[index];
    left.push(`${f(x + nx * half)} ${f(y + ny * half)}`);
    right.push(`${f(x - nx * half)} ${f(y - ny * half)}`);
  }
  return `M${left.join("L")}L${right.reverse().join("L")}Z`;
}

/** Whether a polyline (x, y pairs) passes within `radius` of the segment a→b. */
export function touches(points: readonly number[], a: readonly [number, number], b: readonly [number, number], radius: number) {
  const near = (px: number, py: number, qx: number, qy: number, x: number, y: number) => {
    const dx = qx - px;
    const dy = qy - py;
    const span = dx * dx + dy * dy;
    const t = span ? Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / span)) : 0;
    return Math.hypot(px + dx * t - x, py + dy * t - y);
  };
  // Distance between two segments, sampled along the eraser's: enough at a few px a step.
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (radius / 2)));
  for (let step = 0; step <= steps; step++) {
    const x = a[0] + ((b[0] - a[0]) * step) / steps;
    const y = a[1] + ((b[1] - a[1]) * step) / steps;
    if (points.length === 2 && Math.hypot(points[0] - x, points[1] - y) < radius) return true;
    for (let index = 2; index < points.length; index += 2) if (near(points[index - 2], points[index - 1], points[index], points[index + 1], x, y) < radius) return true;
  }
  return false;
}
