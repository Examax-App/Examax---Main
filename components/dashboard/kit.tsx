"use client";

import { createContext, use, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, ChevronRight, CircleCheck, Info, LoaderCircle, Lock, TriangleAlert, X } from "lucide-react";
import { Button, Card, buttonClass } from "@/components/dashboard/ui";
import { GlassSurface, Popover } from "@/components/dashboard/Floating";
import { NeedsConnection } from "@/components/dashboard/OfflineBanner";
import { useOffline } from "@/lib/dashboard/connection";
import { Modal } from "@/components/ui/Modal";
import { Tooltip } from "@/components/ui/Tooltip";
import { STATUS_LABEL } from "@/lib/dashboard/engine";
import { nextPlan } from "@/lib/dashboard/plans";
import { useDashboardState } from "@/lib/dashboard/store";
import type { TopicStatus } from "@/lib/dashboard/types";
import type { IconComponent } from "@/lib/icon";
import { cn } from "@/lib/cn";

/*
 * The dashboard's smaller parts, after dub's: badges (its Pending /
 * Completed / Processed pills), progress meters, form fields, the
 * selectable cards of its program setup, the split settings card and its
 * grey trays, dialogs, segmented tabs, and the "Upgrade to Business" state of
 * its gated pages. Each is used on more than one page; anything used once
 * lives with its page.
 */

/* ── Badges ──────────────────────────────────────────────────────────────── */

export type BadgeTone = "neutral" | "blue" | "green" | "amber" | "red" | "violet" | "ink";

const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: "bg-paper-mist text-steel",
  blue: "bg-soft-blue text-electric-blue",
  green: "bg-soft-mint text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]",
  amber: "bg-soft-amber text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]",
  red: "bg-[#fee2e2] [html[data-dashboard-theme=dark]_&]:bg-[#ef4444]/15 text-alert-red",
  violet: "bg-soft-violet text-lavender",
  // The primary button's ink (the Max plan's mark): black on light, white on dark, as the tokens flip.
  ink: "bg-midnight-ink text-white",
};

/** dub's status pill: a tint, a small icon or dot, short text. */
/**
 * The tile behind an official exam mark (Matura, E8). The rasters are drawn for a light ground: white in the light
 * theme; in the dark one a muted grey tile on a white/10 hairline — never pure white, and the mark never recoloured.
 */
/** The exam mark's tile: white in light; in dark the dark surface (paper-mist's #1c1c1c) with a hairline, never a light tile (C8, 2026-11-21). The mark itself is never recoloured. */
export const EXAM_TILE = "bg-[#ffffff] [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.1)] [html[data-dashboard-theme=dark]_&]:bg-[#1c1c1c]";

export function Badge({ tone = "neutral", icon: Icon, children, className }: { tone?: BadgeTone; icon?: IconComponent; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 text-xs font-medium", BADGE_TONE[tone], className)}>
      {Icon ? <Icon className="size-3" strokeWidth={2.25} aria-hidden /> : null}
      {children}
    </span>
  );
}

export const STATUS_TONE: Record<TopicStatus, BadgeTone> = {
  not_started: "neutral",
  learning: "amber",
  practiced: "blue",
  mastered: "green",
};

/** A topic's status (fullPlatform.md §35) as a badge. */
/** What "Do potwierdzenia" means, on its badge's tooltip. */
export const DECLARED_NOTE = "Oznaczone przez Ciebie. Rozwiąż kilka zadań, żeby potwierdzić.";

