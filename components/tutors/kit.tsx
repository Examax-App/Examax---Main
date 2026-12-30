"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { PUPILS, type PupilKey } from "@/components/tutors/data";
import { cn } from "@/lib/cn";
import styles from "@/components/tutors/tutors.module.css";

/*
 * What the moving pictures of /tutors share: whose turn it is to move, the
 * pause button, the ruled row of steps and the people. One picture moves at a
 * time, the one nearest the middle of the window; the rest wait.
 */

type Stage = { node: Element; set: (on: boolean) => void; on: boolean };
const stages = new Set<Stage>();
let asked = 0;

function choose() {
  asked = 0;
  const middle = window.innerHeight / 2;
  let best: Stage | null = null;
  let bestGap = Infinity;
  let bestCentre = Infinity;
  if (!document.hidden && !document.querySelector("dialog[open]")) {
    for (const stage of stages) {
      const box = stage.node.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= window.innerHeight) continue;
      const gap = Math.max(box.top - middle, middle - box.bottom, 0);
      const centre = Math.abs((box.top + box.bottom) / 2 - middle);
      if (gap < bestGap || (gap === bestGap && centre < bestCentre)) {
        best = stage;
        bestGap = gap;
        bestCentre = centre;
      }
    }
  }
  for (const stage of stages) {
    const on = stage === best;
    if (on === stage.on) continue;
    stage.on = on;
    stage.set(on);
  }
}
const ask = () => {
  asked ||= requestAnimationFrame(choose);
};
/** Chooses again: a dialog has opened (the page behind it rests) or closed. */
export const askTurns = ask;

/** True while this picture is the one that may move by itself. Never with reduced motion. */
export function useTurn(ref: RefObject<Element | null>) {
  const [on, setOn] = useState(false);
  const still = useStill();
  useEffect(() => {
    const node = ref.current;
    if (!node || still) return;
    const stage: Stage = { node, set: setOn, on: false };
    if (!stages.size) {
      window.addEventListener("scroll", ask, { passive: true });
      window.addEventListener("resize", ask);
      document.addEventListener("visibilitychange", choose);
    }
    stages.add(stage);
    ask();
    return () => {
      stages.delete(stage);
      setOn(false);
      if (stages.size) return ask();
      window.removeEventListener("scroll", ask);
      window.removeEventListener("resize", ask);
      document.removeEventListener("visibilitychange", choose);
    };
  }, [ref, still]);
  return on && !still;
}

const watch = (query: string) => (changed: () => void) => {
  const media = window.matchMedia(query);
  media.addEventListener("change", changed);
  return () => media.removeEventListener("change", changed);
};
const watchStill = watch("(prefers-reduced-motion: reduce)");

/** The visitor asked for less motion. */
export function useStill() {
  return useSyncExternalStore(
    watchStill,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** True once the element is close to the window, so what it holds can load. It stays true. */
export function useNear(ref: RefObject<Element | null>, margin = "500px") {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || near) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setNear(true), { rootMargin: `${margin} 0px` });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, near, margin]);
  return near;
}

