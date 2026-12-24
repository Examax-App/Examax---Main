"use client";

import { useEffect, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { BrandMark } from "@/components/ui/BrandMark";
import { prepareMetal } from "@/components/ui/ProMark";
import type { SubjectId } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";

/*
 * The cover's finish, as on a certificate: a security-print frame, a foil
 * seal, the exam's ribbon across the corner, and the stamps the paper gets
 * when it is handed in and when it is marked. The paper is issued by Examax —
 * nothing here reads as CKE's (PRODUCT.md): the exam is named by its own
 * mark and in words, never by CKE's logo.
 */

/** Each subject's ink on paper: its chip colour, deep enough to print. */
export const PAPER_INK: Record<SubjectId, string> = { math: "#2563eb", polish: "#16a34a", english: "#7c3aed" };

/** An A4 sheet at 100%, in CSS px. */
const PAGE = { width: 794, height: 1123 };
/** The frame's centre line: 10 mm in from the edge, its corners rounded. */
const FRAME = { inset: 38, radius: 14 };

/** A point on the frame's rounded rectangle at arc length `s`, with the normal pointing inward. */
function frameAt(s: number, inset: number, radius: number) {
  const width = PAGE.width - inset * 2;
  const height = PAGE.height - inset * 2;
  const straightX = width - radius * 2;
  const straightY = height - radius * 2;
  const arc = (Math.PI / 2) * radius;
  // Clockwise from the top edge's start: top, corner, right, corner, bottom, corner, left, corner.
  const runs: Array<[number, (t: number) => [number, number, number, number]]> = [
    [straightX, (t) => [inset + radius + t, inset, 0, 1]],
    [arc, (t) => corner(inset + width - radius, inset + radius, -Math.PI / 2 + t / radius)],
    [straightY, (t) => [inset + width, inset + radius + t, -1, 0]],
    [arc, (t) => corner(inset + width - radius, inset + height - radius, t / radius)],
    [straightX, (t) => [inset + width - radius - t, inset + height, 0, -1]],
    [arc, (t) => corner(inset + radius, inset + height - radius, Math.PI / 2 + t / radius)],
    [straightY, (t) => [inset, inset + height - radius - t, 1, 0]],
    [arc, (t) => corner(inset + radius, inset + radius, Math.PI + t / radius)],
  ];
  function corner(cx: number, cy: number, angle: number): [number, number, number, number] {
    const x = Math.cos(angle);
    const y = Math.sin(angle);
    return [cx + x * radius, cy + y * radius, -x, -y];
  }
  let left = s;
  for (const [length, at] of runs) {
    if (left <= length) return at(left);
    left -= length;
  }
  return runs[0][1](0);
}

function framePerimeter(inset: number, radius: number) {
  return (PAGE.width - inset * 2 + PAGE.height - inset * 2 - radius * 4) * 2 + Math.PI * 2 * radius;
}

/**
 * The guilloche: eight strands, each two sine waves added, wound along the
 * frame with their phases staggered — the line-work of banknote borders.
 * The wavelength divides the perimeter exactly, so every strand closes on
 * itself. Worked out once; every cover shares it.
 */
let strands: string[] | null = null;
function guilloche() {
  if (strands) return strands;
  const perimeter = framePerimeter(FRAME.inset, FRAME.radius);
  const wave = perimeter / Math.round(perimeter / 26);
  // An exact number of samples, ten to a wave, so the last point lands on the first and the loop closes without a kink.
  const samples = Math.round(perimeter / wave) * 10;
  strands = Array.from({ length: 8 }, (_, strand) => {
    const phase = (strand * Math.PI) / 4;
    let path = "";
    for (let sample = 0; sample < samples; sample += 1) {
      const s = (sample / samples) * perimeter;
      const [x, y, nx, ny] = frameAt(s, FRAME.inset, FRAME.radius);
      const angle = (2 * Math.PI * s) / wave;
      const offset = 4.2 * Math.sin(angle + phase) + 1.4 * Math.sin(3 * angle - phase);
      path += `${path ? "L" : "M"}${(x + nx * offset).toFixed(1)} ${(y + ny * offset).toFixed(1)}`;
    }
    return `${path}Z`;
  });
  return strands;
}

/**
 * The microtext's four runs, one per side, each between the corners'
 * radii and the same distance in from them: top and bottom read left to
 * right, the sides read upward on the left and downward on the right, so
 * no line ever bends round a corner.
 */
function microRuns() {
  const inset = FRAME.inset + 11;
  const start = FRAME.inset + FRAME.radius + 12;
  const right = PAGE.width - inset;
  const bottom = PAGE.height - inset;
  const across = PAGE.width - start;
  const down = PAGE.height - start;
  return [
    { d: `M${start} ${inset + 1.8}H${across}`, length: across - start },
    { d: `M${right - 1.8} ${start}V${down}`, length: down - start },
    { d: `M${start} ${bottom + 1.8}H${across}`, length: across - start },
    { d: `M${inset + 1.8} ${down}V${start}`, length: down - start },
  ];
}

/** About how wide one microtext character runs at 5px with its spacing. */
const MICRO_CHAR = 3.4;

/**
 * A corner rosette: a small radial guilloche — three rose curves, phased —
 * over a white disc, where the band turns. The certificate's way to finish
 * a corner: the strands bunch at the radius, and the rosette covers the turn.
 */
let rosette: string[] | null = null;
function rosettePaths() {
  if (rosette) return rosette;
  rosette = Array.from({ length: 3 }, (_, strand) => {
    let path = "";
    for (let step = 0; step <= 360; step += 2) {
      const angle = (step * Math.PI) / 180;
      const radius = 9.5 + 3.6 * Math.cos(7 * angle + (strand * 2 * Math.PI) / 21);
      path += `${path ? "L" : "M"}${(Math.cos(angle) * radius).toFixed(2)} ${(Math.sin(angle) * radius).toFixed(2)}`;
    }
    return `${path}Z`;
  });
  return rosette;
}

/** The four corners' rosettes sit on the band's turn, the same at every corner. */
function cornerCentres() {
  const turn = FRAME.radius * (1 - Math.SQRT1_2);
  const near = FRAME.inset + turn;
  return [
    [near, near],
    [PAGE.width - near, near],
    [PAGE.width - near, PAGE.height - near],
    [near, PAGE.height - near],
  ];
}

/** The cover's security-print frame: the guilloche band in the subject's ink, one closed loop, a rosette at each corner, and a line of microtext just inside each side. */
export function SecurityFrame({ ink, microtext }: { ink: string; microtext: string }) {
  const id = useId();
  return (
    <svg aria-hidden viewBox={`0 0 ${PAGE.width} ${PAGE.height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full">
      <g fill="none" stroke={ink} strokeWidth={0.45} opacity={0.38}>
        {guilloche().map((d, index) => (
          <path key={index} d={d} />
        ))}
      </g>
      {cornerCentres().map(([x, y], index) => (
        <g key={index} transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`}>
          <circle r={14} fill="#ffffff" />
          <g fill="none" stroke={ink} strokeWidth={0.5} opacity={0.55}>
            {rosettePaths().map((d, at) => (
              <path key={at} d={d} />
            ))}
            <circle r={3.2} />
            <circle r={14} opacity={0.6} />
          </g>
        </g>
      ))}
      {/* Each run holds as many whole repeats as fit, stretched to end exactly at its corner — nothing spills past it. */}
      {microRuns().map(({ d, length }, index) => (
        <g key={index}>
          <path id={`${id}-micro-${index}`} d={d} fill="none" />
          <text fill={ink} opacity={0.6} fontSize={5} letterSpacing={0.6} fontWeight={500}>
            <textPath href={`#${id}-micro-${index}`} textLength={length} lengthAdjust="spacing">
              {microtext.repeat(Math.max(1, Math.floor(length / (microtext.length * MICRO_CHAR)))).trim()}
            </textPath>
          </text>
        </g>
      ))}
    </svg>
  );
}

