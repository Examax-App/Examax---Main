/*
 * Redraws a CKE figure as a static SVG in the app's style, with the PDF's own
 * geometry: every coordinate is in PDF points on the page (as in pages.json and
 * the crop regions), so a shape is placed exactly where CKE printed it. Labels
 * become glyph outlines (scripts/cke/glyphs.swift): lib/cke/svg.ts allows no
 * <text>. The output passes checkFigureSvg.
 *
 * A figure spec lives next to the paper, in .cke-cache/…/<slug>/figures/<name>.fig.mjs,
 * and `pnpm cke:figures <slug>` writes <name>.svg beside it.
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";

type Point = [number, number];
/** The app's figure palette (the pilot's figures): ink, the blue accent, a light grid, the blue tint, white. */
const COLOURS = { ink: "#171717", accent: "#2563eb", grid: "#d4d4d4", muted: "#737373", tint: "#dbeaff", tint2: "#e5e5e5", white: "#ffffff", none: "none" } as const;
type Colour = keyof typeof COLOURS | `#${string}`;
type Stroke = { stroke?: Colour; width?: number; dash?: string };

export type Item =
  | ({ kind: "line"; from: Point; to: Point } & Stroke)
  | ({ kind: "polyline"; points: Point[] } & Stroke)
  | ({ kind: "polygon"; points: Point[]; fill?: Colour } & Stroke)
  | ({ kind: "circle"; at: Point; r: number; fill?: Colour } & Stroke)
  | ({ kind: "path"; d: string; fill?: Colour } & Stroke)
  /** A label. `at` is the baseline point; `anchor` aligns it there. Fonts: math (italic variables), main (digits, units), sans (words). */
  | { kind: "text"; text: string; at: Point; size: number; font?: "math" | "main" | "sans" | "sansBold"; anchor?: "start" | "middle" | "end"; fill?: Colour; /** Degrees, clockwise, about `at` (a label set along a slanted side). */ rotate?: number };

export type FigureSpec = {
  /** The crop box on the page, in PDF points: [x, y, w, h]. */
  box: [number, number, number, number];
  /** Output pixels per point (the pilot: 4). */
  scale?: number;
  items: Item[];
};

const ROOT = join(import.meta.dirname, "..", "..");
const FONTS = {
  math: [join(ROOT, "node_modules/katex/dist/fonts/KaTeX_Math-Italic.ttf"), join(ROOT, "node_modules/katex/dist/fonts/KaTeX_Main-Regular.ttf")],
  main: [join(ROOT, "node_modules/katex/dist/fonts/KaTeX_Main-Regular.ttf"), join(ROOT, "node_modules/katex/dist/fonts/KaTeX_AMS-Regular.ttf")],
  sans: [join(ROOT, "public/fonts/inter-v20/latin.woff2"), join(ROOT, "public/fonts/inter-v20/latin-ext.woff2"), join(ROOT, "node_modules/katex/dist/fonts/KaTeX_Main-Regular.ttf")],
  sansBold: [join(ROOT, "node_modules/katex/dist/fonts/KaTeX_SansSerif-Bold.ttf"), join(ROOT, "node_modules/katex/dist/fonts/KaTeX_Main-Bold.ttf")],
} as const;

const n = (v: number) => (Math.round(v * 100) / 100).toString();
const colour = (c: Colour | undefined, fallback: string) => (c ? (c.startsWith("#") ? c : COLOURS[c as keyof typeof COLOURS]) : fallback);

/** Translates a glyph outline (origin on the baseline) to a point: shifts every coordinate pair. */
function place(d: string, dx: number, dy: number) {
  return d.replace(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g, (_, x: string, y: string) => `${n(Number(x) + dx)} ${n(Number(y) + dy)}`);
}

/** The SVG for one figure, in the app's style. */
export function drawFigure(spec: FigureSpec): string {
  const [bx, by, bw, bh] = spec.box;
  const scale = spec.scale ?? 4;
  const p = ([x, y]: Point) => `${n(x - bx)} ${n(y - by)}`;
  const strokeAttrs = (s: Stroke, fallback = "ink") =>
    `stroke="${colour(s.stroke, COLOURS[fallback as "ink"])}" stroke-width="${n(s.width ?? 0.9)}" stroke-linecap="round" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ""}`;

  const texts = spec.items.filter((i): i is Extract<Item, { kind: "text" }> => i.kind === "text");
  const outlines: { d: string; advance: number }[] = texts.length
    ? JSON.parse(
        execFileSync("swift", [join(ROOT, "scripts/cke/glyphs.swift")], {
          input: JSON.stringify(texts.map((t) => ({ text: t.text, fonts: FONTS[t.font ?? "main"], size: t.size }))),
          encoding: "utf8",
          maxBuffer: 64 * 1024 * 1024,
        }),
      )
    : [];

  let textIndex = 0;
  const body = spec.items.map((item) => {
    switch (item.kind) {
      case "line":
        return `<path d="M ${p(item.from)} L ${p(item.to)}" fill="none" ${strokeAttrs(item)}/>`;
      case "polyline":
        return `<path d="M ${item.points.map(p).join(" L ")}" fill="none" ${strokeAttrs(item)}/>`;
      case "polygon":
        return `<path d="M ${item.points.map(p).join(" L ")} Z" fill="${colour(item.fill, "none")}" ${item.stroke === "none" ? 'stroke="none"' : strokeAttrs(item)}/>`;
      case "circle":
        return `<circle cx="${n(item.at[0] - bx)}" cy="${n(item.at[1] - by)}" r="${n(item.r)}" fill="${colour(item.fill, COLOURS.ink)}"${item.stroke ? ` ${strokeAttrs(item)}` : ""}/>`;
      case "path":
        return `<path d="${item.d}" transform="translate(${n(-bx)} ${n(-by)})" fill="${colour(item.fill, "none")}" ${item.stroke === "none" ? 'stroke="none"' : strokeAttrs(item)}/>`;
      case "text": {
        const glyph = outlines[textIndex++];
        const shift = item.anchor === "middle" ? glyph.advance / 2 : item.anchor === "end" ? glyph.advance : 0;
        const turn = item.rotate ? ` transform="rotate(${n(item.rotate)} ${n(item.at[0] - bx)} ${n(item.at[1] - by)})"` : "";
        return `<path d="${place(glyph.d, item.at[0] - bx - shift, item.at[1] - by)}" fill="${colour(item.fill, COLOURS.ink)}"${turn}/>`;
      }
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(bw)} ${n(bh)}" width="${Math.round(bw * scale)}" height="${Math.round(bh * scale)}">\n${body.join("\n")}\n</svg>\n`;
}
