"use client";

import { useInView } from "@/lib/hooks";
import { cn } from "@/lib/cn";

/**
 * A row that travels slowly and without end: two identical runs, each moving
 * its own width. It rests under the pointer, off screen, and for a visitor who
 * asks for less motion.
 */
export function Marquee({ seconds, back = false, className, children }: { seconds: number; back?: boolean; className?: string; children: React.ReactNode }) {
  const { ref, inView } = useInView<HTMLDivElement>(0);
  const run = "flex shrink-0 gap-4 pr-4 motion-safe:animate-infinite-scroll group-hover:[animation-play-state:paused]";
  const style = { "--scroll-duration": `${seconds}s`, animationDirection: back ? "reverse" : undefined, animationPlayState: inView ? undefined : "paused" } as React.CSSProperties;
  return (
    <div ref={ref} className={cn("group flex overflow-hidden", className)}>
      <div className={run} style={style}>
        {children}
      </div>
      <div className={run} style={style}>
        {children}
      </div>
    </div>
  );
}