/** The exam's ribbon across the cover's top-left corner, in the subject's ink. */
export function CornerRibbon({ ink, label }: { ink: string; label: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute left-0 top-0 size-[200px] overflow-hidden">
      <div className="absolute left-[-75px] top-[62px] w-[300px] -rotate-45 py-[5px] text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-[#ffffff] shadow-[0_2px_6px_-2px_rgb(0_0_0/0.35)]" style={{ backgroundColor: ink }}>
        <span className="absolute inset-x-0 top-[2px] h-px bg-[#ffffff]/40" />
        {label}
        <span className="absolute inset-x-0 bottom-[2px] h-px bg-[#ffffff]/40" />
      </div>
    </div>
  );
}

/**
 * metal-fx loads in the browser only (see ProMark); until it does, the seal
 * stands on a plain grey rim of the same size.
 */
const MetalFx = dynamic(
  () =>
    import("metal-fx").then((metal) => {
      prepareMetal(metal);
      return metal.MetalFx;
    }),
  { ssr: false, loading: () => null },
);

/**
 * The foil seal: the liquid metal the Pro mark wears, as a round rim around
 * an embossed face — the Examax mark, the ring text "SYMULACJA EGZAMINU ·
 * EXAMAX". The metal drifts slowly all the time, at the Pro mark's half
 * speed; it rests while the seal is off screen or the tab is hidden, and
 * never moves with reduced motion.
 */
