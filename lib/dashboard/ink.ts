import type { PaperMark } from "@/lib/dashboard/types";

/*
 * The pen's strokes on a sheet as the server keeps them (session_tasks.marks): thinned, in half pixels, each stroke one
 * string. As numbers the points would pass the row's 64 KB on an ordinary page (measured 23 Dec 2026: 167 KB).
 *
 *   t  the tool: p(en), n(ib) or h(ighlight, sheets marked before 18 Nov)
 *   d  "x,y,spacing;" and then two characters a step: how far the next point lies from the last, −44…44 half pixels
 *   p  a stylus's pressure per point, one digit 0–9
 *
 * The nib's width follows the distance between points (components/dashboard/simulation/ink.ts), so a thinned stroke is
 * laid out again at the spacing it was drawn with.
 */

export type PackedMark = { t: "p" | "n" | "h"; d: string; p?: string };

const TOOLS = { p: "pen", n: "nib", h: "highlight" } as const;
const LETTER = { pen: "p", nib: "n", highlight: "h" } as const;

/** How far a dropped point may lie from the line that replaces it, in the sheet's px. */
const TOLERANCE = 0.25;
/** 89 printable characters that JSON leaves as they are (no quote, no backslash), and what one of them reaches. */
const CHARS = Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)).filter((char) => !'"\\<>&;'.includes(char)).join("");
const REACH = (CHARS.length - 1) / 2;
const SHAPE = /^\d{1,5},\d{1,5},\d{1,3};[ -~]*$/;

/** Ramer–Douglas–Peucker: the indexes of the points that carry the stroke's shape. */
function kept(points: number[], tolerance: number): number[] {
  const last = points.length / 2 - 1;
  const keep = new Set([0, last]);
  const spans: Array<[number, number]> = [[0, last]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [from, to] = span;
    const [ax, ay, bx, by] = [points[from * 2], points[from * 2 + 1], points[to * 2], points[to * 2 + 1]];
    const length = Math.hypot(bx - ax, by - ay);
    let far = -1;
    let most = tolerance;
    for (let index = from + 1; index < to; index += 1) {
      const [x, y] = [points[index * 2], points[index * 2 + 1]];
      const off = length ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length : Math.hypot(x - ax, y - ay);
      if (off > most) [far, most] = [index, off];
    }
    if (far > 0) {
      keep.add(far);
      spans.push([from, far], [far, to]);
    }
  }
  return [...keep].sort((a, b) => a - b);
}

export function packMark(mark: PaperMark): PackedMark {
  const count = mark.points.length / 2;
  const at = (index: number) => [Math.max(0, Math.round(mark.points[index * 2] * 2)), Math.max(0, Math.round(mark.points[index * 2 + 1] * 2))];
  let length = 0;
  for (let index = 1; index < count; index += 1) length += Math.hypot(mark.points[index * 2] - mark.points[index * 2 - 2], mark.points[index * 2 + 1] - mark.points[index * 2 - 1]);
  const pressure = (index: number) => Math.min(9, Math.max(0, Math.round((mark.p?.[index] ?? 0.5) * 9)));
  let [x, y] = at(0);
  // In tenths of a px.
  let d = `${x},${y},${count > 1 ? Math.min(999, Math.max(5, Math.round((length / (count - 1)) * 10))) : 20};`;
  let p = String(pressure(0));
  for (const index of count > 1 ? kept(mark.points, TOLERANCE).slice(1) : []) {
    const [nx, ny] = at(index);
    // A step past what one character reaches goes in equal parts.
    const parts = Math.max(1, Math.ceil(Math.max(Math.abs(nx - x), Math.abs(ny - y)) / REACH));
    const [fromX, fromY] = [x, y];
    for (let part = 1; part <= parts; part += 1) {
      const [px, py] = [Math.round(fromX + ((nx - fromX) * part) / parts), Math.round(fromY + ((ny - fromY) * part) / parts)];
      d += CHARS[px - x + REACH] + CHARS[py - y + REACH];
      p += pressure(index);
      [x, y] = [px, py];
    }
  }
  return { t: LETTER[mark.tool], d, ...(mark.p ? { p } : {}) };
}

/** Whether a stroke from outside has the packed shape: its string, its steps, and a digit of pressure for each point. */
export function isPacked(value: unknown): value is PackedMark {
  if (!value || typeof value !== "object") return false;
  const { t, d, p, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length || typeof t !== "string" || !Object.hasOwn(TOOLS, t) || typeof d !== "string" || !SHAPE.test(d)) return false;
  const steps = d.slice(d.indexOf(";") + 1);
  if (steps.length % 2 || [...steps].some((char) => !CHARS.includes(char))) return false;
  return p === undefined || (typeof p === "string" && /^\d+$/.test(p) && p.length === steps.length / 2 + 1);
}

export function unpackMark(packed: PackedMark): PaperMark {
  const end = packed.d.indexOf(";");
  const [startX, startY, spacing] = packed.d.slice(0, end).split(",").map(Number);
  let [x, y] = [startX / 2, startY / 2];
  const points = [x, y];
  const force = (index: number) => Number(packed.p?.[index] ?? 4.5) / 9;
  const p = [force(0)];
  const step = Math.max(0.5, spacing / 10);
  for (let at = end + 1, index = 1; at + 1 < packed.d.length; at += 2, index += 1) {
    const [dx, dy] = [(CHARS.indexOf(packed.d[at]) - REACH) / 2, (CHARS.indexOf(packed.d[at + 1]) - REACH) / 2];
    const parts = Math.max(1, Math.round(Math.hypot(dx, dy) / step));
    for (let part = 1; part <= parts; part += 1) {
      points.push(x + (dx * part) / parts, y + (dy * part) / parts);
      p.push(force(index - 1) + ((force(index) - force(index - 1)) * part) / parts);
    }
    x += dx;
    y += dy;
  }
  return { tool: TOOLS[packed.t], points, ...(packed.p ? { p } : {}) };
}
