"use client";

import { useEffect, useState } from "react";
import { ImageOff, LoaderCircle } from "lucide-react";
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

/** A figure's drawing, ready to insert; null when the file is shown as an image (a photo, or an SVG that isn't clean). */
type Drawing = string | null;

/** Drawings already here, so a figure seen before is drawn at once; and the reads under way, so two views share one. */
const READY = new Map<string, Drawing>();
const PENDING = new Map<string, Promise<Drawing>>();

/** Waits before asking again for a figure that didn't come. */
const RETRY_MS = [1_000, 3_000];

async function read(url: string): Promise<Drawing> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`figure not read (${response.status})`);
  if (!response.headers.get("content-type")?.includes("image/svg+xml")) {
    // Read to the end, so the browser keeps the photo and the image below takes it from there.
    await response.blob();
    return null;
  }
  const source = await response.text();
  try {
    checkFigureSvg(source);
  } catch {
    return null;
  }
  return source
    .replace(/(fill|stroke)="(#[0-9a-fA-F]{6})"/g, (match, attribute: string, hex: string) => (PALETTE[hex.toLowerCase()] ? `${attribute}="${PALETTE[hex.toLowerCase()]}"` : match))
    // The root's own size goes: the viewBox keeps the shape and the frame sets the printed width.
    .replace(/<svg\b[^>]*>/, (tag) => tag.replace(/\s(width|height)="[^"]*"/g, ""));
}

/** The figure at `url`, asked for again when it doesn't come. Only an answer is kept: a lost connection is never the figure's last word. */
function load(url: string): Promise<Drawing> {
  const ready = READY.get(url);
  if (ready !== undefined) return Promise.resolve(ready);
  let pending = PENDING.get(url);
  if (!pending) {
    const attempt = (tries: number): Promise<Drawing> =>
      read(url).catch(async (error) => {
        if (tries >= RETRY_MS.length) throw error;
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS[tries]));
        return attempt(tries + 1);
      });
    pending = attempt(0)
      .then((drawing) => {
        READY.set(url, drawing);
        return drawing;
      })
      .finally(() => PENDING.delete(url));
    PENDING.set(url, pending);
  }
  return pending;
}

/** Reads figures before they are shown (the next task's), so they are there when the student arrives. */
export function warmFigures(urls: string[]) {
  for (const url of urls) void load(url).catch(() => {});
}

type Shown = { url: string; drawing?: Drawing; painted?: boolean; failed?: boolean };

/**
 * A figure at its printed width: inline and themed when it is a redrawn SVG, an image otherwise. Its space and a
 * turning circle are there from the first paint (the user, 2 Jan 2027) and stay until the drawing itself is.
 */
export function InlineFigure({ url, alt, width, height, className }: { url: string; alt: string; width: number; height: number; className?: string }) {
  const [state, setState] = useState<Shown>({ url });
  // Another figure in the same place starts from its own beginning, never from the last one's picture.
  const shown: Shown = state.url === url ? state : { url };
  const drawing = shown.drawing !== undefined ? shown.drawing : READY.get(url);
  useEffect(() => {
    let live = true;
    const ask = () =>
      load(url).then(
        (value) => live && setState((now) => (now.url === url && now.painted ? now : { url, drawing: value })),
        () => live && setState({ url, failed: true }),
      );
    void ask();
    // Back online: a figure that gave up asks again by itself.
    window.addEventListener("online", ask);
    return () => {
      live = false;
      window.removeEventListener("online", ask);
    };
  }, [url]);

  const box = cn("block max-w-full", STILL_FIGURE, className);
  const size = { width, aspectRatio: `${width} / ${height}` };
  if (drawing) return <span role="img" aria-label={alt} className={cn(box, "h-auto text-charcoal [&_svg]:block [&_svg]:h-auto [&_svg]:w-full")} style={size} onDragStart={stopDrag} dangerouslySetInnerHTML={{ __html: drawing }} />;

  const mark = Math.round(Math.max(10, Math.min(20, Math.min(width, height) * 0.5)));
  if (shown.failed)
    return (
      <span role="img" aria-label={`Nie udało się wczytać rysunku. ${alt}`} className={cn(box, "text-fog")} style={size} onDragStart={stopDrag}>
        <span aria-hidden className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs">
          <ImageOff strokeWidth={1.75} style={{ width: mark, height: mark }} />
          {width >= 160 && height >= 72 ? "Nie udało się wczytać rysunku." : null}
        </span>
      </span>
    );
  return (
    <span role="img" aria-label={alt} aria-busy={!shown.painted} className={cn(box, "relative")} style={size} onDragStart={stopDrag}>
      {drawing === null ? (
        // eslint-disable-next-line @next/next/no-img-element -- a same-origin route with its own size; next/image adds nothing here
        <img
          // Already in the browser's cache, it can be complete before React listens for its load.
          ref={(image) => {
            if (image?.complete && image.naturalWidth && !shown.painted) setState({ url, drawing: null, painted: true });
          }}
          src={url}
          alt=""
          width={width}
          height={height}
          draggable={false}
          onLoad={() => setState({ url, drawing: null, painted: true })}
          onError={() => setState({ url, failed: true })}
          className={cn("block size-full object-contain", !shown.painted && "opacity-0")}
        />
      ) : null}
      {shown.painted ? null : (
        <span aria-hidden data-figure-loading className="absolute inset-0 grid place-items-center text-fog">
          <LoaderCircle className="animate-spin motion-reduce:animate-none" style={{ width: mark, height: mark }} />
        </span>
      )}
    </span>
  );
}
