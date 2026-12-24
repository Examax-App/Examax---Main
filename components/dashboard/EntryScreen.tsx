"use client";

import { useEffect, useRef, useState } from "react";
import { BRAND_MARK_PATHS } from "@/components/ui/BrandMark";

/** The slabs bottom up: --i 0 is the bottom one (the mark's last path). */
const SLABS = BRAND_MARK_PATHS.map((d, index) => ({ d, i: BRAND_MARK_PATHS.length - 1 - index }));

/**
 * The one screen a full-page arrival in the dashboard shows before its content (E4, 1 Dec 2026): the page's own
 * background and the Examax mark, nothing that looks like the dashboard yet. Unseen for 200 ms (a fast arrival shows
 * nothing at all), then the mark's slabs stack up with a spring and, while it still waits, a slow wave runs through them
 * (globals.css, entry-*; under reduced motion they only fade in). The onboarding's loading screen, the shell's first
 * hydrate and its first /me read all use it, so an arrival paints it once at most. `slow` stretches it for review.
 *
 * One arrival, even across two screens (POL 7, 16 Dec 2026): a pending account that types /dashboard gets the shell's
 * screen while the layout streams, then the onboarding's own (onboarding/loading.tsx) once the page's redirect lands.
 * A screen mounted while another is on screen (or has just gone) carries on from the same moment of the animation,
 * instead of hiding for 200 ms and stacking the slabs again.
 */
/** When the screen on view began animating, on the document's timeline; null once none is shown. */
let arrivalStartedAt: number | null = null;
let shownScreens = 0;
let lastGoneAt = -Infinity;
/** The mark's unseen start (the slabs' first delay in globals.css), skipped by a screen that answers a click. */
const HIDDEN_MS = 200;
/** A screen that follows within this of the last one leaving continues it (one commit swaps them). */
const HANDOVER_MS = 150;

const timelineNow = () => Number(document.timeline.currentTime ?? performance.now());

/** How far into the arrival a new screen starts: the one before it's, when it's still on view; null for a fresh arrival. */
function arrivalElapsed() {
  if (typeof document === "undefined" || arrivalStartedAt === null) return null;
  const now = timelineNow();
  return shownScreens > 0 || now - lastGoneAt < HANDOVER_MS ? Math.max(0, now - arrivalStartedAt) : null;
}

export function EntryScreen({ slow = 1, theme = "light", atOnce = false }: { slow?: number; /** It answers a click (the site's "Przejdź do panelu"): the mark starts with no 200 ms wait. */ atOnce?: boolean; /** Before hydration the html carries no theme yet: the screen draws its own (the examax-theme cookie). */ theme?: "light" | "dark" | "system" }) {
  const mark = useRef<SVGSVGElement>(null);
  // Read once, on the screen's first render; on the server and at hydration there's no earlier screen, so it matches.
  const [{ elapsed, first }] = useState(() => {
    const carried = arrivalElapsed();
    return { elapsed: carried ?? (atOnce ? HIDDEN_MS : null), first: carried === null };
  });
  useEffect(() => {
    shownScreens += 1;
    if (first) {
      const animation = mark.current?.querySelector("path")?.getAnimations()[0];
      arrivalStartedAt = timelineNow() - Number(animation?.currentTime ?? 0) - (elapsed ?? 0);
    }
    return () => {
      shownScreens -= 1;
      if (!shownScreens) lastGoneAt = timelineNow();
    };
  }, [elapsed, first]);
  // Both animations (and the reduced-motion fade, which takes the first delay) moved back by the time already shown.
  const delays = (i: number) => (elapsed === null ? undefined : `calc((200ms + ${i} * 90ms) * var(--entry-speed) - ${Math.round(elapsed)}ms), calc((840ms + ${i} * 70ms) * var(--entry-speed) - ${Math.round(elapsed)}ms)`);
  return (
    <div role="status" aria-label="Wczytywanie" className={`entry-screen fixed inset-0 z-[1] grid place-items-center ${theme === "dark" ? "bg-[#111111] text-[#ededed]" : theme === "system" ? "entry-system bg-white text-charcoal" : "bg-white text-charcoal"}`} style={slow !== 1 ? ({ "--entry-speed": slow } as React.CSSProperties) : undefined}>
      <svg ref={mark} viewBox="0 0 224 202" fill="currentColor" aria-hidden className="h-9 w-auto shrink-0 overflow-visible">
        {SLABS.map(({ d, i }) => (
          <path key={d} d={d} className="entry-slab" style={{ "--i": i, animationDelay: delays(i) } as React.CSSProperties} />
        ))}
      </svg>
    </div>
  );
}
