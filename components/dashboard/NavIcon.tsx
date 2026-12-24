"use client";

import { useEffect, useRef } from "react";
import {
  Bell,
  LockKeyhole,
  UsersRound,
  BookOpen,
  Bookmark,
  Bot,
  Brain,
  CalendarClock,
  ChartNoAxesColumn,
  CircleCheck,
  CirclePlay,
  CirclePlus,
  CircleQuestionMark,
  Compass,
  CreditCard,
  FileText,
  Folder,
  Gauge,
  GraduationCap,
  History,
  House,
  Languages,
  Layers,
  LibraryBig,
  MessageSquare,
  MousePointerClick,
  Newspaper,
  NotebookPen,
  PencilLine,
  RefreshCcw,
  Route,
  Settings,
  ShieldCheck,
  Sigma,
  SlidersHorizontal,
  Sparkles,
  SquarePen,
  SunMoon,
  Target,
  Timer,
  UserRound,
} from "lucide-react";
import type { IconComponent } from "@/lib/icon";

/*
 * The dashboard's icons, each with its own small motion on hover: the compass
 * needle swings, the chart's bars bounce, the cursor's rays flash. It is most
 * of what makes the shell feel alive.
 *
 * The drawings are lucide's, the same set the rest of the site uses; the
 * motion is added on top with the Web Animations API, moving one part of the
 * drawing where that reads better than moving all of it. A part is the n-th
 * element of lucide's drawing (its node order is stable within a version).
 * Every motion is transform and opacity only, about a third of a second, and
 * none plays for a visitor who asks for reduced motion.
 */

type Step = {
  /** The n-th element of the drawing; omitted, the whole icon moves. */
  part?: number;
  keyframes: Keyframe[];
  duration?: number;
  delay?: number;
  easing?: string;
  /** CSS transform-origin. For a part, measured in its own box unless `viewBox` is set. */
  origin?: string;
  /** Measure `origin` in the icon's 24-unit drawing rather than the part's own box. */
  viewBox?: boolean;
};

type Icon = { component: IconComponent; motion: Step[] };

