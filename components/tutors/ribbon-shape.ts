/*
 * The hero's ribbon: a sheet of satin, seen from the side, that turns over
 * once on its way down. Every height `y` (0 top, 1 bottom) has a curved
 * cross-section, a shallow parabola turned by an angle; `u` runs across the
 * sheet, with fine threads along it. Where the curve is seen edge-on is the fold.
 *
 * The shape itself is in the shader (ribbon-gl.ts). public/tutors/ribbon-*.avif,
 * the still pictures that show first, are its first frame: make them again
 * when anything here or there changes.
 */
export const RIBBON = {
  width: 900,
  height: 760,
  sheet: 470,
  bend: 1.5,
  threads: 150,
  fewThreads: 80,
  /** The shape it starts from, and how far it swings to each side of it. */
  sway: 2.4,
  swing: 0.9,
};
