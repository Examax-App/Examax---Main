import type { Point, Target } from "@/components/hero-film/pointer";

/** One part of the hero film: a page of the app, and what the cursor does on it. */
export type FilmPart = {
  /** The sidebar row that opens this part. */
  row: string;
  /** The row lit on a frame. */
  active: (frame: number) => string;
  /** What fills the main panel. */
  Page: (props: { frame: number; pointer: Point }) => React.ReactNode;
  /** The page header's own button. */
  Action?: (props: { frame: number }) => React.ReactNode;
  /** A sheet over the window; `closing` runs 0 → 1 when a visitor leaves it open. */
  Overlay?: (props: { frame: number; closing: number }) => React.ReactNode;
  /** The cursor's script. The click that leaves for the next part is added to it. */
  targets: Target[];
};
