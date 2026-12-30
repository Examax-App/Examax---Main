"use client";

import { useEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useSpring, useTransform, useVelocity } from "motion/react";
import { amount, fitting, TUTOR_PLANS, type Unit } from "@/components/tutors/plans";
import { cn } from "@/lib/cn";

/* The dot goes to a mark on a spring that passes it by two percent; held, it closes in on the pointer without passing it. */
const SETTLE = { type: "spring", stiffness: 424, damping: 32 } as const;
const FOLLOW = { type: "spring", stiffness: 4280, damping: 221 } as const;
/** Held, it is seven percent wider and that much flatter; moving, it stretches with its speed, by three tenths at most. */
const HELD = 0.07;
const stretch = (pixelsPerSecond: number) => Math.min(0.3, Math.abs(pixelsPerSecond) * 0.00014);

/** How many students or lessons there are: a dot on a line with a mark for each of `stops`, evenly apart. */
export function PlanSlider({ unit, stops, count, onCount, className }: { unit: Unit; stops: number[]; count: number; onCount: (count: number) => void; className?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const grip = useRef(0);
  const [held, setHeld] = useState(false);
  const still = useReducedMotion();
  const now = Math.max(0, stops.indexOf(count));
  const place = now / (stops.length - 1);

  /** Where the dot is along the line, 0 to 1. */
  const at = useMotionValue(place);
  const wide = useMotionValue(0);
  const speed = useVelocity(at);
  const swell = useSpring(0, { stiffness: 455, damping: 23 });
  const left = useTransform(at, (value) => `calc(${value * 100}cqw - 50%)`);
  const scaleX = useTransform([swell, speed, wide], ([grown, fast, width]: number[]) => (1 + HELD * grown) * (1 + stretch(fast * width)));
  const scaleY = useTransform([swell, speed, wide], ([grown, fast, width]: number[]) => (1 - HELD * grown) * (1 - stretch(fast * width) * 0.533));

  useEffect(() => {
    const node = track.current;
    if (!node) return;
    const observer = new ResizeObserver(() => wide.set(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [wide]);
  /* Not held, it stands on its mark: after a key, a switch, or when it is let go between two. */
  useEffect(() => {
    if (held) return;
    if (still) return at.jump(place);
    const moving = animate(at, place, SETTLE);
    return () => moving.stop();
  }, [held, place, still, at]);
  useEffect(() => {
    if (!still) swell.set(held ? 1 : 0);
  }, [held, still, swell]);

  const follow = (x: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box?.width) return;
    const to = Math.max(0, Math.min(1, (x - grip.current - box.left) / box.width));
    if (still) at.jump(to);
    else animate(at, to, FOLLOW);
    onCount(stops[Math.round(to * (stops.length - 1))]);
  };
  return (
    <div
      className={cn("h-[52px] touch-pan-y select-none pt-3", held ? "cursor-grabbing" : "cursor-pointer", className)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        handle.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
        const dot = handle.current?.getBoundingClientRect();
        const off = dot ? event.clientX - dot.left - dot.width / 2 : 0;
        /* Taken by its edge, the dot stays where it is. */
        grip.current = Math.abs(off) < 14 ? off : 0;
        setHeld(true);
        follow(event.clientX);
      }}
      onPointerMove={(event) => held && follow(event.clientX)}
      onPointerUp={() => setHeld(false)}
      onPointerCancel={() => setHeld(false)}
    >
      <div ref={track} className="relative mx-[24.5px] h-0.5 rounded-full bg-ash [container-type:inline-size]">
        <motion.span aria-hidden className="absolute inset-0 origin-left rounded-full bg-graphite" style={{ scaleX: at }} />
        {stops.map((stop, index) => (
          <span
            key={stop}
            aria-hidden
            className={cn("absolute top-[18px] w-px -translate-x-1/2 transition-[height,background-color] duration-150 ease-out motion-reduce:transition-none", index <= now ? "bg-graphite" : "bg-smoke", index === now ? "h-2.5" : Math.abs(index - now) === 1 ? "h-2" : "h-1.5")}
            style={{ left: `${(100 * index) / (stops.length - 1)}%` }}
          />
        ))}
        <motion.div
          ref={handle}
          role="slider"
          tabIndex={0}
          aria-label={unit === "students" ? "Liczba uczniów" : "Liczba lekcji w miesiącu"}
          aria-valuemin={stops[0]}
          aria-valuemax={stops[stops.length - 1]}
          aria-valuenow={count}
          aria-valuetext={`${amount(unit, count)}, plan ${TUTOR_PLANS[fitting(unit, count)].name}`}
          onKeyDown={(event) => {
            const to = { ArrowRight: now + 1, ArrowUp: now + 1, ArrowLeft: now - 1, ArrowDown: now - 1, Home: 0, End: stops.length - 1 }[event.key];
            if (to === undefined) return;
            event.preventDefault();
            onCount(stops[Math.max(0, Math.min(stops.length - 1, to))]);
          }}
          className={cn(
            "absolute left-0 top-[-8px] size-[18px] rounded-full bg-graphite outline-none shadow-[0_0_0_2px_var(--color-canvas-muted),0_1px_2px_rgb(0_0_0/0.12)] focus-visible:shadow-[0_0_0_2px_var(--color-canvas-muted),0_0_0_4px_#d4d4d4,0_1px_2px_rgb(0_0_0/0.12)]",
            held ? "cursor-grabbing" : "cursor-grab",
          )}
          style={{ x: left, scaleX, scaleY }}
        />
      </div>
    </div>
  );
}
