/*
 * CKE pipeline, figures (dev only): starts a figure's redraw from the PDF itself. Writes
 * .cke-cache/…/<slug>/figures/<name>.fig.mjs with the page's own vector paths inside the box
 * (scripts/cke/vectors.swift) and its labels at their exact positions (scripts/cke/chars.swift).
 * Shapes the PDF holds as embedded images (a tinted interval, a filled point) are listed as
 * `images` comments, to be drawn by hand in the same file. Then `pnpm cke:figures <slug>` and
 * `pnpm cke:figure-score <slug> <name>`.
 *
 *   pnpm cke:figure-from-pdf <slug> <name> <page> <x> <y> <w> <h> [--doc arkusz] [--force]
 */
import { execFileSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { register } from "node:module";

register("../db/alias-hook.mjs", import.meta.url);
const { paperFromArgv } = await import("./catalog");
const { paperPaths } = await import("./paths");

const args = process.argv.slice(2);
const flag = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args.splice(at, 2)[1] : undefined;
};
const force = args.includes("--force") ? (args.splice(args.indexOf("--force"), 1), true) : false;
const doc = flag("--doc") ?? "arkusz";
const [, name, pageArg, ...boxArgs] = args;
const paper = paperFromArgv("cke:figure-from-pdf");
const paths = paperPaths(paper.slug);
const page = Number(pageArg);
const box = boxArgs.map(Number) as [number, number, number, number];
if (!name || !page || box.length !== 4 || box.some(Number.isNaN)) throw new Error("usage: <slug> <name> <page> <x> <y> <w> <h> [--doc arkusz]");
const out = join(paths.figures, `${name}.fig.mjs`);
if (existsSync(out) && !force) throw new Error(`${out} exists (--force to replace)`);

const pdf = join(paths.source, `${doc}.pdf`);
const swift = (file: string) => JSON.parse(execFileSync("swift", [join(import.meta.dirname, file), pdf, String(page)], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));
type Vector = { d: string; stroke: boolean; fill: boolean; width: number; gray: number; dash?: string };
type Char = { c: string; x: number; y: number; w: number; h: number };

const [bx, by, bw, bh] = box;
const inside = (x: number, y: number) => x >= bx - 0.5 && x <= bx + bw + 0.5 && y >= by - 0.5 && y <= by + bh + 0.5;
const numbers = (d: string) => [...d.matchAll(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g)].map((m) => [Number(m[1]), Number(m[2])] as const);

const vectors = (swift("vectors.swift") as Vector[]).filter((v) => {
  const points = numbers(v.d);
  return points.length > 0 && points.every(([x, y]) => inside(x, y));
});

// Math italic letters (U+1D434…) back to ASCII, set in the math font; digits, signs and Greek in the main font.
const MATH_ITALIC = (c: string) => {
  const code = c.codePointAt(0)!;
  if (code >= 0x1d434 && code <= 0x1d44d) return String.fromCharCode(65 + code - 0x1d434);
  if (code >= 0x1d44e && code <= 0x1d467) return String.fromCharCode(97 + code - 0x1d44e);
  if (code === 0x210e) return "h";
  if (code >= 0x1d6fc && code <= 0x1d714) return String.fromCodePoint(0x3b1 + code - 0x1d6fc);
  return null;
};
const seen = new Set<string>();
const chars = (swift("chars.swift") as Char[]).filter((c) => {
  const key = `${c.c}|${c.x.toFixed(1)}|${c.y.toFixed(1)}`;
  if (seen.has(key) || !inside(c.x + c.w / 2, c.y + c.h / 2)) return false;
  seen.add(key);
  return true;
});
chars.sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x - b.x);