export function FoilSeal() {
  const id = useId();
  const node = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(true);
  const [seen, setSeen] = useState(false);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setStill(query.matches);
    update();
    query.addEventListener("change", update);
    const onVisibility = () => setShown(document.visibilityState === "visible");
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    const observer = new IntersectionObserver(([entry]) => setSeen(entry.isIntersecting));
    if (node.current) observer.observe(node.current);
    return () => {
      query.removeEventListener("change", update);
      document.removeEventListener("visibilitychange", onVisibility);
      observer.disconnect();
    };
  }, []);
  const face = (
    <div className="relative grid size-24 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff,#f1f1f1_70%,#e4e4e4)] shadow-[0_2px_8px_-3px_rgb(0_0_0/0.3),inset_0_1px_0_#ffffff]">
      <svg viewBox="0 0 96 96" className="absolute inset-0 size-full text-[#6b6b6b]">
        <path id={`${id}-ring`} d="M48 48m-35 0a35 35 0 1 1 70 0a35 35 0 1 1 -70 0" fill="none" />
        <circle cx={48} cy={48} r={41} fill="none" stroke="currentColor" strokeWidth={0.5} opacity={0.5} />
        <circle cx={48} cy={48} r={27} fill="none" stroke="currentColor" strokeWidth={0.5} opacity={0.5} />
        <text fill="currentColor" fontSize={6.4} fontWeight={600}>
          <textPath href={`#${id}-ring`} textLength={218} lengthAdjust="spacing">SYMULACJA EGZAMINU · EXAMAX · </textPath>
        </text>
      </svg>
      <BrandMark className="relative h-[18px] text-[#3a3a3a] drop-shadow-[0_1px_0_#ffffff]" />
    </div>
  );
  return (
    <div ref={node} role="img" aria-label="Pieczęć: symulacja egzaminu, Examax" className="relative size-24 shrink-0 rounded-full ring-[5px] ring-[#d4d4d4] [&_.metal-fx-glow-svg]:hidden">
      <MetalFx variant="circle" preset="silver" theme="light" ringCssPx={5} paused={still || !seen || !shown} disableGlow className="rounded-full">
        {face}
      </MetalFx>
    </div>
  );
}

/**
 * A rubber stamp in red ink, set at a slant: "ODDANO · 14:32" when the paper
 * is handed in, the examiner's score once it is marked. `press` lands it — a
 * quick press from slightly above — unless motion is reduced.
 */
export function InkStamp({ lines, press = false, className }: { lines: string[]; press?: boolean; className?: string }) {
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const stamp = node.current;
    if (!press || !stamp || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    stamp.animate(
      [
        { transform: "rotate(-6deg) scale(1.06)", opacity: 0 },
        { transform: "rotate(-6deg) scale(0.92)", opacity: 0.9 },
      ],
      { duration: 220, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }, [press]);
  return (
    <div ref={node} className={cn("pointer-events-none rotate-[-6deg] scale-[0.92] rounded-lg border-[3px] border-[#dc2626] bg-[#ffffff]/40 p-[3px] text-[#dc2626] opacity-90 mix-blend-multiply", className)}>
      <div className="rounded-[5px] border border-[#dc2626] px-4 py-1.5 text-center">
        {lines.map((line, index) => (
          <p key={index} className={cn("whitespace-nowrap font-bold uppercase tabular-nums", index === 0 ? "text-[18px] tracking-[0.1em]" : "mt-0.5 text-[11px] tracking-[0.2em]")}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}
