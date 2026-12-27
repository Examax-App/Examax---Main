/**
 * The hero film's timing.
 *
 * One continuous film in three parts, one per tab, in the tabs' order and
 * round again. A part ends on the click that opens the next one, so the
 * window is never cleared or drawn again.
 *
 * Every beat inside a part is written in seconds and converted with `s()`, so
 * the storyboard reads as a script.
 */
/** The script's frames a second. The player draws the moments between them too. */
export const FPS = 30;

/** Composition pixel size. The player scales this to the container. */
export const WIDTH = 1200;
export const HEIGHT = 640;

/**
 * How much slower than the script the film plays. Every beat, part length and
 * poster frame goes through `s()`, so the whole film's pace is this one number
 * — raised from 1 so each click reads before the next one lands.
 */
export const PACE = 1.2;

/** Script seconds → frames, at the film's pace. */
export const s = (seconds: number) => Math.round(seconds * PACE * FPS);

export type FilmTab = "practice" | "roadmap" | "progress";

/** The parts in the order they play. */
export const ORDER: FilmTab[] = ["practice", "roadmap", "progress"];

/** Each part's length in frames, which is also the frame of the click that ends it. */
export const LENGTH: Record<FilmTab, number> = {
  practice: s(11),
  roadmap: s(9.3),
  progress: s(11.5),
};

/**
 * The frame each tab's still (the poster, and what reduced motion shows)
 * rests on: the first page fully arrived, before the cursor moves.
 */
export const POSTER_FRAME: Record<FilmTab, number> = {
  roadmap: s(2.0),
  practice: s(1.8),
  progress: s(2.2),
};