/** True while any of the element is on screen. */
export function useOnScreen(ref: RefObject<Element | null>) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    /* A quick jump can bring two reports at once; the last one is true. */
    const observer = new IntersectionObserver((entries) => setOn(entries[entries.length - 1].isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return on;
}

/** Calls `frame` with the milliseconds since the last one, for as long as `on`. */
export function useFrames(on: boolean, frame: (passed: number) => void) {
  const latest = useRef(frame);
  useEffect(() => {
    latest.current = frame;
  });
  useEffect(() => {
    if (!on) return;
    let id = 0;
    let last = performance.now();
    const loop = (now: number) => {
      /* The first frame can carry a time from just before `last`. A slow phone still keeps real time; coming back to the tab is no jump. */
      latest.current(Math.max(0, Math.min(now - last, 250)));
      last = now;
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [on]);
}

/** Whether a graphics chip draws WebGL here. Where the processor would stand in for it, a still picture is kinder. */
export function hasGraphics() {
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

/** Sizes a canvas to its box, capped at 2 device pixels, and returns its context in CSS pixels. */
export function fitCanvas(canvas: HTMLCanvasElement) {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const context = canvas.getContext("2d");
  context?.setTransform(ratio, 0, 0, ratio, 0, 0);
  context?.clearRect(0, 0, width, height);
  return { context, width, height };
}

/** Stops and restarts a loop longer than five seconds (WCAG 2.2.2). Not shown with reduced motion: nothing runs. */
export function PauseButton({ paused, onToggle, className }: { paused: boolean; onToggle: () => void; className?: string }) {
  const Icon = paused ? Play : Pause;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={paused ? "Wznów animację" : "Zatrzymaj animację"}
      className={cn(
        "focus-ring grid size-10 cursor-pointer place-items-center rounded-buttons text-fog transition-colors hover:text-charcoal motion-reduce:hidden",
        className,
      )}
    >
      <span className="grid size-8 place-items-center rounded-buttons border border-ash bg-white">
        <Icon className="size-3.5" strokeWidth={2} aria-hidden />
      </span>
    </button>
  );
}

/**
 * A ruled row of steps. The current one has a blue stretch of hairline running
 * along it for `seconds`; when it reaches the end, `onStep` gets the next one.
 * The line is the clock, so pausing it pauses the picture too.
 */
export function Steps({
  label,
  steps,
  current,
  running,
  seconds,
  onStep,
  hover = false,
  last = false,
}: {
  label: string;
  steps: string[];
  current: number;
  running: boolean;
  seconds: number;
  onStep: (step: number, byHand: boolean) => void;
  /** The pointer over a step picks it. */
  hover?: boolean;
  /** At its band's foot, whose own line is under it. */
  last?: boolean;
}) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  /* The clock waits while the pointer rests on the row. */
  const [held, setHeld] = useState(false);
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(last ? "border-t" : "border-y", "grid grid-cols-2 divide-ash border-ash max-md:[&>*:nth-child(even)]:border-l max-md:[&>*:nth-child(n+3)]:border-t md:grid-cols-4 md:divide-x")}
      onPointerEnter={(event) => event.pointerType === "mouse" && setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onKeyDown={(event) => {
        const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!move) return;
        event.preventDefault();
        const next = (current + move + steps.length) % steps.length;
        onStep(next, true);
        buttons.current[next]?.focus();
      }}
    >
      {steps.map((step, index) => (
        <button
          key={step}
          ref={(node) => {
            buttons.current[index] = node;
          }}
          type="button"
          aria-pressed={current === index}
          onClick={(event) => {
            /* Safari doesn't focus a clicked button; the arrows start from it. */
            event.currentTarget.focus();
            onStep(index, true);
          }}
          onPointerEnter={hover ? (event) => event.pointerType === "mouse" && index !== current && onStep(index, true) : undefined}
          className={cn(
            "focus-ring relative flex min-h-14 cursor-pointer items-center justify-center border-ash px-3 py-3 text-center text-body font-medium transition-colors duration-150 sm:text-body-lg",
            current === index ? "text-charcoal" : "text-fog hover:text-slate",
          )}
        >
          {step}
          {current === index ? (
            <span aria-hidden className="absolute inset-x-0 -top-px h-px overflow-hidden">
              <span
                key={index}
                className={cn(styles.run, "block h-full origin-left bg-electric-blue")}
                style={{ animationDuration: `${seconds}s`, animationPlayState: running && !held ? "running" : "paused" }}
                onAnimationEnd={() => onStep((index + 1) % steps.length, false)}
              />
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/* ── People ──────────────────────────────────────────────────────────────── */

/** A student's photo, or their first letter, always beside their name, so it says nothing to a screen reader. */
export function Face({ who, size = 28, className }: { who: PupilKey; size?: number; className?: string }) {
  const { name, photo } = PUPILS[who];
  if (!photo)
    return (
      <span aria-hidden className={cn("grid shrink-0 place-items-center rounded-full bg-soft-blue text-body-sm font-medium text-deep-sapphire", className)} style={{ width: size, height: size }}>
        {name[0]}
      </span>
    );
  return (
    <Image
      src={photo}
      alt=""
      width={size * 2}
      height={size * 2}
      className={cn("shrink-0 rounded-full object-cover object-top ring-1 ring-black/5", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** Marta Lis, the tutor in every picture. */
export function Marta({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full bg-deep-sapphire font-medium text-white", className)}
      style={{ width: size, height: size, fontSize: Math.max(10, size * 0.38) }}
    >
      ML
    </span>
  );
}
