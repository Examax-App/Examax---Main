import { AbsoluteFill, interpolate, interpolateColors, spring, useCurrentFrame } from "remotion";
import { EASE, ramp } from "@/components/hero-film/motion";
import { Card, bob } from "@/components/launch-film/parts";
import { cn } from "@/lib/cn";
import type { IconComponent } from "@/lib/icon";

/*
 * The short's own vocabulary, on top of the launch film's (Stage, Words,
 * Headline, Card, Scene, Pointer — components/launch-film/parts.tsx). These
 * are the moves dub's product film makes that the landscape film never
 * needed: letters gathering into a word ("Introducing"), a word arriving
 * with its echoes ("Supercharge"), the light sweeping across a menu row
 * ("Ask AI") — plus the portrait-sized notes that float beside the product.
 */

const FPS = 30;

/** How far each scene's exit reaches past its cut, in frames: the next one is already arriving underneath. */
export const OVERLAP = 8;

/**
 * Every scene's envelope, straddling its cut: it softens, shrinks a touch
 * and fades from 5 frames before the bar line to `OVERLAP` + 2 after,
 * while the next scene arrives — so the frame is never empty between them.
 * (The launch film's Scene finishes before its cut, which at phone pace left
 * a blank white beat on every downbeat.)
 */
export function Scene({ frames, children }: { frames: number; children: React.ReactNode }) {
  const frame = useCurrentFrame();
  // Linear in time, eased in on opacity: the old scene holds through the cut and clears as the new one lands.
  const out = interpolate(frame, [frames - 5, frames + OVERLAP + 2], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  if (out >= 1) return null;
  return <AbsoluteFill style={{ opacity: 1 - out ** 1.7, filter: `blur(${out * 14}px)`, transform: `scale(${1 - out * 0.04})` }}>{children}</AbsoluteFill>;
}

/** A springy arrival at a scene-local frame, 0 → 1 (a pure function, so it can run inside loops). */
export function arrive(frame: number, at: number, damping = 16): number {
  return spring({ frame: frame - at, fps: FPS, config: { damping, mass: 0.9, stiffness: 120 } });
}

/** A deterministic scatter, one per letter, so every render draws the same frame. */
function scatter(i: number, seed: number): [number, number] {
  const a = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453;
  const b = Math.sin((i + 1) * 39.3468 + seed * 11.135) * 24634.6345;
  return [(a - Math.floor(a)) * 2 - 1, (b - Math.floor(b)) * 2 - 1];
}

/**
 * dub's "Introducing": the letters start strewn across the frame, soft and
 * grey, and gather into the word, sharpening to ink as they land.
 */
export function Scatter({ text, at = 0, spread = [520, 640], seed = 1, className }: { text: string; at?: number; spread?: [number, number]; seed?: number; className?: string }) {
  const frame = useCurrentFrame();
  return (
    <span className={cn("inline-flex", className)}>
      {Array.from(text).map((char, i) => {
        const [dx, dy] = scatter(i, seed);
        const t = interpolate(frame, [at + i * 1.5, at + 26 + i * 1.5], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE });
        return (
          <span
            key={i}
            className="inline-block whitespace-pre"
            style={{
              transform: `translate(${(1 - t) * dx * spread[0]}px, ${(1 - t) * dy * spread[1]}px) scale(${1 + (1 - t) * 0.4})`,
              filter: `blur(${(1 - t) * 6}px)`,
              color: interpolateColors(t, [0, 0.7, 1], ["#d4d4d4", "#737373", "#171717"]),
              opacity: 0.35 + t * 0.65,
            }}
          >
            {char}
          </span>
        );
      })}
    </span>
  );
}

/**
 * dub's "Supercharge": a word lands with coloured echoes trailing it, which
 * close in on it and fade as it settles.
 */
export function Ghost({ text, at = 0, color = "#2563eb", className }: { text: string; at?: number; color?: string; className?: string }) {
  const frame = useCurrentFrame();
  const t = ramp(frame, at, 24);
  const echoes = [
    { x: -46, y: -10, o: 0.32 },
    { x: 38, y: 14, o: 0.24 },
    { x: -18, y: 22, o: 0.18 },
  ];
  return (
    <span className={cn("relative inline-block", className)}>
      {echoes.map((echo, i) => (
        <span
          key={i}
          aria-hidden
          className="absolute inset-0 whitespace-pre"
          style={{ color, opacity: frame >= at ? (1 - t) * echo.o * 2.2 : 0, transform: `translate(${echo.x * (1 - t)}px, ${echo.y * (1 - t)}px)`, filter: `blur(${(1 - t) * 3}px)` }}
        >
          {text}
        </span>
      ))}
      <span
        className="relative whitespace-pre"
        style={{
          opacity: Math.min(1, t * 2),
          filter: `blur(${(1 - t) * 8}px)`,
          color: interpolateColors(t, [0, 0.6, 1], [color, "#1e3a8a", "#171717"]),
        }}
      >
        {text}
      </span>
    </span>
  );
}

/** The light passing across a row once, as dub's "Ask AI" menu item: a soft band sliding left to right. */
export function Sweep({ at, color = "rgba(37,99,235,0.18)", className }: { at: number; color?: string; className?: string }) {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [at, at + 22], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: EASE });
  if (t <= 0 || t >= 1) return null;
  return (
    <span aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]", className)}>
      <span
        className="absolute inset-y-0 w-[40%] -skew-x-12"
        style={{ left: `${-40 + t * 140}%`, background: `linear-gradient(90deg, transparent, ${color}, transparent)` }}
      />
    </span>
  );
}

/**
 * A note floating beside the product — the launch film's cards that say what
 * just happened ("Sprawdzone według zasad oceniania CKE"), at phone size.
 */
export function Note({
  icon: Icon,
  tone,
  title,
  meta,
  t,
  frame,
  tilt = 0,
  phase = 0,
  className,
  style,
}: {
  icon: IconComponent;
  /** The chip's tint and glyph, as Tailwind classes. */
  tone: string;
  title: React.ReactNode;
  meta?: React.ReactNode;
  /** Arrival, 0 → 1. */
  t: number;
  frame: number;
  tilt?: number;
  phase?: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <Card
      className={cn("absolute flex items-center gap-5 px-8 py-6 text-[32px] font-medium leading-tight", className)}
      style={{
        ...style,
        opacity: Math.min(1, t * 1.6),
        transform: `translateY(${(1 - t) * 50 + bob(frame, 6, 100, phase)}px) rotate(${tilt}deg) scale(${0.9 + t * 0.1})`,
      }}
    >
      <span className={cn("grid size-[64px] shrink-0 place-items-center rounded-[18px]", tone)}>
        <Icon className="size-9" strokeWidth={2} />
      </span>
      <span>
        {title}
        {meta ? <span className="mt-1 block text-[26px] font-normal text-fog">{meta}</span> : null}
      </span>
    </Card>
  );
}

/** A meter at film size: a soft track and an eased fill. */
export function Meter({ value, fill, color, className }: { value: number; fill: number; color: string; className?: string }) {
  return (
    <span className={cn("block h-[12px] overflow-hidden rounded-full bg-paper-mist", className)}>
      <span className="block h-full rounded-full" style={{ width: `${value * fill}%`, background: color }} />
    </span>
  );
}

/** How far a scene-local frame is through a glide, eased end to end. */
export function glide(frame: number, frames: number): number {
  return interpolate(frame, [0, frames], [0, 1], { easing: EASE, extrapolateLeft: "clamp", extrapolateRight: "clamp" });
}
