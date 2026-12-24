/*
 * The tutor's drawings (AI-core item 7): a fenced block ```wykres with a small JSON object, drawn by our own component
 * (components/dashboard/ai/Plot.tsx). Two kinds:
 *
 *   {"os":[0,3],"punkty":[[1.41,"√2"]]}                                          a number line
 *   {"x":[-1,5],"y":[-2,6],"f":["x^2-4x+3"],"punkty":[[2,-1,"W"]],
 *    "odcinki":[[x1,y1,x2,y2]],"okregi":[[x,y,r]],"wielokaty":[[[x,y],…]]}       a plane; ranges may be left out
 *
 * Nothing from the text is ever run: a formula goes through the small parser below, which knows numbers, x, the four
 * operations, powers, brackets and a few functions. Anything else, or any number out of bounds, and there is no drawing:
 * the reply's words stand without it.
 */

type Range = [number, number];
export type LinePlot = { kind: "line"; range: Range; points: Array<{ x: number; label: string }> };
export type PlanePlot = {
  kind: "plane";
  x: Range;
  y: Range;
  curves: Array<{ text: string; at: (x: number) => number }>;
  points: Array<{ x: number; y: number; label: string }>;
  segments: Array<[number, number, number, number]>;
  circles: Array<[number, number, number]>;
  polygons: Array<Array<[number, number]>>;
};
export type Plot = LinePlot | PlanePlot;

/* ── Formulas ────────────────────────────────────────────────────────────── */

const FUNCTIONS: Record<string, (value: number) => number> = { sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan, log: Math.log10, ln: Math.log };
type Fn = (x: number) => number;

/** "x^2 - 4x + 3" as a function of x; null for anything the grammar doesn't know. */
export function formula(source: string): Fn | null {
  if (source.length > 80) return null;
  const text = source.toLowerCase().replace(/^\s*(y|f\(x\))\s*=/, "").replace(/−/g, "-").replace(/[·×]/g, "*").replace(/²/g, "^2").replace(/³/g, "^3").replace(/√/g, "sqrt").replace(/π/g, "pi").replace(/(\d),(\d)/g, "$1.$2").replace(/\s+/g, "");
  const tokens = text.match(/\d+(?:\.\d+)?|sqrt|abs|sin|cos|tan|tg|log|ln|pi|x|e|[-+*/^()]/g) ?? [];
  if (!tokens.length || tokens.join("") !== text) return null;
  let at = 0;
  let depth = 0;
  const peek = () => tokens[at];
  const fail = (): never => {
    throw new Error("formula");
  };
  const sum = (): Fn => {
    if (++depth > 40) fail();
    let left = product();
    while (peek() === "+" || peek() === "-") {
      const sign = tokens[at++] === "+" ? 1 : -1;
      const a = left;
      const b = product();
      left = (x) => a(x) + sign * b(x);
    }
    depth--;
    return left;
  };
  const product = (): Fn => {
    let left = signed();
    for (;;) {
      const next = peek();
      if (next === "*" || next === "/") {
        at++;
        const a = left;
        const b = signed();
        left = next === "*" ? (x) => a(x) * b(x) : (x) => a(x) / b(x);
      } else if (next !== undefined && !/^[-+^)]$/.test(next)) {
        // "4x", "2(x + 1)", "x sqrt(2)": a product with no sign.
        const a = left;
        const b = power();
        left = (x) => a(x) * b(x);
      } else return left;
    }
  };
  const signed = (): Fn => {
    if (peek() === "-") {
      at++;
      if (++depth > 40) fail();
      const a = signed();
      depth--;
      return (x) => -a(x);
    }
    if (peek() === "+") fail();
    return power();
  };
  const power = (): Fn => {
    const a = atom();
    if (peek() !== "^") return a;
    at++;
    if (++depth > 40) fail();
    const b = signed();
    depth--;
    return (x) => a(x) ** b(x);
  };
  const atom = (): Fn => {
    const token = tokens[at++];
    if (token === undefined) return fail();
    if (/^\d/.test(token)) return () => Number(token);
    if (token === "x") return (x) => x;
    if (token === "pi") return () => Math.PI;
    if (token === "e") return () => Math.E;
    if (token === "(") {
      const inner = sum();
      if (tokens[at++] !== ")") fail();
      return inner;
    }
    const known = FUNCTIONS[token];
    if (!known) return fail();
    // "sqrt2" and "sqrt x" as well as "sqrt(x)".
    const inner = atom();
    return (x) => known(inner(x));
  };
  try {
    const whole = sum();
    return at === tokens.length ? whole : null;
  } catch {
    return null;
  }
}

/* ── The block ───────────────────────────────────────────────────────────── */

const LIMIT = 10_000;
const number = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= LIMIT;
const numbers = (value: unknown, count: number): value is number[] => Array.isArray(value) && value.length === count && value.every(number);
const rangeOf = (value: unknown): Range | null => (numbers(value, 2) && value[1] - value[0] >= 0.01 ? [value[0], value[1]] : null);
const label = (value: unknown) => (value === undefined ? "" : typeof value === "string" || typeof value === "number" ? String(value).slice(0, 24) : null);
/** A list of up to `max` things, each read by `one`; null when any of them can't be. */
function list<T>(value: unknown, max: number, one: (entry: unknown) => T | null): T[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) return null;
  const read = value.map(one);
  return read.some((entry) => entry === null) ? null : (read as T[]);
}

/** A whole-number-ish margin around what is drawn, when the block names no range. */
function around(values: number[], fallback: Range): Range {
  const real = values.filter((value) => Number.isFinite(value));
  if (!real.length) return fallback;
  const low = Math.min(...real, 0);
  const high = Math.max(...real, 0);
  const margin = Math.max((high - low) * 0.12, 0.5);
  return [low - margin, high + margin];
}