export function StatusBadge({ status, declared = false, className }: { status: TopicStatus; /** Marked known, not yet shown by answers (TopicStats.declared). */ declared?: boolean; className?: string }) {
  if (declared)
    return (
      <Tooltip content={DECLARED_NOTE}>
        <span tabIndex={0} className={cn("inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-black/50", className)}>
          <Badge tone="neutral" className="border border-dashed border-smoke bg-transparent text-steel">
            Do potwierdzenia
          </Badge>
        </span>
      </Tooltip>
    );
  return (
    <Badge tone={STATUS_TONE[status]} icon={status === "mastered" ? Check : undefined} className={className}>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** Each callout's tint, light and dark: the box, then its glyph. */
const CALLOUT_TONE = {
  success: ["border-[#bbf7d0] bg-[#f0fdf4] text-[#14532d] [html[data-dashboard-theme=dark]_&]:border-[#22c55e]/25 [html[data-dashboard-theme=dark]_&]:bg-[#22c55e]/10 [html[data-dashboard-theme=dark]_&]:text-[#bbf7d0]", "text-[#16a34a] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]"],
  info: ["border-[#bfdbfe] bg-[#eff6ff] text-[#1e3a8a] [html[data-dashboard-theme=dark]_&]:border-[#3b82f6]/25 [html[data-dashboard-theme=dark]_&]:bg-[#3b82f6]/10 [html[data-dashboard-theme=dark]_&]:text-[#bfdbfe]", "text-electric-blue [html[data-dashboard-theme=dark]_&]:text-[#60a5fa]"],
  warn: ["border-[#fde68a] bg-[#fffbeb] text-[#78350f] [html[data-dashboard-theme=dark]_&]:border-[#f59e0b]/25 [html[data-dashboard-theme=dark]_&]:bg-[#f59e0b]/10 [html[data-dashboard-theme=dark]_&]:text-[#fde68a]", "text-[#d97706] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]"],
  error: ["border-[#fecaca] bg-[#fef2f2] text-[#7f1d1d] [html[data-dashboard-theme=dark]_&]:border-[#ef4444]/25 [html[data-dashboard-theme=dark]_&]:bg-[#ef4444]/10 [html[data-dashboard-theme=dark]_&]:text-[#fecaca]", "text-alert-red [html[data-dashboard-theme=dark]_&]:text-[#f87171]"],
  neutral: ["border-ash bg-canvas-muted text-charcoal", "text-steel"],
} as const;

const CALLOUT_ICON: Record<keyof typeof CALLOUT_TONE, IconComponent> = { success: CircleCheck, info: Info, warn: TriangleAlert, error: TriangleAlert, neutral: Info };

/**
 * dub's Callout (ui/shared/callout): a 10px-round tinted box, its glyph on
 * the first line's height, then the text. `icon` takes the glyph's place
 * with any mark (a tutor's face, say), centred on the same line.
 */
export function Callout({ variant = "neutral", size = 2, icon, className, children }: { variant?: keyof typeof CALLOUT_TONE; size?: 1 | 2; icon?: React.ReactNode; className?: string; children: React.ReactNode }) {
  const [box, glyph] = CALLOUT_TONE[variant];
  const Glyph = CALLOUT_ICON[variant];
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[10px] border text-sm", size === 2 ? "px-4 py-3" : "px-3 py-2", box, className)}>
      <span aria-hidden className="flex h-5 shrink-0 items-center">
        {icon ?? <Glyph className={cn("size-3.5", glyph)} strokeWidth={2.25} />}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** The hairline chip pages already use for small facts: "10 zadań", "180 min". */
export function Chip({ icon: Icon, children, className }: { icon?: IconComponent; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-ash bg-white px-2 text-xs tabular-nums text-slate", className)}>
      {Icon ? <Icon className="size-3 text-fog" strokeWidth={1.75} aria-hidden /> : null}
      {children}
    </span>
  );
}

/* ── Meters ──────────────────────────────────────────────────────────────── */

/** A thin bar, 0–100. */
export function ProgressBar({ value, tone = "blue", className, label, declared = false }: { value: number; tone?: "blue" | "green" | "violet" | "neutral" | "amber" | "red" | "orange" | "deepGreen"; className?: string; label?: string; /** Full but hollow: a topic marked known, not yet shown by answers. */ declared?: boolean }) {
  if (declared) return <span role={label ? "img" : undefined} aria-label={label ? `${label}: do potwierdzenia` : undefined} className={cn("block h-1.5 rounded-full border border-dashed border-smoke", className)} />;
  const fill = { blue: "bg-electric-blue", green: "bg-vivid-green", violet: "bg-lavender", neutral: "bg-charcoal", amber: "bg-[#f59e0b]", red: "bg-alert-red", orange: "bg-tangerine", deepGreen: "bg-[#15803d] [html[data-dashboard-theme=dark]_&]:bg-[#22c55e]" }[tone];
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <span role={label ? "progressbar" : undefined} aria-label={label} aria-valuenow={label ? Math.round(clamped) : undefined} aria-valuemin={label ? 0 : undefined} aria-valuemax={label ? 100 : undefined} className={cn("block h-1.5 overflow-hidden rounded-full bg-paper-mist", className)}>
      <span className={cn("block h-full rounded-full transition-[width] duration-500 ease-out", fill)} style={{ width: `${clamped}%` }} />
    </span>
  );
}

/** A percentage with its bar, for list rows. */
export function ProgressCell({ value, declared = false, className }: { value: number; declared?: boolean; className?: string }) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <ProgressBar value={value} declared={declared} className="flex-1" />
      <span className="w-9 text-right text-xs tabular-nums text-steel">{declared ? "—" : `${Math.round(value)}%`}</span>
    </span>
  );
}

/** A circular meter for readiness and scores. */
export function Ring({ value, size = 56, stroke = 5, tone = "#2563eb", children }: { value: number; size?: number; stroke?: number; tone?: string; children?: React.ReactNode }) {
  // Both circles count their length as 100, so the value is the dash.
  const circle = { cx: size / 2, cy: size / 2, r: (size - stroke) / 2, pathLength: 100, fill: "none", strokeWidth: stroke };
  const left = 100 - Math.max(0, Math.min(100, value));
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg aria-hidden viewBox={`0 0 ${size} ${size}`} className="size-full -rotate-90">
        <circle {...circle} stroke="var(--color-paper-mist)" />
        <circle {...circle} stroke={tone} strokeLinecap="round" strokeDasharray={100} strokeDashoffset={left} className="transition-[stroke-dashoffset] duration-700 ease-out" />
      </svg>
      <span className="absolute inset-0 grid place-items-center">{children}</span>
    </span>
  );
}

/* ── Fields ──────────────────────────────────────────────────────────────── */

const FIELD_FRAME = "rounded-inputs border bg-white text-charcoal outline-none transition-[border-color,box-shadow] placeholder:text-silver focus-visible:ring-4 focus-visible:ring-ash disabled:cursor-not-allowed disabled:bg-paper-mist disabled:text-fog";

