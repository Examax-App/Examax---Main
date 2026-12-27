"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

const POLAND: [number, number] = [52.1, 19.4];
const rad = (degrees: number) => (degrees * Math.PI) / 180;
/** The turn that brings Poland's meridian to the front, and a tilt that sets it a little above the middle. */
const FACING = 1.5 * Math.PI - rad(POLAND[1]);
const TILT = rad(34);
/** How far the globe sways to each side, and how long one sway there and back takes. */
const SWAY = rad(16);
const SWAY_MS = 14_000;

function hasWebGL() {
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
}

/**
 * A live globe (cobe) that keeps Poland in front: it sways around it, follows
 * a sideways drag and drifts back once let go. Its code loads when the section
 * is near, it stops off screen, and it stands still with reduced motion. The
 * drawn disc under it is what shows until then, or without WebGL.
 */
export function PolandGlobe({ className }: { className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef({ from: null as number | null, start: 0, turn: 0 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const node = box.current;
    const surface = canvas.current;
    if (!node || !surface) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let gone = false;
    let started = false;
    let frame = 0;
    let onScreen = false;
    let stopGlobe = () => {};
    let draw = () => {};

    const loop = () => {
      draw();
      frame = onScreen ? requestAnimationFrame(loop) : 0;
    };

    const start = async () => {
      if (!hasWebGL()) return;
      const { default: createGlobe } = await import("cobe");
      if (gone) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const size = node.clientWidth * ratio;
      try {
        const globe = createGlobe(surface, {
          devicePixelRatio: ratio,
          width: size,
          height: size,
          phi: FACING,
          theta: TILT,
          dark: 0,
          diffuse: 1.4,
          mapSamples: 20_000,
          mapBrightness: 1.6,
          baseColor: [0.97, 0.98, 1],
          markerColor: [0.145, 0.388, 0.922],
          glowColor: [0.93, 0.95, 1],
          markers: [{ location: POLAND, size: 0.05 }],
        });
        let clock = 0;
        let last = performance.now();
        draw = () => {
          const now = performance.now();
          const passed = Math.min(now - last, 50);
          last = now;
          if (!still.matches) clock += passed;
          if (drag.current.from === null) drag.current.turn = Math.abs(drag.current.turn) < 0.0005 ? 0 : drag.current.turn * Math.exp(-passed / 600);
          const side = node.clientWidth * ratio;
          globe.update({ width: side, height: side, phi: FACING + Math.sin((clock / SWAY_MS) * 2 * Math.PI) * SWAY + drag.current.turn });
        };
        stopGlobe = () => globe.destroy();
        setReady(true);
        if (onScreen && !frame) loop();
      } catch {
        /* No globe: the drawn disc stays. */
      }
    };

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || started) return;
        started = true;
        near.disconnect();
        void start();
      },
      { rootMargin: "400px 0px" },
    );
    const visible = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen && !frame) loop();
    });
    near.observe(node);
    visible.observe(node);
    return () => {
      gone = true;
      near.disconnect();
      visible.disconnect();
      cancelAnimationFrame(frame);
      stopGlobe();
    };
  }, []);

  const release = () => {
    drag.current.from = null;
  };

  return (
    <div
      ref={box}
      aria-hidden
      data-globe={ready ? "live" : "drawn"}
      className={cn("relative aspect-square cursor-grab touch-pan-y select-none active:cursor-grabbing", className)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current.from = event.clientX;
        drag.current.start = drag.current.turn;
      }}
      onPointerMove={(event) => {
        if (drag.current.from === null) return;
        const turn = drag.current.start + ((event.clientX - drag.current.from) / event.currentTarget.clientWidth) * 2.4;
        /* Never so far that Poland leaves the front. */
        drag.current.turn = Math.max(-0.9, Math.min(0.9, turn));
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <DrawnGlobe className={cn("absolute inset-0 size-full transition-opacity duration-700 motion-reduce:transition-none", ready && "opacity-0")} />
      <canvas ref={canvas} className={cn("absolute inset-0 size-full transition-opacity duration-700 motion-reduce:transition-none", ready ? "opacity-100" : "opacity-0")} />
    </div>
  );
}

function DrawnGlobe({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" fill="none" className={className}>
      <defs>
        <radialGradient id="poland-globe" cx="50%" cy="38%" r="62%">
          <stop stopColor="#ffffff" />
          <stop offset="1" stopColor="#e8effc" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="160" fill="url(#poland-globe)" stroke="#dbe4f5" />
      {[55, 110].map((rx) => (
        <ellipse key={rx} cx="200" cy="200" rx={rx} ry="160" stroke="#dbe4f5" />
      ))}
      {[-80, 0, 80].map((y) => (
        <ellipse key={y} cx="200" cy={200 + y} rx={Math.sqrt(160 ** 2 - y ** 2)} ry="26" stroke="#dbe4f5" />
      ))}
      <circle cx="200" cy="152" r="16" fill="#2563eb" fillOpacity="0.15" />
      <circle cx="200" cy="152" r="6" fill="#2563eb" />
    </svg>
  );
}
