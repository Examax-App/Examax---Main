"use client";

import { useId } from "react";
import type { FeaturedArt } from "@/lib/dashboard/library";
import type { IconComponent } from "@/lib/icon";

/*
 * The pictures on the library's featured slides, where dub shows a program's
 * header artwork (marketPlace.png, Superhuman's: a deep light, a grain,
 * a few large shapes framed so close the edges crop them).
 *
 * One family, five pictures. Every slide shares the frame — a deep
 * diagonal light in its subject's colour, two soft flashes, a grain, and a
 * flat white tile carrying the subject's icon — but each draws its own
 * motif out of large abstract shapes, cropped by the edges:
 *
 *   diagnostic    a mosaic of topics, some filled (known), some only outlined
 *   functions     one parabola drawn across the frame, its vertex the tile
 *   percent       a disc with a quarter cut out and pulled away
 *   poetry        a stanza: bars of uneven length, set like verse
 *   conditionals  one band forking into two
 *
 * Maths stays blue, Polish green, English violet (the subjects' accents),
 * the diagnostic sapphire. One SVG, 640×340, cropped to cover its box;
 * literal colours, so it looks the same in the dark theme. On hover the
 * shapes drift a few pixels.
 */

const W = 640;
const H = 340;
const SERIF = "Georgia, 'Times New Roman', serif";

type Frame = {
  /** The light's diagonal, top left to bottom right. */
  light: [from: string, via: string, to: string];
  /** The two flashes: left, and along the foot. */
  glow: [string, string];
  /** The icon's colour on its white tile. */
  ink: string;
};

const FRAMES: Record<FeaturedArt, Frame> = {
  diagnostic: { light: ["#2563eb", "#1e3a8a", "#0b1437"], glow: ["#3b82f6", "#22d3ee"], ink: "#1d4ed8" },
  functions: { light: ["#0ea5e9", "#1d4ed8", "#172554"], glow: ["#38bdf8", "#818cf8"], ink: "#0369a1" },
  percent: { light: ["#6366f1", "#3730a3", "#1e1b4b"], glow: ["#818cf8", "#38bdf8"], ink: "#4338ca" },
  poetry: { light: ["#10b981", "#047857", "#022c22"], glow: ["#34d399", "#a3e635"], ink: "#047857" },
  conditionals: { light: ["#8b5cf6", "#5b21b6", "#1e1b4b"], glow: ["#a78bfa", "#f0abfc"], ink: "#6d28d9" },
};

/** The card's tint beside each picture (dub takes it from the program's artwork), in the light and the dark theme. */
export const ART_TINT: Record<FeaturedArt, { light: string; dark: string }> = {
  diagnostic: { light: "#e9effb", dark: "#111a2c" },
  functions: { light: "#e6f2fa", dark: "#0e1b27" },
  percent: { light: "#ecebfb", dark: "#15152b" },
  poetry: { light: "#e5f4ee", dark: "#0d1f19" },
  conditionals: { light: "#f0ebfb", dark: "#1a1430" },
};