export const FIELD_BORDER = "border-ash hover:border-smoke focus-visible:border-graphite";

/**
 * A text field's classes. `size` replaces the default box (40px, full width,
 * 12px sides, 14px text) and `tone` the hairline — kept apart because `cn`
 * only joins classes, so two widths or two border colours would race.
 */
export function field({ size = "h-10 w-full px-3 text-sm", tone = FIELD_BORDER, className }: { size?: string; tone?: string; className?: string } = {}) {
  return cn(FIELD_FRAME, size, tone, className);
}

export const FIELD = field();

export function Field({ label, hint, error, htmlFor, optional, children, className }: { label: string; hint?: React.ReactNode; error?: React.ReactNode; htmlFor?: string; optional?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline gap-1.5 text-sm font-medium text-charcoal">
        {label}
        {optional ? <span className="text-xs font-normal text-fog">(opcjonalnie)</span> : null}
      </label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-alert-red">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-fog">{hint}</p>
      ) : null}
    </div>
  );
}

export type SelectOption = { value: string; label: string; /** A small mark before the label (a subject's icon), in the list and the field. */ mark?: React.ReactNode; /** Shown but not chosen: picking it calls `open` (the plan it needs), says `name` to a screen reader and wears `badge`. */ locked?: { name: string; badge: React.ReactNode; open: () => void } };

/**
 * The platform's select: the field's own trigger — hairline, 12px radius,
 * the caret on the right — opening a glass list (the floating panel's
 * menus) with the chosen option ticked in electric blue. A listbox to
 * assistive tech; ↑ ↓ Home End move, Enter or Space picks, Esc closes,
 * and typing jumps to the option that starts with it. `trigger` restyles
 * the button for a field that is shaped differently (the builder's joined
 * rows); `adornment` sits before the caret.
 */
export function Select({ id, value, onChange, options, className, label, disabled = false, trigger, adornment }: { id?: string; value: string; onChange: (value: string) => void; options: SelectOption[]; className?: string; label?: string; disabled?: boolean; trigger?: string; adornment?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const listId = useId();
  const chosen = options.find((option) => option.value === value);

  // Opening puts the list under the keyboard, on the chosen option.
  useEffect(() => {
    if (!open) return;
    list.current?.focus();
  }, [open]);

  // Escape closes the list alone: caught on the way down, it never reaches a dialog the select sits in.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  const show = () => {
    setWidth(box.current?.offsetWidth ?? 0);
    setActive(Math.max(0, options.findIndex((option) => option.value === value)));
    setOpen(true);
  };
  const pick = (index: number) => {
    const option = options[index];
    if (option?.locked) {
      setOpen(false);
      option.locked.open();
      return;
    }
    if (option) onChange(option.value);
    setOpen(false);
    box.current?.querySelector("button")?.focus();
  };
  const onKey = (event: React.KeyboardEvent) => {
    const last = options.length - 1;
    const moves: Record<string, number> = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Tab") {
      setOpen(false);
    } else if (event.key.length === 1) {
      const now = event.timeStamp;
      typed.current = { text: (now - typed.current.at < 600 ? typed.current.text : "") + event.key.toLowerCase(), at: now };
      const match = options.findIndex((option) => option.label.toLowerCase().startsWith(typed.current.text));
      if (match >= 0) setActive(match);
    }
  };

  return (
    <span ref={box} className={cn("relative block", className)}>
      <GlassSurface.Provider value>
        <Popover
          open={open}
          onOpenChange={(next) => (next ? show() : setOpen(false))}
          label={label ?? "Wybierz"}
          className="max-h-72 overflow-y-auto overscroll-contain p-1"
          trigger={(props) => (
            <button
              {...props}
              id={id}
              type="button"
              disabled={disabled}
              aria-haspopup="listbox"
              aria-label={label}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  show();
                }
              }}
              className={trigger ?? field({ size: "h-10 w-full pl-3 pr-9 text-left text-sm", className: "cursor-pointer truncate disabled:cursor-not-allowed disabled:bg-canvas-muted disabled:text-silver" })}
            >
              {chosen?.mark ? <span className="mr-2 inline-flex align-[-3px]">{chosen.mark}</span> : null}
              {chosen?.label ?? ""}
            </button>
          )}
        >
          <ul ref={list} id={listId} role="listbox" tabIndex={-1} aria-label={label} aria-activedescendant={`${listId}-${active}`} onKeyDown={onKey} style={{ minWidth: width }} className="outline-none">
            {options.map((option, index) => {
              const selected = option.value === value;
              return (
                <li
                  key={option.value}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={selected}
                  aria-disabled={option.locked ? true : undefined}
                  aria-label={option.locked ? `${option.label}, ${option.locked.name}` : undefined}
                  onPointerEnter={() => setActive(index)}
                  onClick={() => pick(index)}
                  className={cn("flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2.5 text-sm text-charcoal", index === active && "bg-black/[0.04] [html[data-dashboard-theme=dark]_&]:bg-[rgb(255_255_255/0.06)]", selected && "font-medium")}
                >
                  {option.mark}
                  <span className={cn("min-w-0 flex-1 truncate", option.locked && "text-fog")}>{option.label}</span>
                  {option.locked?.badge}
                  {selected ? <Check className="size-4 shrink-0 text-electric-blue [html[data-dashboard-theme=dark]_&]:text-[#60a5fa]" strokeWidth={2.25} aria-hidden /> : null}
                </li>
              );
            })}
          </ul>
        </Popover>
      </GlassSurface.Provider>
      <span className="pointer-events-none absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-2">
        {adornment}
        <ChevronDown className={cn("size-4 text-fog transition-transform duration-150", open && "rotate-180")} strokeWidth={1.75} aria-hidden />
      </span>
    </span>
  );
}

