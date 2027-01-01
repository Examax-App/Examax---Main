import { Easing } from "@/components/hero-film/anim";
import { EASE } from "@/components/hero-film/motion";

/*
 * The films' cursor: where it is on a frame and how it is drawn.
 *
 * It moves like a hand. A move takes as long as its distance asks, follows
 * one gentle bend, comes to rest a moment before the click, and dips on it.
 */

export type Point = { x: number; y: number };

/** Somewhere the cursor goes. `at` is the click, or the arrival when there is none. */
export type Target = Point & {
  at: number;
  click?: boolean;
  /** Frames the move takes, for a drag that follows the content; it runs straight. */
  drag?: number;
};

type Move = { from: Point; to: Point; start: number; end: number; bend: number };

/** Seconds the cursor rests on a target before it clicks. */
const REST = 0.24;
/** A new move waits this long after the last click, so its press can be seen. */
const RELEASE = 0.1;
const TRAVEL = Easing.bezier(0.5, 0, 0.05, 1);

/** Turns a script of targets into moves, starting from `origin`. */
export function planMoves(origin: Point, targets: Target[], fps: number): Move[] {
  let from = origin;
  let free = -Infinity;
  return targets.map((to) => {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const end = to.click ? to.at - REST * fps : to.at;
    const lasts = to.drag ?? Math.min(1.1, Math.max(0.48, 0.43 + 0.00135 * distance)) * fps;
    const move = { from, to, end, start: Math.max(free, end - lasts), bend: to.drag || distance < 60 ? 0 : 0.28 };
    from = to;
    free = to.click ? to.at + RELEASE * fps : to.at;
    return move;
  });
}

/** A point on one move, `t` from 0 to 1, along a curve that leans to one side. */
export function along({ from, to, bend }: Pick<Move, "from" | "to" | "bend">, t: number): Point {
  const e = TRAVEL(Math.min(1, Math.max(0, t)));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const cx = from.x + dx / 2 + dy * bend;
  const cy = from.y + dy / 2 - dx * bend;
  const u = 1 - e;
  return { x: u * u * from.x + 2 * u * e * cx + e * e * to.x, y: u * u * from.y + 2 * u * e * cy + e * e * to.y };
}

/** Where the cursor is on `frame`. */
export function pointAt(origin: Point, moves: Move[], frame: number): Point {
  let point = origin;
  for (const move of moves) {
    if (frame < move.start) break;
    point = along(move, (frame - move.start) / Math.max(1, move.end - move.start));
  }
  return point;
}

/** The cursor's size: 1 at rest, 0.85 at the very moment of a click. */
export function pressAt(frame: number, clicks: number[], fps: number): number {
  for (const at of clicks) {
    const d = (frame - at) / fps;
    if (d > -0.09 && d <= 0) return 1 - 0.15 * (1 + d / 0.09);
    if (d > 0 && d < 0.18) return 0.85 + 0.15 * EASE(d / 0.18);
  }
  return 1;
}

const SIZE = 19;
const SHAPE = "M3.900 4.700Q3.300 3 5 3.600L16 7.700Q17.700 8.400 16 9.200L12 10.800Q11.300 11.100 11 11.800L9.300 15.800Q8.500 17.400 7.900 15.700Z";

/** A black arrowhead with round corners and a white edge, on a small soft shadow. `size` is for a film shown smaller than the hero's. */
export function Pointer({ x, y, press = 1, opacity, size = SIZE }: Point & { press?: number; opacity?: number; size?: number }) {
  /** The tip's place in the drawing, in pixels. */
  const tip = (3.75 / 20) * size;
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      data-pointer
      className="pointer-events-none absolute left-0 top-0 z-50"
      style={{
        transform: `translate(${x - tip}px, ${y - tip}px) scale(${press})`,
        transformOrigin: `${tip}px ${tip}px`,
        opacity,
        filter: "drop-shadow(0 3px 5px rgba(0,0,0,0.16)) drop-shadow(0 1px 1px rgba(0,0,0,0.1))",
      }}
    >
      <path d={SHAPE} fill="none" stroke="#fff" strokeWidth="3.2" strokeLinejoin="round" />
      <path d={SHAPE} fill="#0a0a0a" stroke="#0a0a0a" strokeWidth="0.8" strokeLinejoin="round" />
    </svg>
  );
}