// Characters on one baseline with no real gap make one label.
type Label = { text: string; x: number; y: number; h: number; right: number; math: boolean };
const labels: Label[] = [];
for (const c of chars) {
  const italic = MATH_ITALIC(c.c);
  const text = italic ?? c.c;
  const last = labels[labels.length - 1];
  // Touching characters only: separate labels (a side's "a" beside "b", "3" beside "−3") stay apart.
  const gap = last ? c.x - last.right : Infinity;
  // An axis's "−7−6−5": each minus after a digit starts the next number's own label.
  const startsNumber = text === "−" && !!last && /\d$/.test(last.text);
  const sameLine = !!last && !startsNumber && Math.abs(last.y - c.y) < 1 && gap > -0.6 && last.math === !!italic;
  if (sameLine && gap < Math.max(0.6, c.h * 0.12)) {
    last.text += text;
    last.right = c.x + c.w;
  } else if (sameLine && !italic && gap < c.h * 0.45 && /\p{L}/u.test(last.text + text)) {
    // A word and what follows it after a space ("wybieg 1."): one label, with its space.
    last.text += ` ${text}`;
    last.right = c.x + c.w;
  } else labels.push({ text, x: c.x, y: c.y, h: c.h, right: c.x + c.w, math: !!italic });
}

const ink = (gray: number) => (gray < 0.35 ? "ink" : gray < 0.8 ? "muted" : "grid");
/** A fill: black stays ink, white stays white (an open point), any colour becomes the app's blue tint. */
const fillOf = (gray: number) => (gray < 0.35 ? "ink" : gray > 0.97 ? "white" : "tint");
const items = [
  ...vectors.map((v) =>
    v.fill && !v.stroke
      ? { kind: "path", d: v.d, fill: fillOf(v.gray), stroke: "none" }
      : { kind: "path", d: v.d, stroke: ink(v.gray), width: Math.round(v.width * 100) / 100, ...(v.dash ? { dash: v.dash } : {}), ...(v.fill ? { fill: fillOf(v.gray) } : {}) },
  ),
  // A label's baseline: the box's bottom less the font's descent (about a fifth of the line height).
  // Punctuation alone is a choice letter's dot or a stray mark, not a label, except signs set upright between a
  // label's italic letters on the same baseline ("=", "(" and ")" of y = f(x)), which stay as their own items.
  ...labels.filter((l) => /[\p{L}\p{N}]/u.test(l.text) || (/^[=()+−\-′'|,:<>≤≥·×/[\]{}]+$/u.test(l.text) && labels.some((o) => o !== l && /[\p{L}\p{N}]/u.test(o.text) && Math.abs(o.y - l.y) < 1.5 && Math.min(Math.abs(o.x - l.right), Math.abs(l.x - o.right)) < Math.max(o.h, l.h) * 1.2))).map((l) => ({ kind: "text", text: l.text, at: [Math.round(l.x * 100) / 100, Math.round((l.y + l.h * 0.78) * 100) / 100], size: Math.round(l.h * 0.83 * 10) / 10, font: l.math ? "math" : /\p{L}{2,}/u.test(l.text) ? "sans" : "main" })),
];

// The page's embedded images in the box (pages.json marks them with U+FFFC): drawn by hand.
const pages = JSON.parse(await import("node:fs").then((fs) => fs.readFileSync(join(paths.pages(doc), "pages.json"), "utf8"))) as Array<{ page: number; lines: Array<{ text: string; x: number; y: number; w: number; h: number }> }>;
const images = (pages.find((p) => p.page === page) ?? pages[page - 1]).lines.filter((l) => l.text.includes("￼") && inside(l.x + l.w / 2, l.y + l.h / 2)).map((l) => [Math.round(l.x * 100) / 100, Math.round(l.y * 100) / 100, Math.round(l.w * 100) / 100, Math.round(l.h * 100) / 100]);

const body = `// Converted from the PDF's own drawing (${doc}.pdf p. ${page}); labels from the page.
// Embedded images in the box, to draw by hand ([x, y, w, h] in points): ${JSON.stringify(images)}
export default ${JSON.stringify({ box, items }, null, 1)};
`;
writeFileSync(out, body);
console.log(`${out}: ${vectors.length} paths, ${labels.length} labels, ${images.length} images`);
