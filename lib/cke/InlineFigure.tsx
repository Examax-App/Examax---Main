"use client";

import { useEffect, useState } from "react";
import { checkFigureSvg } from "@/lib/cke/svg";
import { cn } from "@/lib/cn";

/*
 * A redrawn CKE figure in the page's theme. The stored SVG is drawn in the
 * light palette (scripts/cke/draw.ts) — the reference the crop comparison and
 * pnpm cke:verify score against — so on the page it is drawn inline, its
 * palette mapped to the dashboard's tokens with a dark twin for each:
 *
 *   ink #171717     → the text colour (charcoal, which flips)
 *   white #ffffff   → the frame's own surface (label halos knock lines out on it)
 *   greys, blues    → the pairs below, as the sample bank's graph uses them
 *
 * The file is checked against the same allowlist as at import before it is
 * inserted (static shapes only: no scripts, links, styles or text nodes), and
 * anything that fails is shown as a plain image instead. Photos (WebP) are
 * never inlined.
 */

const PALETTE: Record<string, string> = {
  "#171717": "var(--color-charcoal)",
  "#ffffff": "var(--fig-paper)",
  "#d4d4d4": "var(--fig-grid)",
  "#737373": "var(--fig-muted)",
  "#e5e5e5": "var(--fig-tint2)",
  "#2563eb": "var(--fig-accent)",
  "#dbeaff": "var(--fig-tint)",
  "#eff6ff": "var(--fig-tint-soft)",
  "#bfdbfe": "var(--fig-tint-mid)",
  "#93c5fd": "var(--fig-tint-strong)",
};

/** The palette's light values and their dark twins, set on the figure's frame. */
export const FIGURE_THEME =
  "[--fig-paper:#ffffff] [--fig-grid:#d4d4d4] [--fig-muted:#737373] [--fig-tint2:#e5e5e5] [--fig-accent:#2563eb] [--fig-tint:#dbeaff] [--fig-tint-soft:#eff6ff] [--fig-tint-mid:#bfdbfe] [--fig-tint-strong:#93c5fd] " +
  "[html[data-dashboard-theme=dark]_&]:[--fig-paper:#161616] [html[data-dashboard-theme=dark]_&]:[--fig-grid:#404040] [html[data-dashboard-theme=dark]_&]:[--fig-muted:#a3a3a3] [html[data-dashboard-theme=dark]_&]:[--fig-tint2:#2a2a2a] [html[data-dashboard-theme=dark]_&]:[--fig-accent:#60a5fa] [html[data-dashboard-theme=dark]_&]:[--fig-tint:rgb(37_99_235/0.30)] [html[data-dashboard-theme=dark]_&]:[--fig-tint-soft:rgb(37_99_235/0.16)] [html[data-dashboard-theme=dark]_&]:[--fig-tint-mid:rgb(59_130_246/0.42)] [html[data-dashboard-theme=dark]_&]:[--fig-tint-strong:rgb(96_165_250/0.60)]";

/**
 * A task's figure is a still picture (2026-11-16): it can't be selected,
 * dragged (no macOS drag ghost of an image or of an SVG as a selection) or
 * long-pressed into iOS's preview. Set on the frame, which takes the drag
 * itself; pointer events stay on, so nothing falls through to the text.
 */
export const STILL_FIGURE = "select-none [-webkit-user-drag:none] [-webkit-touch-callout:none]";

/** The frame's drag handler: no drag starts from a figure. */
export function stopDrag(event: React.DragEvent) {
  event.preventDefault();
}

const LOADED = new Map<string, Promise<string | null>>();

/** The SVG at `url`, checked and with its palette mapped; null for anything that isn't a clean SVG. */
function themed(url: string) {
  let pending = LOADED.get(url);
  if (!pending) {
    pending = fetch(url)
      .then(async (response) => {
        if (!response.ok || !response.headers.get("content-type")?.includes("image/svg+xml")) return null;
        const source = await response.text();
        checkFigureSvg(source);
        return source
          .replace(/(fill|stroke)="(#[0-9a-fA-F]{6})"/g, (match, attribute: string, hex: string) => (PALETTE[hex.toLowerCase()] ? `${attribute}="${PALETTE[hex.toLowerCase()]}"` : match))
          // The root's own size goes: the viewBox keeps the shape and the frame sets the printed width.
          .replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(width|height)="[^"]*"/g, ""));
      })
      .catch(() => null);
    LOADED.set(url, pending);
  }
  return pending;
}

/** A figure at its printed width: inline and themed when it is a redrawn SVG, an image otherwise. */
export function InlineFigure({ url, alt, width, height, className }: { url: string; alt: string; width: number; height: number; className?: string }) {
  const [svg, setSvg] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void themed(url).then((value) => live && setSvg(value));
    return () => {
      live = false;
    };
  }, [url]);
  if (svg)
    return <span role="img" aria-label={alt} className={cn("block h-auto max-w-full text-charcoal [&_svg]:block [&_svg]:h-auto [&_svg]:w-full", STILL_FIGURE, className)} style={{ width, aspectRatio: `${width} / ${height}` }} onDragStart={stopDrag} dangerouslySetInnerHTML={{ __html: svg }} />;
  // Still loading: the space it will take. A photo or a failed check: the file as an image.
  if (svg === undefined) return <span aria-hidden className={cn("block max-w-full", STILL_FIGURE, className)} style={{ width, aspectRatio: `${width} / ${height}` }} />;
  // eslint-disable-next-line @next/next/no-img-element -- a same-origin dev route with its own size; next/image adds nothing here
  return <img src={url} alt={alt} width={width} height={height} draggable={false} className={cn("block h-auto max-w-full", STILL_FIGURE, className)} style={{ width }} onDragStart={stopDrag} />;
}