/* ── Choice cards ────────────────────────────────────────────────────────── */

/**
 * The one "chosen" state for cards and boxes in Settings, the profile sheet
 * and onboarding — the sidebar's blue, not ink: an electric-blue edge over
 * a faint blue frost. A card at rest lightens on hover, never darkens.
 */
export const SELECTED = "z-10 border-electric-blue/50 bg-[linear-gradient(135deg,rgb(37_99_235/0.08),rgb(37_99_235/0.025))] [html[data-dashboard-theme=dark]_&]:border-[#60a5fa]/50 [html[data-dashboard-theme=dark]_&]:bg-[#60a5fa]/[0.12]";
export const SELECTABLE = "border-ash bg-white hover:bg-black/[0.02] [html[data-dashboard-theme=dark]_&]:hover:bg-[rgb(255_255_255/0.03)]";
/** The check that marks a chosen card: a small electric-blue disc. */
export const CHECK_DISC = "bg-electric-blue text-white [html[data-dashboard-theme=dark]_&]:bg-[#3b82f6]";
/** A ticked checkbox: electric blue, 4px corners. */
export const CHECKBOX_ON = "border-electric-blue bg-electric-blue text-white [html[data-dashboard-theme=dark]_&]:border-[#3b82f6] [html[data-dashboard-theme=dark]_&]:bg-[#3b82f6]";

export type Choice<T extends string> = { value: T; title: string; detail?: string; mark?: React.ReactNode; badge?: string; disabled?: boolean };

/**
 * dub's selectable cards (its program setup's reward type, screenshot
 * "image copy 17"): a hairline card, ringed in ink with a check when picked,
 * and an optional "Most common" strip under it.
 */
export function ChoiceCards<T extends string>({ label, value, onChange, options, columns = 2, layout = "cards", className }: { label: string; value: T | null; onChange: (value: T) => void; options: Array<Choice<T>>; columns?: 1 | 2 | 3 | 4; /** "rows" stacks the options as one-per-line rows, for the narrow column of a settings row. */ layout?: "cards" | "rows"; className?: string }) {
  const rows = layout === "rows";
  return (
    <div role="radiogroup" aria-label={label} className={cn("grid", rows ? "grid-cols-1 gap-2" : "gap-3", rows ? null : columns === 1 ? "grid-cols-1" : columns === 2 ? "grid-cols-1 sm:grid-cols-2" : columns === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-4", className)}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <div key={option.value} className="flex flex-col">
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={cn(
                "relative flex flex-1 gap-3 border text-left outline-none transition-[border-color,background-color] duration-150 focus-visible:ring-2 focus-visible:ring-electric-blue/50 disabled:cursor-not-allowed disabled:opacity-50",
                rows ? "items-center rounded-lg px-4 py-3" : "items-start rounded-cards p-4",
                selected ? SELECTED : SELECTABLE,
              )}
            >
              {option.mark}
              <span className={cn("min-w-0", rows ? "flex-1" : "pr-5")}>
                <span className={cn("block text-sm text-charcoal", rows ? "font-medium" : "font-semibold")}>{option.title}</span>
                {option.detail ? <span className={cn("block", rows ? "text-[13px] text-fog" : "mt-0.5 text-sm text-steel")}>{option.detail}</span> : null}
              </span>
              <span aria-hidden className={cn("grid size-4 place-items-center rounded-full transition-[opacity,transform] duration-150", rows ? "shrink-0" : "absolute right-3 top-3", CHECK_DISC, selected ? "scale-100 opacity-100" : "scale-75 opacity-0")}>
                <Check className="size-2.5" strokeWidth={3.5} />
              </span>
            </button>
            {option.badge ? <span className="-mt-px rounded-b-lg border border-t-0 border-ash bg-canvas-muted py-0.5 text-center text-xs text-steel mx-px">{option.badge}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

/* ── Tabs ────────────────────────────────────────────────────────────────── */

/** Tabs held in local state (dub's analytics cards): charcoal text and a 2px ink rule. */
export function Tabs<T extends string>({ tabs, value, onChange, label, className, size = "md" }: { tabs: Array<{ value: T; label: React.ReactNode }>; value: T; onChange: (value: T) => void; label: string; className?: string; size?: "sm" | "md" }) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-1 overflow-x-auto border-b border-ash scrollbar-hide", className)}>
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            className={cn(
              "relative -mb-px shrink-0 whitespace-nowrap rounded-t-md px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50",
              size === "sm" ? "py-2.5" : "pb-3 pt-1.5",
              selected ? "font-medium text-charcoal" : "text-fog hover:text-charcoal",
            )}
          >
            {tab.label}
            <span aria-hidden className={cn("absolute inset-x-1 bottom-0 h-0.5 rounded-full bg-midnight-ink transition-opacity", selected ? "opacity-100" : "opacity-0")} />
          </button>
        );
      })}
    </div>
  );
}

