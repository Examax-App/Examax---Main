"use client";

import { useEffect, useRef } from "react";
import { Blueprint } from "@/components/brand/Blueprint";

/** Centred by margins, half its width and half its height, because the animations own `transform`. */
const LOGO = "absolute left-1/2 top-1/2 -ml-[43%] -mt-[8.65%] w-[86%] overflow-visible lg:-ml-[36%] lg:-mt-[7.24%] lg:w-[72%]";
const BATCHES = 6;

/** The colours inside the beam, side by side and running into each other; one tile, 1120px, repeats without a seam. */
const COLOURS = "repeating-linear-gradient(90deg, rgb(66,108,226) 0, rgb(128,82,224) 280px, rgb(206,68,98) 560px, rgb(52,140,88) 840px, rgb(66,108,226) 1120px)";

/** How dark it is at each angle from the beam's middle, on a bell curve, so its sides have no edge. */
const HALF = 39;
const SIDES = Array.from({ length: 25 }, (_, index) => {
  const off = (index / 24) * 2 - 1;
  const light = Math.max(0, (Math.exp(-3.6 * off * off) - Math.exp(-3.6)) / (1 - Math.exp(-3.6)));
  return `rgba(0,0,0,${(1 - light).toFixed(3)}) ${(180 + off * HALF).toFixed(1)}deg`;
}).join(",");
const SHADE = `linear-gradient(rgba(0,0,0,0.62) 28%, rgba(0,0,0,0.34) 42%, transparent 56%, rgba(0,0,0,0.1) 68%, rgba(0,0,0,0.4) 78%, rgba(0,0,0,0.8) 87%, black 95%), conic-gradient(at 50% 0, black 0deg, ${SIDES}, black 360deg)`;

/**
 * The picture over /brand's heading, each layer moved by its own CSS animation (globals.css, "The opening of /brand"),
 * so it starts with the first paint and needs no script. The script only stops the light while it is out of view.
 */
export function HeroArt() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => element.toggleAttribute("data-paused", !entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={root} aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[340px] overflow-hidden sm:h-[560px] lg:h-[720px]">
      {/* The light: one beam from above the top edge. It sways from there, and the colours slide through it. Its shape is
          darkness laid over them, not a mask, which would be drawn again for every frame. */}
      <div className="brand-glow absolute left-1/2 top-0 -ml-[900px] h-[720px] w-[1800px] origin-top scale-x-[0.4] scale-y-[0.48] sm:scale-x-[0.7] sm:scale-y-[0.78] lg:scale-100">
        <div className="brand-sway absolute inset-x-0 -top-[300px] h-[1080px] origin-top overflow-hidden">
          <div className="absolute inset-0 -skew-x-[24deg]">
            <div className="brand-slide absolute inset-y-0 -left-[1400px] w-[4000px]" style={{ backgroundImage: COLOURS }} />
          </div>
          <div className="absolute inset-0" style={{ backgroundImage: SHADE }} />
        </div>
      </div>

      <div className="absolute inset-0 mx-auto max-w-[1360px] [mask-image:linear-gradient(transparent,black_30%,black_70%,transparent)] sm:[mask-image:radial-gradient(closest-side,black_55%,transparent)]">
        <Blueprint part="grid" className={`brand-grid ${LOGO}`} />
        <Blueprint part="across" className={`brand-across ${LOGO}`} />
        <Blueprint part="down" className={`brand-down ${LOGO}`} />
        <Blueprint part="shapes" className={`brand-rise ${LOGO}`} />
        {Array.from({ length: BATCHES }, (_, index) => (
          <Blueprint key={index} part="points" batch={[index, BATCHES]} className={`brand-point ${LOGO}`} style={{ animationDelay: `${1.7 + index * 0.13}s` }} />
        ))}
      </div>
    </div>
  );
}
