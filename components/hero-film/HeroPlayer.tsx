"use client";

import { useEffect, useState } from "react";
import { FilmStage } from "@/components/hero-film/FilmStage";
import { HeroPoster } from "@/components/hero-film/HeroPoster";
import type { FilmTab } from "@/components/hero-film/timeline";
import { useReducedMotion } from "@/lib/hooks";

/**
 * The hero's film. Its opening frame is on the page from the server; the film
 * itself starts once the visitor first moves, touches, scrolls or types (or
 * after a few seconds of stillness), so the page's first moments stay free.
 * It then runs from that same frame. prefers-reduced-motion keeps the still.
 */
const ARM_EVENTS = ["pointermove", "pointerdown", "touchstart", "keydown", "scroll", "wheel"] as const;
/** If the visitor does nothing at all, the film starts on its own after this. */
const ARM_FALLBACK_MS = 8000;

/** True once the visitor has interacted with the page, or after the fallback. */
function useArmed() {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (armed) return;
    const arm = () => setArmed(true);
    const timer = window.setTimeout(arm, ARM_FALLBACK_MS);
    for (const type of ARM_EVENTS) window.addEventListener(type, arm, { once: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const type of ARM_EVENTS) window.removeEventListener(type, arm);
    };
  }, [armed]);
  return armed;
}

export function HeroPlayer({ tab, onPart }: { tab: FilmTab; onPart: (part: FilmTab) => void }) {
  const reducedMotion = useReducedMotion();
  const armed = useArmed();
  // The film opens on the tab the page opened with, whichever is picked since.
  const [opening] = useState(tab);
  return (
    // The film is a picture, not a page: nothing in it can be hovered, clicked
    // or selected, so the pointer passes straight through it.
    <div inert className="pointer-events-none h-full w-full select-none overflow-hidden">
      {reducedMotion || !armed ? <HeroPoster tab={reducedMotion ? tab : opening} /> : <FilmStage opening={opening} tab={tab} onPart={onPart} />}
    </div>
  );
}