/**
 * dub's analytics stat tabs (Roadmapa, Postępy, Symulacje): hairline cells,
 * a label with an optional colour dot over a figure, and the selected cell
 * marked by an ink rule along its bottom. Three cells stack below `sm` and
 * sit on the card's bottom hairline; two stay side by side inside their own
 * card. `steps` puts a chevron between cells that read in order, and
 * `indicator` hides the rule while the panel below doesn't show the selection.
 */
export function StatTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  columns = 3,
  steps = false,
  indicator = true,
  className,
}: {
  tabs: Array<{ value: T; label: React.ReactNode; dot?: string; figure: React.ReactNode }>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  columns?: 2 | 3;
  steps?: boolean;
  indicator?: boolean;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn("grid", columns === 2 ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-3", className)}>
      {tabs.map((tab, index) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(tab.value)}
            className={cn(
              "relative px-5 py-4 text-left outline-none transition-colors hover:bg-canvas-muted/70 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black/50 sm:px-7 sm:py-5",
              columns === 2 ? index > 0 && "border-l border-ash" : cn("border-b border-ash last:border-b-0 sm:border-b-0", index > 0 && "sm:border-l"),
            )}
          >
            <span className="flex items-center gap-2 text-sm text-steel">
              {tab.dot ? <span className={cn("size-2 rounded-[3px]", tab.dot)} aria-hidden /> : null}
              {tab.label}
            </span>
            <span className="mt-1 flex flex-wrap items-baseline gap-x-1.5">{tab.figure}</span>
            {steps && index > 0 ? (
              <span aria-hidden className="absolute left-0 top-1/2 z-10 hidden size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-ash bg-white sm:grid">
                <ChevronRight className="size-3 text-fog" />
              </span>
            ) : null}
            <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-0.5 bg-midnight-ink transition-opacity duration-200", columns === 3 && "sm:-bottom-px", selected && indicator ? "opacity-100" : "opacity-0")} />
          </button>
        );
      })}
    </div>
  );
}

/** The figure a StatTabs cell shows: the number, and an optional quiet note after it ("z 36", "48%"). */
export function StatFigure({ children, note }: { children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <>
      <span className="text-2xl font-medium tabular-nums text-charcoal">{children}</span>
      {note}
    </>
  );
}

