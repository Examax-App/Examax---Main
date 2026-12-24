"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { cn } from "@/lib/cn";

/*
 * White specks that brighten and fade over a training's picture. The specks are dealt at random into 16 groups, each
 * drawn once as a repeating tile; a frame only paints the 16 tiles, each at its own point of the same slow wave, so a
 * bigger picture costs no more. 30 frames a second, nothing off screen, and a still field under reduced motion.
 */

const GROUPS = 16;
/** Specks along a tile's side: 48 is too many for the eye to find the repeat. */
const SIDE = 48;
/** One speck every 4px. */
const PITCH = 4;
/** A full breath, in ms. */
const BREATH = 2100;
const FRAME = 1000 / 30;

/** The groups as fills for `pen`, at the screen's own pixel density. */
function deal(pen: CanvasRenderingContext2D, density: number) {
  const step = Math.round(PITCH * density);
  const speck = Math.max(1, Math.round(density));
  const sheets = Array.from({ length: GROUPS }, () => Object.assign(document.createElement("canvas"), { width: SIDE * step, height: SIDE * step }));
  for (let index = 0; index < SIDE * SIDE; index += 1) {
    const sheet = sheets[Math.floor(Math.random() * GROUPS)].getContext("2d");
    if (!sheet) continue;
    sheet.fillStyle = "#fff";
    sheet.fillRect((index % SIDE) * step, Math.floor(index / SIDE) * step, speck, speck);
  }
  return sheets.map((sheet) => pen.createPattern(sheet, "repeat"));
}

export function TwinkleField({ className }: { className?: string }) {
  const field = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();

  useEffect(() => {
    const canvas = field.current;
    const pen = canvas?.getContext("2d");
    if (!canvas || !pen) return;
    const density = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * density;
    canvas.height = canvas.clientHeight * density;
    const groups = deal(pen, density);

    const draw = (time: number) => {
      pen.clearRect(0, 0, canvas.width, canvas.height);
      for (const [index, group] of groups.entries()) {
        if (!group) continue;
        pen.globalAlpha = 0.5 + 0.5 * Math.sin(2 * Math.PI * (time / BREATH + index / GROUPS));
        pen.fillStyle = group;
        pen.fillRect(0, 0, canvas.width, canvas.height);
      }
    };
    draw(0);
    if (still) return;

    let request = 0;
    let drawn = 0;
    const tick = (time: number) => {
      request = requestAnimationFrame(tick);
      if (time - drawn < FRAME) return;
      drawn = time;
      draw(time);
    };
    const seen = new IntersectionObserver((entries) => {
      cancelAnimationFrame(request);
      if (entries.at(-1)?.isIntersecting) request = requestAnimationFrame(tick);
    });
    seen.observe(canvas);
    return () => {
      seen.disconnect();
      cancelAnimationFrame(request);
    };
  }, [still]);

  return <canvas ref={field} aria-hidden className={cn("pointer-events-none absolute inset-0 size-full", className)} />;
}
