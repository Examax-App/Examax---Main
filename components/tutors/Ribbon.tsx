"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { Ribbon as RibbonDrawing } from "@/components/tutors/ribbon-gl";
import { RIBBON } from "@/components/tutors/ribbon-shape";
import { useFrames, useStill, useTurn } from "@/components/tutors/kit";

/** One slow sway there and back. */
const CYCLE_MS = 18_000;
/** How far the pointer pulls it, in px, and how slowly it follows. */
const LEAN = 12;
const FOLLOW_MS = 600;
/** How it finds out that a graphics chip can't keep up: the middle one of 24 frames took over 36 ms (a phone that saves power draws one every 33). */
const FRAMES = 24;
const TOO_SLOW_MS = 36;

/**
 * The satin ribbon behind the hero's right side. The still picture is in
 * the page from the first paint; the moving one loads when the browser is
 * idle, starts from the same shape and takes its place. Without WebGL and with
 * reduced motion the still one stays. On a slow graphics chip it gets less sharp
 * first, and if that doesn't help, the still picture comes back.
 */
export function Ribbon({ className }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<RibbonDrawing | null>(null);
  const clock = useRef(0);
  const lean = useRef({ now: 0, to: 0 });
  const sharpness = useRef(2);
  const took = useRef<number[]>([]);
  const [ready, setReady] = useState(false);
  const still = useStill();
  const turn = useTurn(box);

  useEffect(() => {
    if (still) return;
    let gone = false;
    const start = async () => {
      const { createRibbon } = await import("@/components/tutors/ribbon-gl");
      if (gone || !canvas.current) return;
      drawing.current ??= createRibbon(canvas.current);
      if (!drawing.current) return;
      drawing.current.draw(RIBBON.sway, 0, sharpness.current);
      setReady(true);
    };
    const idle = window.requestIdleCallback ? window.requestIdleCallback(start, { timeout: 1500 }) : window.setTimeout(start, 400);
    const pull = (event: PointerEvent) => {
      if (event.pointerType === "mouse") lean.current.to = (event.clientX / window.innerWidth - 0.5) * 2 * LEAN;
    };
    window.addEventListener("pointermove", pull, { passive: true });
    return () => {
      gone = true;
      if (window.cancelIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      window.removeEventListener("pointermove", pull);
      setReady(false);
    };
  }, [still]);

  useFrames(ready && turn, (passed) => {
    clock.current = (clock.current + passed) % CYCLE_MS;
    lean.current.now += (lean.current.to - lean.current.now) * (1 - Math.exp((-3 * passed) / FOLLOW_MS));
    drawing.current?.draw(RIBBON.sway + RIBBON.swing * Math.sin((clock.current / CYCLE_MS) * Math.PI * 2), lean.current.now, sharpness.current);
    if (took.current.push(passed) < FRAMES) return;
    const middle = took.current.sort((a, b) => a - b)[FRAMES / 2];
    took.current = [];
    if (middle < TOO_SLOW_MS) return;
    if (sharpness.current > 1 && window.devicePixelRatio > 1) sharpness.current = 1;
    else setReady(false);
  });

  return (
    <div ref={box} aria-hidden data-ribbon={ready ? "live" : "still"} className={cn("pointer-events-none", className)}>
      <picture>
        <source media="(max-width: 639px)" srcSet="/tutors/ribbon-phone.avif 1x, /tutors/ribbon-phone-2x.avif 2x" />
        <source media="(max-width: 1023px)" srcSet="/tutors/ribbon-tablet.avif 1x, /tutors/ribbon-tablet-2x.avif 2x" />
        <img src="/tutors/ribbon-wide.avif" srcSet="/tutors/ribbon-wide.avif 1x, /tutors/ribbon-wide-2x.avif 2x" alt="" width={900} height={760} fetchPriority="low" className={cn("absolute inset-0 size-full transition-opacity duration-500", ready && "opacity-0")} />
      </picture>
      <canvas ref={canvas} className={cn("absolute inset-0 size-full transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")} />
    </div>
  );
}