/** The small grey sub-tabs under a card's tabs (dub's "Links · Folders · Tags"). */
export function SubTabs<T extends string>({ tabs, value, onChange, label }: { tabs: Array<{ value: T; label: string }>; value: T; onChange: (value: T) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={cn("rounded-md px-2 py-1 text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-black/50", tab.value === value ? "bg-ash/70 font-medium text-charcoal" : "text-fog hover:text-charcoal")}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/* ── Settings ────────────────────────────────────────────────────────────── */

export function SettingsStack({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-6">{children}</div>;
}

/* ── Settings split ──────────────────────────────────────────────────────── */

/** A row's title is an h2 in a card without a header, an h3 under one. */
const SplitHeading = createContext<"h2" | "h3">("h2");

/**
 * dub's split settings card (screenshot "image copy 15"): one white card on
 * its hairline, an optional header band, and rows divided by hairlines.
 */
export function SettingsSplit({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-cards border border-ash bg-white">
      {title ? <h2 className="border-b border-ash px-5 py-5 text-base font-semibold text-charcoal md:px-8">{title}</h2> : null}
      <SplitHeading value={title ? "h3" : "h2"}>
        <div className="divide-y divide-ash">{children}</div>
      </SplitHeading>
    </section>
  );
}

/**
 * One setting in a SettingsSplit: its title and a line of help on the left, its control on the right, named by the title.
 * `layout="end"` pins a small control (a switch, a segmented pick) to the row's right end, centred on the text;
 * `layout="stack"` puts the control under the text across the card's full width (Wygląd's theme cards).
 */
export function SettingsRow({ title, description, layout = "split", children }: { title: string; description?: React.ReactNode; layout?: "split" | "end" | "stack"; children: React.ReactNode }) {
  const id = useId();
  const level = use(SplitHeading);
  const heading = "text-[15px] font-semibold text-charcoal";
  return (
    <div className={cn("grid grid-cols-1 gap-4 p-5 md:p-8", layout === "stack" ? "md:gap-y-5" : "md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] md:gap-x-12", layout === "end" ? "md:items-center" : "md:items-start")}>
      <div className="max-w-[400px]">
        {level === "h2" ? (
          <h2 id={id} className={heading}>
            {title}
          </h2>
        ) : (
          <h3 id={id} className={heading}>
            {title}
          </h3>
        )}
        {description ? <div className="mt-1 text-pretty text-sm leading-5 text-fog">{description}</div> : null}
      </div>
      <div role="group" aria-labelledby={id} className={cn("min-w-0", layout === "end" && "flex md:justify-end")}>
        {children}
      </div>
    </div>
  );
}

/** dub's grey state box ("No hostnames added" and its button): one row, or several divided by a hairline. */
export function SettingsTray({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("divide-y divide-ash rounded-cards bg-canvas-muted", className)}>{children}</ul>;
}

/**
 * A SettingsTray row: an icon or a mark, the text, and what sits at its end
 * (a button, a badge, a date). With a `detail` the title is the row's name
 * over a grey line; alone it is the state in one grey line. `plain` keeps a
 * name at regular weight.
 */
export function SettingsTrayRow({ icon: Icon, mark, title, detail, end, plain = false }: { icon?: IconComponent; mark?: React.ReactNode; title: React.ReactNode; detail?: React.ReactNode; end?: React.ReactNode; plain?: boolean }) {
  return (
    <li className="flex min-h-[60px] items-center gap-3 py-3 pl-4 pr-3">
      {Icon ? <Icon className="size-4 shrink-0 text-fog" strokeWidth={1.75} aria-hidden /> : null}
      {mark}
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm", detail ? cn("text-charcoal", !plain && "font-medium") : "text-steel")}>{title}</span>
        {detail ? <span className="block truncate text-[13px] text-fog">{detail}</span> : null}
      </span>
      {end}
    </li>
  );
}

/* ── Dialogs ─────────────────────────────────────────────────────────────── */

/** A modal with dub's header and footer bars. */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  icon,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  size?: "md" | "lg";
  icon?: React.ReactNode;
  /** Extra classes for the dialog's panel. */
  className?: string;
}) {
  const id = useId();
  return (
    <Modal open={open} onClose={onClose} labelledBy={`${id}-title`} size={size} className={cn("overflow-hidden", className)}>
      <div className="flex items-start justify-between gap-4 border-b border-ash px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          {icon}
          <div className="min-w-0">
            <h2 id={`${id}-title`} className="text-base font-semibold text-charcoal">
              {title}
            </h2>
            {description ? <div className="mt-1 text-pretty text-sm text-steel">{description}</div> : null}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Zamknij" className="-mr-1 grid size-8 shrink-0 place-items-center rounded-lg text-fog outline-none transition-colors hover:bg-paper-mist hover:text-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
          <X className="size-4" aria-hidden />
        </button>
      </div>
      {children ? <div className="max-h-[min(640px,calc(100dvh-12rem))] overflow-y-auto overscroll-contain px-5 py-5">{children}</div> : null}
      {footer ? <div className="flex flex-wrap items-center justify-end gap-2 border-t border-ash bg-canvas-muted px-5 py-3">{footer}</div> : null}
    </Modal>
  );
}

/** A yes / no question before a change that is hard to undo. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  danger = false,
  confirmText,
  needsConnection = false,
}: {
  open: boolean;
  onClose: () => void;
  /** A promise keeps the dialog busy until it is done. */
  onConfirm: () => void | Promise<void>;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** When set, the student types this to unlock the button. */
  confirmText?: string;
  /** The server does it first: offline the button waits. */
  needsConnection?: boolean;
}) {
  const id = useId();
  const offline = useOffline();
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState("");
  const locked = confirmText ? typed.trim().toLowerCase() !== confirmText.toLowerCase() : false;
  const close = () => {
    if (busy) return;
    setTyped("");
    onClose();
  };
  const confirm = async () => {
    setTyped("");
    const done = onConfirm();
    if (!done) return;
    setBusy(true);
    await done.finally(() => setBusy(false));
  };
  return (
    <Dialog
      open={open}
      onClose={close}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Anuluj
          </Button>
          <NeedsConnection needed={needsConnection}>
            <Button variant={danger ? "danger" : "primary"} disabled={locked || busy || (needsConnection && offline)} aria-busy={busy} onClick={() => void confirm()}>
              {busy ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden /> : null}
              {confirmLabel}
            </Button>
          </NeedsConnection>
        </>
      }
    >
      {confirmText ? (
        <Field label={`Wpisz „${confirmText}”, aby potwierdzić`} htmlFor={`${id}-confirm`}>
          <input id={`${id}-confirm`} autoComplete="off" spellCheck={false} value={typed} onChange={(event) => setTyped(event.target.value)} className={FIELD} />
        </Field>
      ) : null}
    </Dialog>
  );
}

/* ── Gated states ────────────────────────────────────────────────────────── */

/** dub's "Upgrade to Business" button: an outlined button with a pink-to-violet label. */
export function UpgradeLink({ href = "/dashboard/settings/upgrade", children, className }: { href?: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={buttonClass("secondary", "md", className)}>
      <span className="bg-gradient-to-r from-[#db2777] to-lavender bg-clip-text text-transparent">{children}</span>
    </Link>
  );
}

/**
 * What the plan does not include, as dub gates a page (dashboardScreens/
 * activity.png, simulations.png): a few rows of the real thing drawn from a
 * sample and inert, fading into the canvas; on the fade its name, what it is
 * in a line, and the outlined way to the plans. No card of its own and no
 * height beyond its content, so it never covers a neighbour. The button is
 * its only stop for the keyboard.
 */