const KEYS = new Set(["os", "punkty", "x", "y", "f", "odcinki", "okregi", "wielokaty"]);

/** The drawing a block describes; null when anything in it is unknown, out of bounds or empty. */
export function readPlot(source: string): Plot | null {
  if (source.length > 1500) return null;
  let spec: Record<string, unknown>;
  try {
    spec = JSON.parse(source) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!spec || typeof spec !== "object" || Array.isArray(spec) || Object.keys(spec).some((key) => !KEYS.has(key))) return null;

  if (spec.os !== undefined) {
    const range = rangeOf(spec.os);
    const points = list(spec.punkty, 8, (entry) => {
      const [x, name] = Array.isArray(entry) ? entry : [entry];
      const text = label(name);
      return number(x) && text !== null ? { x, label: text } : null;
    });
    if (!range || !points?.length || Object.keys(spec).length > 2 || points.some(({ x }) => x < range[0] || x > range[1])) return null;
    return { kind: "line", range, points };
  }

  const curves = list(spec.f, 3, (entry) => {
    const at = typeof entry === "string" ? formula(entry) : null;
    return at ? { text: String(entry), at } : null;
  });
  const points = list(spec.punkty, 12, (entry) => {
    const text = Array.isArray(entry) ? label(entry[2]) : null;
    return Array.isArray(entry) && number(entry[0]) && number(entry[1]) && text !== null ? { x: entry[0], y: entry[1], label: text } : null;
  });
  const segments = list(spec.odcinki, 12, (entry) => (numbers(entry, 4) ? (entry as [number, number, number, number]) : null));
  const circles = list(spec.okregi, 4, (entry) => (numbers(entry, 3) && entry[2] > 0 ? (entry as [number, number, number]) : null));
  const polygons = list(spec.wielokaty, 4, (entry) => {
    const corners = list(entry, 10, (corner) => (numbers(corner, 2) ? (corner as [number, number]) : null));
    return corners && corners.length >= 3 ? corners : null;
  });
  if (!curves || !points || !segments || !circles || !polygons) return null;
  if (!curves.length && !points.length && !segments.length && !circles.length && !polygons.length) return null;

  const xs = [...points.map((point) => point.x), ...segments.flatMap(([a, , b]) => [a, b]), ...circles.flatMap(([cx, , r]) => [cx - r, cx + r]), ...polygons.flat().map(([px]) => px)];
  const x = spec.x === undefined ? (curves.length ? around([...xs, -5, 5], [-5, 5]) : around(xs, [-5, 5])) : rangeOf(spec.x);
  if (!x) return null;
  const ys = [...points.map((point) => point.y), ...segments.flatMap(([, a, , b]) => [a, b]), ...circles.flatMap(([, cy, r]) => [cy - r, cy + r]), ...polygons.flat().map(([, py]) => py)];
  if (spec.y === undefined) {
    // The middle of each curve's values: a pole or a steep arm doesn't flatten the rest.
    for (const curve of curves) {
      const values = Array.from({ length: 81 }, (_, step) => curve.at(x[0] + ((x[1] - x[0]) * step) / 80)).filter(Number.isFinite).sort((a, b) => a - b);
      ys.push(...values.slice(Math.floor(values.length * 0.05), Math.ceil(values.length * 0.85)));
    }
  }
  const y = spec.y === undefined ? around(ys, [-5, 5]) : rangeOf(spec.y);
  if (!y) return null;
  // A curve with nothing to see in the window isn't a drawing of it.
  for (const curve of curves) if (!Array.from({ length: 81 }, (_, step) => curve.at(x[0] + ((x[1] - x[0]) * step) / 80)).some((value) => value >= y[0] && value <= y[1])) return null;
  return { kind: "plane", x, y, curves, points, segments, circles, polygons };
}

/* ── In a reply ──────────────────────────────────────────────────────────── */

const BLOCK = /^[ \t]*```[ \t]*wykres[ \t]*\r?\n?([\s\S]*?)```[ \t]*$/gim;

/** A reply's words and drawings in their order. A block that can't be drawn, or isn't whole yet, is left out. */
export function splitPlots(text: string): Array<{ text: string } | { plot: Plot }> {
  if (!text.includes("```")) return [{ text }];
  const out: Array<{ text: string } | { plot: Plot }> = [];
  let from = 0;
  for (const match of text.matchAll(BLOCK)) {
    out.push({ text: text.slice(from, match.index) });
    const plot = readPlot(match[1].trim());
    if (plot) out.push({ plot });
    from = match.index + match[0].length;
  }
  // A fence still open: from it on, nothing is ready to show.
  const rest = text.slice(from);
  const fences = [...rest.matchAll(/```/g)];
  out.push({ text: fences.length % 2 ? rest.slice(0, fences.at(-1)!.index) : rest });
  return out.filter((part) => !("text" in part) || part.text.trim());
}

/** The words only: "Kopiuj", and the history the model reads again. */
export const withoutPlots = (text: string) => splitPlots(text).flatMap((part) => ("text" in part ? [part.text.trim()] : [])).join("\n\n");

/** Round steps for an axis, about `about` of them. */
export function ticks([low, high]: Range, about: number): number[] {
  const raw = (high - low) / about;
  const base = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((factor) => factor * base).find((size) => size >= raw * 0.999)!;
  const first = Math.ceil(low / step - 1e-9);
  const last = Math.floor(high / step + 1e-9);
  return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => Number(((first + index) * step).toPrecision(12)));
}
