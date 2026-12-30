"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import createGlobe from "cobe";
import { cn } from "@/lib/cn";
import { type StudentKey } from "@/components/tutors/data";
import { GlobePicture } from "@/components/tutors/GlobePicture";
import { Face, fitCanvas, hasGraphics, Marta, useFrames } from "@/components/tutors/kit";

type Place = [number, number];
const MARTA: Place = [52.2, 21];
/** Where the four join from. */
const JOINING: { who: StudentKey; at: Place }[] = [
  { who: "kacper", at: [64.15, -21.94] },
  { who: "maja", at: [69.65, 18.96] },
  { who: "szymon", at: [38.72, -9.14] },
  { who: "zuzanna", at: [37.98, 23.73] },
];

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const FACING = 1.5 * Math.PI - rad(11);
const TILT = rad(36);
const SCALE = 1.6;
/** The globe's radius in cobe's own units, and how high an arc rises over it. */
const RADIUS = 0.8;
const RISE = 0.28;
const SWAY = rad(7);
/** One arc takes 900 ms and the next starts 700 ms after; then all rest and it starts over. */
const GAP = 1_100;
const GROW = 900;
const CYCLE = 11_000;
/** Where the clock starts and where the still picture was taken. */
const REST = CYCLE * 0.55;

type Vector = [number, number, number];
const onSphere = ([latitude, longitude]: Place, radius: number): Vector => {
  const a = rad(longitude) - Math.PI;
  const c = Math.cos(rad(latitude));
  return [-c * Math.cos(a) * radius, Math.sin(rad(latitude)) * radius, c * Math.sin(a) * radius];
};
/** The same turn cobe gives its own points, so what is drawn over it stays in place. Answers in parts of the box. */
const project = ([x, y, z]: Vector, phi: number) => {
  const [ct, st, cp, sp] = [Math.cos(TILT), Math.sin(TILT), Math.cos(phi), Math.sin(phi)];
  const across = cp * x + sp * z;
  const up = sp * st * x + ct * y - cp * st * z;
  return { x: (across * SCALE + 1) / 2, y: (1 - up * SCALE) / 2 + DROP, front: -sp * ct * x + st * y + cp * ct * z > 0 };
};
/** How far the globe hangs below the middle of its box, in parts of the box. */
const DROP = 0.18;
const ease = (t: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);

/**
 * The dotted globe with Poland in front: arcs grow from where students are to
 * Marta, one after another. The arcs are drawn on a canvas over the globe with
 * its own projection (cobe can't grow an arc). Standing still, all four are there.
 */