const spin = (to: number): Keyframe[] => [{ transform: "rotate(0deg)" }, { transform: `rotate(${to}deg)` }];
const swing = (...angles: number[]): Keyframe[] => [0, ...angles, 0].map((angle) => ({ transform: `rotate(${angle}deg)` }));
const pulse = (...scales: number[]): Keyframe[] => [1, ...scales, 1].map((scale) => ({ transform: `scale(${scale})` }));
/** Out to each point (px) in turn, and back. */
const nudge = (...points: Array<[number, number]>): Keyframe[] => [[0, 0], ...points, [0, 0]].map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` }));
const lift = (y: string): Keyframe[] => [{ transform: "translateY(0)" }, { transform: `translateY(${y})` }, { transform: "translateY(0)" }];

const ICONS = {
  /* Rail: the sections */
  house: { component: House, motion: [{ keyframes: lift("-1.5px") }, { part: 0, keyframes: [{ transform: "scaleY(1)" }, { transform: "scaleY(0.6)" }, { transform: "scaleY(1)" }], origin: "center bottom" }] },
  compass: { component: Compass, motion: [{ part: 1, keyframes: swing(20, -20) }] },
  brain: { component: Brain, motion: [{ keyframes: pulse(0.9, 1.08), duration: 400 }] },
  /* Rail: bottom */
  news: { component: Newspaper, motion: [{ part: 3, keyframes: pulse(1.25) }] },
  help: { component: CircleQuestionMark, motion: [{ part: 1, keyframes: swing(14, -12), origin: "12px 12px", viewBox: true, duration: 400 }] },

  /* Nauka */
  gauge: { component: Gauge, motion: [{ part: 0, keyframes: swing(-90, 20), origin: "12px 14px", viewBox: true, duration: 450 }] },
  pencil: {
    component: PencilLine,
    motion: [
      { part: 2, keyframes: nudge([-1.5, 1.5], [1, -1]), duration: 400 },
      { part: 0, keyframes: [{ transform: "scaleX(1)" }, { transform: "scaleX(0.3)" }, { transform: "scaleX(1)" }], origin: "left center", duration: 400 },
    ],
  },
  route: {
    component: Route,
    motion: [
      { part: 0, keyframes: pulse(1.3) },
      { part: 2, keyframes: pulse(1.3), delay: 120 },
    ],
  },
  refresh: { component: RefreshCcw, motion: [{ keyframes: spin(-180), duration: 450, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }] },
  bars: {
    component: ChartNoAxesColumn,
    motion: [
      { part: 0, keyframes: [{ transform: "scaleY(1)" }, { transform: "scaleY(1.6)" }, { transform: "scaleY(1)" }], origin: "center bottom", duration: 400 },
      { part: 1, keyframes: [{ transform: "scaleY(1)" }, { transform: "scaleY(0.55)" }, { transform: "scaleY(1)" }], origin: "center bottom", duration: 400 },
      { part: 2, keyframes: [{ transform: "scaleY(1)" }, { transform: "scaleY(1.35)" }, { transform: "scaleY(1)" }], origin: "center bottom", duration: 400 },
    ],
  },
  cursor: {
    component: MousePointerClick,
    motion: [
      ...[0, 1, 2, 3].map((part) => ({
        part,
        keyframes: [
          { transform: "scale(1)", opacity: 1, offset: 0 },
          { transform: "scale(1.2)", opacity: 0.85, offset: 0.2 },
          { transform: "scale(1.35)", opacity: 0, offset: 0.48 },
          { transform: "scale(0.95)", opacity: 0, offset: 0.7 },
          { transform: "scale(1)", opacity: 1, offset: 1 },
        ],
        origin: "9px 9px",
        viewBox: true,
      })),
      { part: 4, keyframes: nudge([1, 1]) },
    ],
  },
  timer: { component: Timer, motion: [{ part: 1, keyframes: spin(360), origin: "12px 14px", viewBox: true, duration: 500 }] },
  book: { component: BookOpen, motion: [{ keyframes: lift("-1.5px") }] },
  sigma: { component: Sigma, motion: [{ keyframes: [{ transform: "scaleX(1)" }, { transform: "scaleX(0.8)" }, { transform: "scaleX(1)" }] }] },
  languages: { component: Languages, motion: [{ part: 0, keyframes: swing(-12, 8) }, { part: 4, keyframes: lift("-1.5px"), delay: 80 }] },
  library: { component: LibraryBig, motion: [{ part: 2, keyframes: [{ transform: "rotate(0deg)" }, { transform: "rotate(-10deg)" }, { transform: "rotate(0deg)" }], origin: "18px 21px", viewBox: true, duration: 400 }] },
  play: { component: CirclePlay, motion: [{ part: 1, keyframes: [{ transform: "translateX(0)" }, { transform: "translateX(1.5px)" }, { transform: "translateX(0)" }], duration: 350 }] },
  plus: { component: CirclePlus, motion: [{ keyframes: spin(90), duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }] },
  sparkles: { component: Sparkles, motion: [{ part: 0, keyframes: pulse(0.8, 1.1) }, { part: 1, keyframes: pulse(1.6), delay: 80 }, { part: 3, keyframes: pulse(1.6), delay: 160 }] },
  bookmark: { component: Bookmark, motion: [{ keyframes: [{ transform: "scaleY(1)" }, { transform: "scaleY(1.15)" }, { transform: "scaleY(1)" }], origin: "center top" }] },
  folder: { component: Folder, motion: [{ keyframes: [{ transform: "skewX(0deg)" }, { transform: "skewX(-6deg)" }, { transform: "skewX(0deg)" }], origin: "center bottom" }] },
  layers: { component: Layers, motion: [{ part: 0, keyframes: lift("-2px") }, { part: 2, keyframes: lift("1.5px"), delay: 60 }] },
  checks: { component: CircleCheck, motion: [{ part: 1, keyframes: [{ transform: "scale(0.6)", opacity: 0.4 }, { transform: "scale(1.15)", opacity: 1 }, { transform: "scale(1)", opacity: 1 }], duration: 350 }] },
  target: { component: Target, motion: [{ part: 2, keyframes: pulse(1.6) }, { part: 1, keyframes: pulse(1.15), delay: 60 }] },
  file: {
    component: FileText,
    motion: [2, 3, 4].map((part, i) => ({
      part,
      keyframes: [{ transform: "scaleX(0.2)" }, { transform: "scaleX(1)" }],
      origin: "left center",
      delay: i * 60,
    })),
  },

  /* Korepetytor AI */
  compose: { component: SquarePen, motion: [{ part: 1, keyframes: nudge([-1.5, 1.5], [1, -1]), duration: 400 }] },
  message: { component: MessageSquare, motion: [{ keyframes: swing(-8, 6), origin: "20% 90%" }] },
  history: { component: History, motion: [{ keyframes: swing(-45), duration: 350 }] },
  bot: {
    component: Bot,
    motion: [
      { part: 0, keyframes: lift("-1.5px") },
      ...[4, 5].map((part) => ({ part, keyframes: [{ transform: "scaleY(1)" }, { transform: "scaleY(0.1)" }, { transform: "scaleY(1)" }], duration: 250 })),
    ],
  },
  calendar: { component: CalendarClock, motion: [{ part: 0, keyframes: spin(360), origin: "16px 16px", viewBox: true, duration: 500 }] },
  notebook: { component: NotebookPen, motion: [{ keyframes: swing(-6, 4), origin: "50% 90%" }] },

  /* Ustawienia */
  gear: { component: Settings, motion: [{ keyframes: spin(180), duration: 450, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }] },
  shield: { component: ShieldCheck, motion: [{ part: 1, keyframes: pulse(1.35) }] },
  lock: { component: LockKeyhole, motion: [{ keyframes: swing(-12), duration: 350 }] },
  users: { component: UsersRound, motion: [{ keyframes: lift("-8%") }] },
  sun: { component: SunMoon, motion: [{ keyframes: spin(45), duration: 400, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }] },
  sliders: {
    component: SlidersHorizontal,
    motion: [
      { part: 6, keyframes: [{ transform: "translateX(0)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }] },
      { part: 7, keyframes: [{ transform: "translateX(0)" }, { transform: "translateX(-3px)" }, { transform: "translateX(0)" }], delay: 60 },
    ],
  },
  bell: { component: Bell, motion: [{ keyframes: swing(14, -12, 8, -4), origin: "50% 10%", duration: 500 }] },
  cap: {
    component: GraduationCap,
    motion: [{ keyframes: [{ transform: "translateY(0) rotate(0deg)" }, { transform: "translateY(-2px) rotate(-8deg)" }, { transform: "translateY(0) rotate(0deg)" }], duration: 350 }],
  },
  card: { component: CreditCard, motion: [{ keyframes: swing(-8, 4) }] },
  user: {
    component: UserRound,
    motion: [
      { part: 0, keyframes: lift("-10%") },
      { part: 1, keyframes: [{ transform: "scaleX(1)" }, { transform: "scaleX(1.12)" }, { transform: "scaleX(1)" }] },
    ],
  },
} satisfies Record<string, Icon>;

export type NavIconName = keyof typeof ICONS;

function reducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function play(svg: SVGSVGElement, motion: Step[]) {
  for (const step of motion) {
    const target = step.part === undefined ? svg : (svg.children.item(step.part) as SVGElement | null);
    if (!target) continue;
    if (step.part !== undefined) target.style.transformBox = step.viewBox ? "view-box" : "fill-box";
    target.style.transformOrigin = step.origin ?? "center";
    target.animate(step.keyframes, {
      duration: step.duration ?? 300,
      delay: step.delay ?? 0,
      easing: step.easing ?? "ease-in-out",
    });
  }
}

/**
 * One of the dashboard's icons. `hovered` comes from the row or button that
 * holds it (the icon moves when the pointer enters the whole row, not just
 * the glyph); each time it turns true the motion plays once.
 */
export function NavIcon({ name, hovered = false, className, strokeWidth = 1.75 }: { name: NavIconName; hovered?: boolean; className?: string; strokeWidth?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { component: Glyph, motion } = ICONS[name];

  useEffect(() => {
    const svg = ref.current?.querySelector("svg");
    if (!hovered || !svg || reducedMotion()) return;
    play(svg, motion);
  }, [hovered, motion]);

  return (
    <span ref={ref} aria-hidden className="contents">
      <Glyph className={className} strokeWidth={strokeWidth} aria-hidden />
    </span>
  );
}