export function ProGate({ plan = "Pro", title, description, preview, className }: { plan?: "Pro" | "Max"; title: string; description: string; preview: React.ReactNode; className?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={className}>
      <div aria-hidden inert className="pointer-events-none h-[220px] select-none overflow-hidden [mask-image:linear-gradient(black_30%,transparent_82%)] [&_*]:animate-none! [&_*]:transition-none!">
        {preview}
      </div>
      <div className="relative -mt-11 flex flex-col items-center px-4 text-center">
        <h2 id={id} className="text-base font-semibold text-charcoal">
          {title}
        </h2>
        <p className="mt-2 max-w-[44ch] text-pretty text-sm leading-5 text-fog">{description}</p>
        <UpgradeLink className="mt-5">Przejdź na {plan}</UpgradeLink>
      </div>
    </section>
  );
}

/**
 * A feature the plan does not include — the one gating pattern, dub's Events
 * page on a free workspace (dashboardScreens/activity.png): a preview faded
 * under a mask, dub's 64px hairline tile, what it is in one line, and dub's
 * outlined upsell. Learning itself is never behind it, only the extra.
 */
export function LockedPanel({ title, description, preview, plan = "Pro", icon: Icon = Lock, compact = false, className }: { compact?: boolean; title: string; description: React.ReactNode; preview?: React.ReactNode; plan?: string; icon?: IconComponent; className?: string }) {
  return (
    <Card className={cn("relative overflow-hidden", className)}>
      {preview ? (
        <div aria-hidden className="pointer-events-none select-none [mask-image:linear-gradient(black,transparent_85%)]">
          {preview}
        </div>
      ) : null}
      <div className={cn("flex flex-col items-center px-4 text-center", compact ? "pb-6" : "pb-12", preview ? "-mt-6" : "pt-12")}>
        <span aria-hidden className={cn("grid place-items-center rounded-2xl border border-ash bg-white shadow-sm [html[data-dashboard-theme=dark]_&]:bg-transparent", compact ? "size-11" : "size-16")}>
          <Icon className="size-6 text-charcoal" strokeWidth={1.75} />
        </span>
        <p className="mt-4 text-base font-medium text-charcoal">{title}</p>
        <div className="mt-2 max-w-md text-pretty text-sm text-fog">{description}</div>
        <UpgradeLink className="mt-5">Przejdź na {plan}</UpgradeLink>
      </div>
    </Card>
  );
}

/**
 * The one gate for AI-written feedback (round 17, quieter in round 31): what
 * the Korepetytor wrote is there, but blurred, a slow sheen passing over it
 * and a soft fade over its lower half; under it one quiet row — a lock,
 * what it is and the plan that opens it, and "Odblokuj →" opening the
 * upgrade page for the next plan up. Only the commentary is gated — scores, answers and
 * solutions stay open on Free.
 */
export function AiTeaser({ label = "Podsumowanie Korepetytora", plan = "Pro", children, className }: { label?: string; plan?: string; children: React.ReactNode; className?: string }) {
  const target = nextPlan(useDashboardState().plan) ?? "pro";
  return (
    <div className={cn("flex flex-col", className)}>
      <div className="relative isolate overflow-hidden">
        <div aria-hidden inert className="pointer-events-none select-none blur-[5px]">
          {children}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,transparent_35%,rgb(255_255_255/0.7)_50%,transparent_65%)] bg-[length:250%_100%] motion-safe:animate-[shimmer-text_3s_linear_infinite] [html[data-dashboard-theme=dark]_&]:bg-[linear-gradient(110deg,transparent_35%,rgb(255_255_255/0.08)_50%,transparent_65%)]" />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-white to-transparent" />
      </div>
      <p className="flex items-start gap-2 px-4 pb-3 pt-1 text-[13px] leading-5 text-steel">
        <Lock className="mt-[3px] size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
        <span className="min-w-0 text-pretty">
          {label} jest w planie {plan}{" "}
          <Link href={`/dashboard/settings/upgrade?plan=${target}`} className="rounded-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50">
            Odblokuj →
          </Link>
        </span>
      </p>
    </div>
  );
}

/* ── Stats ───────────────────────────────────────────────────────────────── */

/**
 * A joined strip of figures (dub's payouts pair). `sm` is dub's customer
 * header: white cells, the figure at body size, its note in brackets.
 */