export function Globe({ running, fast = false, joined, className }: { running: boolean; fast?: boolean; /** How many have joined, instead of all four in a loop. */ joined?: number; className?: string }) {
  const surface = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const people = useRef<(HTMLSpanElement | null)[]>([]);
  const globe = useRef<ReturnType<typeof createGlobe> | null>(null);
  const told = useRef(0);
  const clock = useRef(REST);
  /** When each one joined, on the globe's clock, if `joined` counts them. */
  const since = useRef<number[]>([]);
  const [ready, setReady] = useState(false);
  /* No graphics chip: the still picture is under the arcs, and only they move. */
  const [flat, setFlat] = useState(false);

  const draw = useCallback(() => {
    const canvas = over.current;
    if (!canvas) return;
    const phi = FACING + Math.sin(((globe.current ? clock.current : REST) / CYCLE) * Math.PI * 2) * SWAY;
    const { context, width, height } = fitCanvas(canvas);
    if (!context || !width) return;
    /* Its size only when that changed (an opening dialog has none yet when the globe is made): cobe clears its canvas each time it is told. */
    globe.current?.update(width === told.current ? { phi } : { phi, width, height, offset: [0, (2 * DROP * width) / SCALE] });
    told.current = width;
    const now = clock.current % CYCLE;
    const counted = joined !== undefined;
    const leaving = counted ? 1 : 1 - ease((now - (CYCLE - 700)) / 600);
    if (counted) {
      since.current.length = Math.min(since.current.length, joined);
      while (since.current.length < joined) since.current.push(clock.current - (since.current.length || !running ? 0 : GROW));
    }
    const end = onSphere(MARTA, RADIUS);
    context.lineWidth = 1.5;
    context.lineCap = "round";
    JOINING.forEach(({ at }, index) => {
      const begun = !counted ? now - 400 - index * GAP : index >= joined ? -1e4 : running ? clock.current - since.current[index] : GROW;
      const grown = ease(begun / GROW);
      const start = onSphere(at, RADIUS);
      const middle = start.map((value, axis) => value + end[axis]) as Vector;
      const length = Math.hypot(...middle);
      const top = middle.map((value) => (value / length) * (RADIUS + RISE)) as Vector;
      context.strokeStyle = `rgb(37 99 235 / ${0.9 * leaving})`;
      context.beginPath();
      for (let step = 0; step <= 28 * grown; step++) {
        const t = step / 28;
        const point = start.map((value, axis) => (1 - t) ** 2 * value + 2 * (1 - t) * t * top[axis] + t * t * end[axis]) as Vector;
        const seen = project(point, phi);
        if (step) context.lineTo(seen.x * width, seen.y * height);
        else context.moveTo(seen.x * width, seen.y * height);
      }
      if (grown > 0) context.stroke();
      const photo = people.current[index];
      if (photo) {
        const seen = project(start, phi);
        const shown = ease((begun + 260) / 360) * leaving;
        photo.style.transform = `translate(${seen.x * width}px, ${seen.y * height}px) translate(-50%, -50%) scale(${0.6 + 0.4 * shown})`;
        photo.style.opacity = String(shown);
      }
    });
    const home = people.current[JOINING.length];
    const seen = project(end, phi);
    if (home) home.style.transform = `translate(${seen.x * width}px, ${seen.y * height}px) translate(-50%, -50%)`;
  }, [joined, running]);
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });

  useEffect(() => {
    const canvas = surface.current;
    if (!canvas) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const side = canvas.clientWidth;
    try {
      if (hasGraphics()) globe.current = createGlobe(canvas, {
        devicePixelRatio: ratio,
        width: side,
        height: side,
        phi: FACING,
        theta: TILT,
        scale: SCALE,
        /* cobe scales the offset too: this is DROP of the box, whatever SCALE is. */
        offset: [0, (2 * DROP * side) / SCALE],
        dark: 0,
        diffuse: 1.2,
        mapSamples: 26_000,
        mapBrightness: 1.5,
        baseColor: [0.97, 0.98, 1],
        markerColor: [0.145, 0.388, 0.922],
        glowColor: [0.93, 0.95, 1],
        markers: [],
      });
    } catch {
      /* The picture stays. */
    }
    latest.current();
    const shown = requestAnimationFrame(() => {
      setFlat(!globe.current);
      setReady(true);
    });
    return () => {
      cancelAnimationFrame(shown);
      globe.current?.destroy();
      globe.current = null;
      told.current = 0;
    };
  }, []);

  useEffect(() => {
    const canvas = over.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => latest.current());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  /* Standing still, a newcomer is simply there. Again a little later, as cobe loads its map after the first drawing. */
  useEffect(() => {
    if (running) return;
    draw();
    const again = [100, 400, 1500].map((wait) => window.setTimeout(draw, wait));
    return () => again.forEach((timer) => window.clearTimeout(timer));
  }, [running, draw]);

  useFrames(running, (passed) => {
    clock.current += passed * (fast ? 2 : 1);
    draw();
  });

  return (
    <div className={cn("relative aspect-square transition-opacity duration-500 motion-reduce:transition-none", ready ? "opacity-100" : "opacity-0", className)}>
      {flat ? <GlobePicture className="absolute inset-0" /> : null}
      <canvas ref={surface} className="absolute inset-0 size-full" />
      <canvas ref={over} className="absolute inset-0 size-full" />
      {JOINING.map(({ who }, index) => (
        <span
          key={who}
          ref={(node) => {
            people.current[index] = node;
          }}
          className="absolute left-0 top-0 rounded-full bg-white p-0.5 shadow-sm"
        >
          <Face who={who} size={26} className="block" />
        </span>
      ))}
      <span
        ref={(node) => {
          people.current[JOINING.length] = node;
        }}
        className="absolute left-0 top-0 rounded-full bg-white p-0.5 shadow-sm"
      >
        <Marta size={30} />
      </span>
    </div>
  );
}