export function TrainingArt({ art, icon }: { art: FeaturedArt; icon: IconComponent }) {
  const id = useId().replace(/:/g, "");
  const frame = FRAMES[art];
  const Motif = MOTIFS[art];
  return (
    <div aria-hidden className="relative size-full select-none">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id={`${id}-light`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={frame.light[0]} />
            <stop offset="0.55" stopColor={frame.light[1]} />
            <stop offset="1" stopColor={frame.light[2]} />
          </linearGradient>
          <filter id={`${id}-flash`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="44" />
          </filter>
          <filter id={`${id}-lift`} x="-30%" y="-30%" width="160%" height="170%">
            <feDropShadow dx="0" dy="12" stdDeviation="14" floodColor="#020617" floodOpacity="0.28" />
          </filter>
          <filter id={`${id}-grain`}>
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
        </defs>

        <rect width={W} height={H} fill={`url(#${id}-light)`} />
        <ellipse cx="30" cy="220" rx="210" ry="230" fill={frame.glow[0]} opacity="0.5" filter={`url(#${id}-flash)`} />
        <ellipse cx="610" cy="360" rx="250" ry="110" fill={frame.glow[1]} opacity="0.45" filter={`url(#${id}-flash)`} />

        <Motif id={id} lift={`url(#${id}-lift)`} frame={frame} icon={icon} />

        <rect width={W} height={H} filter={`url(#${id}-grain)`} opacity="0.16" style={{ mixBlendMode: "overlay" }} />
      </svg>
    </div>
  );
}

type MotifProps = { id: string; lift: string; frame: Frame; icon: IconComponent };

/** The flat white tile with the subject's icon, centred on (x, y). */
function IconTile({ x, y, rotate = 0, lift, ink, icon: Icon, by = [0, -9] }: { x: number; y: number; rotate?: number; lift: string; ink: string; icon: IconComponent; by?: [number, number] }) {
  return (
    <Drift x={x} y={y} rotate={rotate} by={by}>
      <rect x="-48" y="-48" width="96" height="96" rx="26" fill="#ffffff" filter={lift} />
      <svg x="-24" y="-24" width="48" height="48" viewBox="0 0 24 24" color={ink} overflow="visible">
        <Icon strokeWidth={2} />
      </svg>
    </Drift>
  );
}

/** Oversized serif type, cropped by the frame — texture, not a caption. */
function Type({ x, y, size = 54, lines, fill = "#ffffff", opacity = 0.14, rotate = 0 }: { x: number; y: number; size?: number; lines: string[]; fill?: string; opacity?: number; rotate?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      {lines.map((line, index) => (
        <text key={line} y={index * size * 1.1} fill={fill} fillOpacity={opacity} fontFamily={SERIF} fontSize={size} fontStyle="italic">
          {line}
        </text>
      ))}
    </g>
  );
}

/* ── Diagnoza: a mosaic of topics, some known, some not yet ─────────────── */

/** Which cells are filled (known), by row; 0 is an empty outline. Fixed, so the picture never shifts. */
const MOSAIC = [
  [1, 1, 0, 1, 0, 0, 1],
  [1, 0, 1, 1, 1, 0, 0],
  [0, 1, 1, 2, 0, 1, 1],
  [1, 0, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 1, 0],
];

function Diagnostic({ id, lift, frame, icon }: MotifProps) {
  const [cell, gap] = [68, 14];
  const step = cell + gap;
  return (
    <>
      <defs>
        <linearGradient id={`${id}-known`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.9" />
          <stop offset="1" stopColor="#bae6fd" stopOpacity="0.7" />
        </linearGradient>
      </defs>
      <Drift x={86} y={44} rotate={-14} by={[4, -5]}>
        {MOSAIC.flatMap((row, r) =>
          row.map((value, c) => {
            if (value === 2) return null;
            const known = value === 1;
            // The known cells fade towards the edges, so the mosaic reads as light, not a table.
            const fade = 1 - Math.abs(c - 3) * 0.12 - Math.abs(r - 2) * 0.1;
            return known ? (
              <rect key={`${r}-${c}`} x={c * step} y={r * step} width={cell} height={cell} rx="16" fill={`url(#${id}-known)`} fillOpacity={0.55 * fade} />
            ) : (
              <rect key={`${r}-${c}`} x={c * step + 1} y={r * step + 1} width={cell - 2} height={cell - 2} rx="15" fill="none" stroke="#ffffff" strokeOpacity={0.3 * fade} strokeWidth="1.5" strokeDasharray="5 6" />
            );
          }),
        )}
        <IconTile x={3 * step + cell / 2} y={2 * step + cell / 2} rotate={14} lift={lift} ink={frame.ink} icon={icon} />
      </Drift>
    </>
  );
}

/* ── Funkcje: one parabola across the frame ──────────────────────────────── */

function Functions({ id, lift, frame, icon }: MotifProps) {
  const vertex: [number, number] = [372, 238];
  return (
    <>
      <defs>
        <linearGradient id={`${id}-curve`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#67e8f9" />
          <stop offset="0.5" stopColor="#ffffff" />
          <stop offset="1" stopColor="#a5b4fc" />
        </linearGradient>
        <pattern id={`${id}-grid`} width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M40 0 H0 V40" fill="none" stroke="#ffffff" strokeOpacity="0.07" />
        </pattern>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}-grid)`} />
      <line x1="0" x2={W} y1={vertex[1] + 52} y2={vertex[1] + 52} stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.5" />
      <line x1="150" x2="150" y1="0" y2={H} stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.5" />
      <Drift x={0} y={0} by={[0, -6]}>
        <path d={`M150 -60 Q${vertex[0]} ${vertex[1] * 2 + 60} 594 -60`} fill="none" stroke="#ffffff" strokeOpacity="0.12" strokeWidth="64" strokeLinecap="round" />
        <path d={`M150 -60 Q${vertex[0]} ${vertex[1] * 2 + 60} 594 -60`} fill="none" stroke={`url(#${id}-curve)`} strokeWidth="14" strokeLinecap="round" />
      </Drift>
      {[
        [254, 290],
        [490, 290],
      ].map(([x, y]) => (
        <Drift key={x} x={x} y={y} by={[0, -3]}>
          <circle r="11" fill="#ffffff" fillOpacity="0.2" />
          <circle r="5.5" fill="#ffffff" />
        </Drift>
      ))}
      <Type x={404} y={96} size={46} lines={["f(x) = x² − 4x + 3"]} />
      <IconTile x={vertex[0]} y={vertex[1] - 6} lift={lift} ink={frame.ink} icon={icon} />
    </>
  );
}

/* ── Procenty: a disc with a quarter pulled out ──────────────────────────── */

function Percent({ id, lift, frame, icon }: MotifProps) {
  const [cx, cy, r] = [440, 196, 168];
  // Three quarters of the disc, clockwise from 12 o'clock to 9; the top-left quarter lifted out along its diagonal.
  const body = `M0 0 L0 ${-r} A${r} ${r} 0 1 1 ${-r} 0 Z`;
  const slice = `M0 0 L${-r} 0 A${r} ${r} 0 0 1 0 ${-r} Z`;
  return (
    <>
      <defs>
        <linearGradient id={`${id}-disc`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#c7d2fe" />
          <stop offset="1" stopColor="#6366f1" />
        </linearGradient>
        <pattern id={`${id}-dots`} width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1.1" fill="#4338ca" fillOpacity="0.35" />
        </pattern>
      </defs>
      <Drift x={cx} y={cy} by={[2, 2]}>
        <path d={body} fill={`url(#${id}-disc)`} filter={lift} />
        <circle r={r * 0.6} fill="none" stroke="#ffffff" strokeOpacity="0.22" />
      </Drift>
      <Drift x={cx - 30} y={cy - 30} by={[-7, -7]}>
        <path d={slice} fill="#e0e7ff" filter={lift} />
        <path d={slice} fill={`url(#${id}-dots)`} />
      </Drift>
      <Type x={34} y={312} size={52} lines={["240 zł − 25%"]} opacity={0.16} />
      <IconTile x={cx + 4} y={cy + 4} lift={lift} ink={frame.ink} icon={icon} />
    </>
  );
}

/* ── Środki stylistyczne: a stanza ───────────────────────────────────────── */

function Poetry({ id, lift, frame, icon }: MotifProps) {
  // One bar per verse line, set ragged like a stanza; the fourth line indented.
  const lines: Array<[x: number, width: number]> = [
    [0, 330],
    [0, 268],
    [0, 352],
    [46, 214],
    [0, 300],
    [0, 236],
  ];
  return (
    <>
      <defs>
        <linearGradient id={`${id}-verse`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#d9f99d" />
          <stop offset="1" stopColor="#6ee7b7" />
        </linearGradient>
      </defs>
      <Drift x={232} y={18} rotate={-8} by={[5, -4]}>
        {lines.map(([x, width], index) => (
          <rect key={index} x={x} y={index * 50} width={width} height="26" rx="13" fill={index === 2 ? `url(#${id}-verse)` : "#ffffff"} fillOpacity={index === 2 ? 1 : 0.16 + (index % 3) * 0.05} />
        ))}
      </Drift>
      <Drift x={70} y={232} rotate={6} by={[-3, -2]}>
        <rect width="330" height="190" rx="18" fill="#ecfdf5" fillOpacity="0.95" filter={lift} />
        <Type x={24} y={64} size={44} lines={["Litwo! Ojczyzno", "moja!"]} fill={frame.ink} opacity={0.34} />
      </Drift>
      <IconTile x={474} y={236} rotate={-6} lift={lift} ink={frame.ink} icon={icon} />
    </>
  );
}

/* ── Okresy warunkowe: one band forking into two ─────────────────────────── */

function Conditionals({ id, lift, frame, icon }: MotifProps) {
  const fork: [number, number] = [292, 176];
  return (
    <>
      <defs>
        <linearGradient id={`${id}-if`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.1" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id={`${id}-up`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#c4b5fd" />
          <stop offset="1" stopColor="#f0abfc" />
        </linearGradient>
        <linearGradient id={`${id}-down`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#67e8f9" />
        </linearGradient>
      </defs>
      <path d={`M-40 ${fork[1]} H${fork[0]}`} stroke={`url(#${id}-if)`} strokeWidth="58" strokeLinecap="round" fill="none" />
      <Drift x={0} y={0} by={[4, -6]}>
        <path d={`M${fork[0]} ${fork[1]} C${fork[0] + 120} ${fork[1]} ${fork[0] + 150} 40 ${W + 40} 34`} stroke={`url(#${id}-up)`} strokeWidth="46" strokeLinecap="round" fill="none" />
      </Drift>
      <Drift x={0} y={0} by={[4, 5]}>
        <path d={`M${fork[0]} ${fork[1]} C${fork[0] + 120} ${fork[1]} ${fork[0] + 160} 300 ${W + 40} 312`} stroke={`url(#${id}-down)`} strokeWidth="30" strokeLinecap="round" fill="none" strokeOpacity="0.85" />
      </Drift>
      <Type x={404} y={168} size={40} lines={["If I knew,", "I would tell you"]} opacity={0.16} />
      <IconTile x={fork[0]} y={fork[1]} lift={lift} ink={frame.ink} icon={icon} />
    </>
  );
}

const MOTIFS: Record<FeaturedArt, (props: MotifProps) => React.ReactNode> = {
  diagnostic: Diagnostic,
  functions: Functions,
  percent: Percent,
  poetry: Poetry,
  conditionals: Conditionals,
};

/** Places a shape and lets it drift by (dx, dy) while the slide is hovered. */
function Drift({ x, y, rotate = 0, by, children }: { x: number; y: number; rotate?: number; by: [number, number]; children: React.ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`}>
      <g
        className="transition-transform duration-700 ease-out group-hover:[transform:translate(var(--dx),var(--dy))] motion-reduce:transition-none"
        style={{ "--dx": `${by[0]}px`, "--dy": `${by[1]}px` } as React.CSSProperties}
      >
        {children}
      </g>
    </g>
  );
}