export function StatStrip({ items, size = "md", className }: { items: Array<{ label: string; value: React.ReactNode; note?: React.ReactNode }>; size?: "sm" | "md"; className?: string }) {
  return (
    <div className={cn("grid overflow-hidden rounded-cards border border-ash", size === "sm" ? "bg-white" : "bg-canvas-muted", items.length === 4 ? "grid-cols-2 lg:grid-cols-4" : items.length === 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2", className)}>
      {items.map((item) => (
        <div key={item.label} className={cn("border-b border-r border-ash last:border-r-0 sm:border-b-0", size === "sm" ? "px-3 py-2.5" : "px-4 py-3.5")}>
          <p className="text-xs text-fog">{item.label}</p>
          <p className={cn("flex flex-wrap items-baseline font-medium tabular-nums text-charcoal", size === "sm" ? "mt-0.5 gap-x-1 text-sm" : "mt-1.5 gap-x-2 text-lg")}>
            {item.value}
            {item.note ? <span className="text-xs font-normal text-fog">{item.note}</span> : null}
          </p>
        </div>
      ))}
    </div>
  );
}

/** A small card heading with its "Zobacz wszystkie" (dub's overview cards). */
export function CardHeader({ title, action, className }: { title: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex min-h-7 items-center justify-between gap-3", className)}>
      <h2 className="text-sm font-medium text-charcoal">{title}</h2>
      {action}
    </div>
  );
}

/* ── Arrow keys ──────────────────────────────────────────────────────────── */

/*
 * Arrow-key navigation across the dashboard (2d, 2 Dec 2026), one helper mounted once by the shell. The page is three
 * areas, marked data-arrow-area: the rail, the side panel and the page (main). Inside an area ↑↓ (and ←→ where there
 * is something beside) move focus to the nearest link or button that way — a rail's column, a panel's list, a page's
 * rows, a grid's cards — and ←→ at an area's edge go on to the next area. Focus lands on the area's current item
 * (aria-current) or the one level with where it was.
 *
 * It only moves focus: tab order is unchanged, and an item the arrows reached looks as it does under the pointer, with
 * a ring (globals.css, data-arrow-focus). It stays out of whatever owns its arrows: fields, MathField, sliders, answer
 * options, menus, listboxes and tabs, anything inside a dialog or marked data-arrow-off (a chat, a question), and a key
 * another handler already took. The sitting and the onboarding (focus paths) turn it off.
 */

const ARROW_OFF =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], math-field, [role="slider"], [role="radio"], [role="radiogroup"], [role="checkbox"], [role="switch"], [role="option"], [role="listbox"], [role="menu"], [role^="menuitem"], [role="tab"], [role="tablist"], [role="combobox"], [role="grid"], [role="tree"], [role="dialog"], [aria-modal="true"], [data-arrow-off], [inert]';
const ARROW_ITEM = 'a[href], button:not([disabled]), [tabindex="0"]';
const AREA_ORDER = ["rail", "panel", "main"] as const;
type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

function arrowItems(area: Element) {
  return [...area.querySelectorAll<HTMLElement>(ARROW_ITEM)].filter((item) => {
    if (item.closest(ARROW_OFF) || item.closest('[aria-hidden="true"]')) return false;
    const rect = item.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
}

/** The nearest item from `from` in the arrow's direction: distance along it, plus twice the drift across it. */
function nearest(from: DOMRect, items: HTMLElement[], key: ArrowKey) {
  const fx = from.left + from.width / 2;
  const fy = from.top + from.height / 2;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const item of items) {
    const rect = item.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const vertical = key === "ArrowUp" || key === "ArrowDown";
    // Ahead means past the current item's edge, so items on the same row don't count for ↑↓ (nor a column's for ←→).
    const ahead = key === "ArrowDown" ? rect.top >= from.bottom - 2 : key === "ArrowUp" ? rect.bottom <= from.top + 2 : key === "ArrowRight" ? rect.left >= from.right - 2 : rect.right <= from.left + 2;
    if (!ahead) continue;
    const along = vertical ? Math.abs(y - fy) : Math.abs(x - fx);
    const across = vertical ? Math.abs(x - fx) : Math.abs(y - fy);
    const value = along + across * 2;
    if (value < score) {
      score = value;
      best = item;
    }
  }
  return best;
}

function arrowFocus(item: HTMLElement) {
  item.setAttribute("data-arrow-focus", "");
  item.addEventListener("blur", () => item.removeAttribute("data-arrow-focus"), { once: true });
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: "nearest", inline: "nearest" });
}

export function useArrowNavigation(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (event: KeyboardEvent) => {
      const key = event.key as ArrowKey;
      if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const active = document.activeElement as HTMLElement | null;
      const area = active?.closest<HTMLElement>("[data-arrow-area]");
      if (!active || !area || active === area || active.closest(ARROW_OFF) || !active.matches(ARROW_ITEM)) return;
      // An open dialog owns the keys (the shared Sheet keeps a closed one mounted, inert).
      if ([...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].some((dialog) => !dialog.closest("[inert]") && dialog.getClientRects().length > 0)) return;

      const from = active.getBoundingClientRect();
      let target = nearest(from, arrowItems(area).filter((item) => item !== active), key);
      if (!target && (key === "ArrowLeft" || key === "ArrowRight")) {
        const at = AREA_ORDER.indexOf(area.dataset.arrowArea as (typeof AREA_ORDER)[number]);
        for (let step = at + (key === "ArrowRight" ? 1 : -1); step >= 0 && step < AREA_ORDER.length && !target; step += key === "ArrowRight" ? 1 : -1) {
          const next = document.querySelector<HTMLElement>(`[data-arrow-area="${AREA_ORDER[step]}"]`);
          if (!next) continue;
          const items = arrowItems(next);
          const viewport = items.filter((item) => {
            const rect = item.getBoundingClientRect();
            return rect.bottom > 0 && rect.top < window.innerHeight;
          });
          const pool = viewport.length ? viewport : items;
          const fy = from.top + from.height / 2;
          target = pool.find((item) => item.getAttribute("aria-current")) ?? pool.reduce<HTMLElement | null>((best, item) => {
            const rect = item.getBoundingClientRect();
            const distance = Math.abs(rect.top + rect.height / 2 - fy) + rect.left / 4;
            if (!best) return item;
            const other = best.getBoundingClientRect();
            return distance < Math.abs(other.top + other.height / 2 - fy) + other.left / 4 ? item : best;
          }, null);
        }
      }
      if (!target) return;
      event.preventDefault();
      arrowFocus(target);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled]);
}
