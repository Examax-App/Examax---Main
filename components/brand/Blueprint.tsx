import { useId } from "react";
import { BRAND_MARK_PATHS } from "@/components/ui/BrandMark";
import { LETTER_EDGES, LETTER_LINES, LETTER_PATHS, LETTER_POINTS, MARK_POINTS, WORDMARK } from "@/components/brand/outline";
import { cn } from "@/lib/cn";

/** How far the grid and the guide lines run past the logo, in its own units; what holds the drawing fades them out. */
const REACH = 1400;
/** The mark's own guide lines: its slabs' edges, and where their slant begins and ends. */
const MARK_EDGES = [0, 52, 172, 224];
const MARK_LINES = [0, 54, 74, 128, 148, 202];

/** Each drawing's box, shapes, points and guide lines. `cell` is the grid's square: a tenth of the mark's height, or finer where the mark stands alone. */
const DRAWINGS = {
  wordmark: {
    width: WORDMARK.width,
    paths: [...BRAND_MARK_PATHS, ...LETTER_PATHS],
    points: [...MARK_POINTS, ...LETTER_POINTS],
    edges: [...MARK_EDGES, ...LETTER_EDGES],
    lines: [...MARK_LINES, ...LETTER_LINES],
    cell: 20.2,
  },
  mark: { width: 224, paths: BRAND_MARK_PATHS, points: MARK_POINTS, edges: MARK_EDGES, lines: MARK_LINES, cell: 10.1 },
};
const HEIGHT = WORDMARK.height;

/**
 * The logo drawn as a blueprint: a grid, guide lines along its edges, the shapes in translucent white over the light
 * behind them, and the points of its outline. Lines and points keep their size on screen at any width.
 * `strong` is the mockups' version: a clearer grid and shapes, for a small picture. `part` draws one layer only, for the
 * opening, which moves each by itself; "points" can be one of several batches.
 */
export function Blueprint({ art = "wordmark", strong = false, part, batch = [0, 1], className, style }: { art?: keyof typeof DRAWINGS; strong?: boolean; part?: "grid" | "across" | "down" | "shapes" | "points"; batch?: [index: number, of: number]; className?: string; style?: React.CSSProperties }) {
  const id = useId();
  const { width, paths, points, edges, lines, cell } = DRAWINGS[art];
  const dots = points.filter((_, index) => index % batch[1] === batch[0]).map(([x, y]) => `M${x} ${y}h0`).join("");
  const across = lines.map((y) => `M${-REACH} ${y}H${width + REACH}`).join("");
  const down = edges.map((x) => `M${x} ${-REACH}V${HEIGHT + REACH}`).join("");
  const draws = (name: typeof part) => !part || part === name;
  // Whole squares each way, so the grid meets the logo's top left corner.
  const reach = Math.ceil(REACH / cell) * cell;
  return (
    <svg viewBox={`0 0 ${width} ${HEIGHT}`} fill="none" aria-hidden className={className} style={style}>
      <defs>
        <pattern id={`${id}-grid`} width={cell} height={cell} patternUnits="userSpaceOnUse">
          <path d={`M${cell} 0H0V${cell}`} stroke="#fff" strokeOpacity={strong ? 0.13 : 0.07} vectorEffect="non-scaling-stroke" />
        </pattern>
        <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2={HEIGHT} gradientUnits="userSpaceOnUse">
          <stop stopColor="#fff" stopOpacity={strong ? 0.42 : 0.3} />
          <stop offset="1" stopColor="#fff" stopOpacity={strong ? 0.22 : 0.14} />
        </linearGradient>
      </defs>
      {draws("grid") ? <rect x={-reach} y={-reach} width={width + 2 * reach} height={HEIGHT + 2 * reach} fill={`url(#${id}-grid)`} /> : null}
      {draws("across") || draws("down") ? <path d={(draws("across") ? across : "") + (draws("down") ? down : "")} stroke="#fff" strokeOpacity={strong ? 0.2 : 0.1} vectorEffect="non-scaling-stroke" /> : null}
      {draws("shapes") ? (
        <g fill={`url(#${id}-fill)`} stroke="#fff" strokeOpacity={strong ? 0.4 : 0.22}>
          {paths.map((d) => (
            <path key={d} d={d} vectorEffect="non-scaling-stroke" />
          ))}
        </g>
      ) : null}
      {/* The points: a light square with a dark one in it */}
      {draws("points") ? (
        <g strokeLinecap="square" className="max-sm:hidden">
          <path d={dots} stroke={strong ? "#e5e5e5" : "#a3a3a3"} strokeWidth={strong ? 4 : 5} vectorEffect="non-scaling-stroke" />
          <path d={dots} stroke="#0a0a0a" strokeWidth={strong ? 2.25 : 3} vectorEffect="non-scaling-stroke" />
        </g>
      ) : null}
    </svg>
  );
}

/** Fine grain over the light: without it a dark gradient falls into visible bands. */
const GRAIN = `url("data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>',
)}")`;

const LIGHT = {
  wordmark: "radial-gradient(42% 74% at 20% 36%, rgba(37,99,235,.55), transparent), radial-gradient(38% 70% at 52% 22%, rgba(124,58,237,.5), transparent), radial-gradient(42% 72% at 80% 66%, rgba(22,163,74,.38), transparent)",
  mark: "radial-gradient(42% 74% at 68% 30%, rgba(37,99,235,.55), transparent), radial-gradient(38% 72% at 33% 42%, rgba(124,58,237,.52), transparent), radial-gradient(42% 66% at 56% 84%, rgba(22,163,74,.36), transparent)",
};

/** A blueprint mockup, filling its slide: drawn, not a picture, so it is sharp at any size. scripts/brand/kit.mjs photographs these for the download. */
export function BlueprintSlide({ art }: { art: keyof typeof DRAWINGS }) {
  return (
    <span data-blueprint={art} className="absolute inset-0 block overflow-hidden bg-black">
      <span className="absolute inset-0" style={{ backgroundImage: LIGHT[art] }} />
      <span className="absolute inset-0 opacity-[0.07] mix-blend-screen" style={{ backgroundImage: GRAIN }} />
      <span className="absolute inset-0 [mask-image:radial-gradient(75%_85%_at_50%_50%,black_45%,transparent)]">
        <Blueprint art={art} strong className={cn("absolute left-1/2 top-[40%] -translate-x-1/2 -translate-y-1/2 overflow-visible sm:top-1/2", art === "wordmark" ? "w-[68%]" : "w-[28%] sm:w-[34%]")} />
      </span>
    </span>
  );
}
