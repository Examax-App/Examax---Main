import { appNav } from "@/components/hero-film/demoData";
import { Shell, navPoint } from "@/components/hero-film/kit";
import { PARTS } from "@/components/hero-film/loops";
import { ramp } from "@/components/hero-film/motion";
import { Pointer, along, planMoves, pointAt, pressAt, type Point } from "@/components/hero-film/pointer";
import { FPS, LENGTH, ORDER, type FilmTab } from "@/components/hero-film/timeline";

const NAV = appNav();
/** The film's sidebar carries no count: it would have to jump back each round. */
const FILM_NAV = NAV.map((group) => ({ ...group, items: group.items.map(({ label, icon }) => ({ label, icon })) }));

/** Where the cursor waits when the film opens. */
export const OPENING: Point = { x: 760, y: 430 };

/** A visitor's tab: frames from their click to the cursor's click on that row. */
export const GLIDE_CLICK = 15;
const GLIDE_TRAVEL = 11;

export const rowOf = (part: FilmTab) => navPoint(NAV, PARTS[part].row);
export const nextPart = (part: FilmTab) => ORDER[(ORDER.indexOf(part) + 1) % ORDER.length];

const script = (part: FilmTab) => [...PARTS[part].targets, { at: LENGTH[part], ...rowOf(nextPart(part)), click: true }];
const planned = Object.fromEntries(ORDER.map((part) => [part, planMoves(rowOf(part), script(part), FPS)])) as Record<FilmTab, ReturnType<typeof planMoves>>;
// The click that opened the part is still being let go on its first frames.
const clicks = Object.fromEntries(ORDER.map((part) => [part, [0, ...script(part).filter((target) => target.click).map((target) => target.at)]])) as Record<FilmTab, number[]>;

/** The cursor on a part's frame, from the row that opened the part, or from `origin` when the film has just begun. */
export function pointerOn(part: FilmTab, frame: number, origin?: Point): Point {
  if (origin) return pointAt(origin, planMoves(origin, script(part), FPS), frame);
  return pointAt(rowOf(part), planned[part], frame);
}

/** The cursor on its way to the row a visitor picked, `frame` frames after they did. */
export function glideTo(part: FilmTab, from: Point, frame: number): Point {
  const to = rowOf(part);
  return along({ from, to, bend: Math.hypot(to.x - from.x, to.y - from.y) < 60 ? 0 : 0.28 }, frame / GLIDE_TRAVEL);
}

/**
 * One frame of the hero film. The window, rail, sidebar and cursor are the
 * same elements all the way through; a click changes only the lit row and
 * what is in the main panel.
 */
export function HeroScene({
  part,
  frame,
  origin,
  glide,
  still = false,
}: {
  part: FilmTab;
  frame: number;
  origin?: Point;
  /** A visitor's tab: the page holds while the cursor goes to its row. */
  glide?: { to: FilmTab; from: Point; frame: number };
  /** A picture without the cursor, for pages that show the window on its own. */
  still?: boolean;
}) {
  const { active, Page, Action, Overlay } = PARTS[part];
  const row = active(frame);
  const pointer = glide ? glideTo(glide.to, glide.from, glide.frame) : pointerOn(part, frame, origin);
  const press = glide ? pressAt(glide.frame, [GLIDE_CLICK], FPS) : pressAt(frame, clicks[part], FPS);
  return (
    <div className="absolute inset-0">
      <Shell nav={still ? NAV : FILM_NAV} active={row} title={row} titleKey={row} headerRight={Action ? <Action frame={frame} /> : null}>
        <Page frame={frame} pointer={pointer} />
      </Shell>
      {Overlay ? <Overlay frame={frame} closing={glide ? ramp(glide.frame, 0, 8) : 0} /> : null}
      {still ? null : <Pointer {...pointer} press={press} />}
    </div>
  );
}
