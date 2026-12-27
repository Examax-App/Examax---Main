"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { HeroPoster } from "@/components/hero-film/HeroPoster";
import { GLIDE_CLICK, HeroScene, OPENING, glideTo, nextPart, pointerOn } from "@/components/hero-film/HeroScene";
import type { Point } from "@/components/hero-film/pointer";
import { FPS, HEIGHT, LENGTH, POSTER_FRAME, WIDTH, type FilmTab } from "@/components/hero-film/timeline";

type Moment = {
  part: FilmTab;
  frame: number;
  /** Set until the film leaves the part it opened on: the cursor started from here. */
  origin?: Point;
  glide?: { to: FilmTab; from: Point; frame: number };
};

/** The film `by` frames later: on through the part, into the next one, or along a visitor's glide. */
function later(now: Moment, by: number): Moment {
  if (now.glide) {
    const frame = now.glide.frame + by;
    if (frame >= GLIDE_CLICK) return { part: now.glide.to, frame: frame - GLIDE_CLICK };
    return { ...now, glide: { ...now.glide, frame } };
  }
  const frame = now.frame + by;
  if (frame >= LENGTH[now.part]) return { part: nextPart(now.part), frame: frame - LENGTH[now.part] };
  return { ...now, frame };
}

/** Milliseconds between two drawn frames, a little under 1/60 s so a 60 Hz screen never skips one. */
const STEP = 1000 / 60 - 3;
/** After a stall the film goes on from where it was instead of leaping ahead. */
const LONGEST_STEP = 100;

/**
 * The hero film, running: one clock, one window. It opens on the still's own
 * frame, plays while it is on screen, and holds its frame while it isn't.
 * `onPart` reports the sidebar click that opens the next part; a `tab` picked
 * by the visitor sends the cursor to that row.
 */
export function FilmStage({ opening, tab, onPart }: { opening: FilmTab; tab: FilmTab; onPart: (part: FilmTab) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const [moment, setMoment] = useState<Moment>({ part: opening, frame: POSTER_FRAME[opening], origin: OPENING });
  const now = useRef(moment);
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const node = stage.current!;
    const fit = () => setScale(node.clientWidth / WIDTH);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const { part, frame, origin, glide } = now.current;
    if (tab === (glide?.to ?? part)) return;
    const from = glide ? glideTo(glide.to, glide.from, glide.frame) : pointerOn(part, frame, origin);
    now.current = { part, frame, origin, glide: { to: tab, from, frame: 0 } };
  }, [tab]);

  useEffect(() => {
    let request = 0;
    let last = 0;
    const tick = (time: number) => {
      request = requestAnimationFrame(tick);
      if (!last) last = time;
      const passed = time - last;
      if (passed < STEP) return;
      last = time;
      const before = now.current;
      now.current = later(before, (Math.min(passed, LONGEST_STEP) / 1000) * FPS);
      setMoment(now.current);
      if (now.current.part !== before.part && !before.glide) onPart(now.current.part);
    };
    const play = () => {
      if (!request) request = requestAnimationFrame(tick);
    };
    const pause = () => {
      cancelAnimationFrame(request);
      request = last = 0;
    };
    const observer = new IntersectionObserver(([entry]) => (entry.isIntersecting ? play() : pause()), { threshold: 0.15 });
    observer.observe(stage.current!);
    return () => {
      observer.disconnect();
      pause();
    };
  }, [onPart]);

  return (
    <div ref={stage} className="relative h-full w-full overflow-hidden">
      {scale ? (
        <div className="absolute left-0 top-0 origin-top-left" style={{ width: WIDTH, height: HEIGHT, transform: `scale(${scale})` }}>
          <HeroScene {...moment} />
        </div>
      ) : (
        <HeroPoster tab={opening} />
      )}
    </div>
  );
}
