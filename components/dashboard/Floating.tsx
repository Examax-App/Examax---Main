"use client";

import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/*
 * The two floating surfaces of the dashboard shell, on Radix's Popover and
 * Tooltip:
 *
 *   Popover      a white menu card with a hairline and a soft drop shadow,
 *                opened by a click, closed by a click outside, Escape or a
 *                choice; 8px from its trigger. Inside a GlassSurface it is
 *                frosted glass instead.
 *   RailTooltip  the black label beside a rail icon. It opens after 100ms;
 *                half a second later it unfolds a short description under the
 *                name, as dub's product switcher does.
 *
 * Both are portalled to <body> and placed `fixed`, so the sidebar's overflow
 * clipping cannot cut them, and both arrive with dub's 2px nudge-and-fade.
 */

type Side = "top" | "bottom" | "right";
type Align = "start" | "center";

const OFFSET = 8;
const EDGE = 8;

const NUDGE: Record<Side, React.CSSProperties> = {
  top: { "--nudge-y": "-2px" } as React.CSSProperties,
  bottom: { "--nudge-y": "2px" } as React.CSSProperties,
  right: { "--nudge-x": "-2px", "--nudge-y": "0px" } as React.CSSProperties,
};

/**
 * Where the floating card goes for a trigger: beside it on `side`, kept
 * inside the viewport. `start` lines the card up with the trigger's leading
 * edge (a menu); `center` centres it on the trigger (a tooltip).
 */
function place(anchor: DOMRect, card: { width: number; height: number }, side: Side, align: Align) {
  let left = side === "right" ? anchor.right + OFFSET : align === "center" ? anchor.left + anchor.width / 2 - card.width / 2 : anchor.left;
  let top =
    side === "right"
      ? align === "center"
        ? anchor.top + anchor.height / 2 - card.height / 2
        : anchor.top
      : side === "top"
        ? anchor.top - OFFSET - card.height
        : anchor.bottom + OFFSET;
  left = Math.min(Math.max(left, EDGE), window.innerWidth - card.width - EDGE);
  top = Math.min(Math.max(top, EDGE), window.innerHeight - card.height - EDGE);
  return { left, top };
}

/**
 * Keeps an open card beside its trigger. It writes the position straight to
 * the card's style before the first paint (the card renders hidden until
 * then), and again on every scroll, resize, and change in the card's own
 * size — a tooltip unfolding its description is re-centred around it.
 */
function usePlacement(open: boolean, trigger: React.RefObject<HTMLElement | null>, card: React.RefObject<HTMLElement | null>, side: Side, align: Align) {
  useLayoutEffect(() => {
    const node = card.current;
    if (!open || !node) return;
    const update = () => {
      if (!trigger.current) return;
      const { left, top } = place(trigger.current.getBoundingClientRect(), { width: node.offsetWidth, height: node.offsetHeight }, side, align);
      node.style.setProperty("left", `${left}px`);
      node.style.setProperty("top", `${top}px`);
      node.style.setProperty("visibility", "visible");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, trigger, card, side, align]);
}

/* ── Popover ─────────────────────────────────────────────────────────────── */

/**
 * Frosted glass for a surface floating over the page, the chat composer's
 * own pane: heavily blurred and saturated, a faint dark rim. The tint is the
 * caller's (80% white for a sheet, 90% for a menu, which must read first),
 * and so are shadow and radius. The dark theme gets literal rgb, since the
 * white token turns near-black there.
 */
export const FLOATING_GLASS = "border border-black/[0.08] backdrop-blur-2xl backdrop-saturate-150 [html[data-dashboard-theme=dark]_&]:border-[rgb(255_255_255/0.1)]";

/**
 * Set by a frosted surface — the floating Korepetytor — so the popovers
 * opened inside it come out as the same glass. Context crosses the portal,
 * so nothing is threaded through the menus themselves.
 */
export const GlassSurface = createContext(false);

export type PopoverTriggerProps = {
  ref: React.Ref<HTMLButtonElement>;
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-controls": string;
  "aria-haspopup": "dialog";
  "data-state": "open" | "closed";
};

export function Popover({
  open,
  onOpenChange,
  trigger,
  side = "bottom",
  label,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button that opens it; it receives the ARIA wiring and the toggle. */
  trigger: (props: PopoverTriggerProps) => React.ReactNode;
  side?: Side;
  /** Accessible name of the card. */
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const glass = useContext(GlassSurface);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  usePlacement(open, triggerRef, cardRef, side, "start");

  // A click outside both the trigger and the card closes it; Escape closes it
  // and hands focus back to the trigger, as Radix does.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (cardRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onOpenChange(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      onOpenChange(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onOpenChange]);

  return (
    <>
      {trigger({
        ref: triggerRef,
        onClick: () => onOpenChange(!open),
        "aria-expanded": open,
        "aria-controls": id,
        "aria-haspopup": "dialog",
        "data-state": open ? "open" : "closed",
      })}
      {open
        ? createPortal(
            /* On the dark theme the ink token turns near-white; the label takes the raised grey of the dark surfaces instead. */
            <div
              ref={cardRef}
              id={id}
              role="dialog"
              aria-label={label}
              data-popover=""
              style={{ left: 0, top: 0, visibility: "hidden", ...NUDGE[side] }}
              className={cn(
                "animate-nudge-in fixed z-[70]",
                glass ? cn("rounded-xl bg-white/90 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.22),inset_0_1px_0_rgb(255_255_255/0.9)] [html[data-dashboard-theme=dark]_&]:bg-[rgb(28_28_30/0.9)] [html[data-dashboard-theme=dark]_&]:shadow-[0_16px_40px_-12px_rgba(0,0,0,0.6),inset_0_1px_0_rgb(255_255_255/0.06)]", FLOATING_GLASS) : "rounded-lg border border-ash bg-white shadow-[0_10px_30px_-8px_rgba(0,0,0,0.16)]",
                className,
              )}
            >
              {children}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/* ── Rail tooltip ────────────────────────────────────────────────────────── */

/** Delay before the label shows, and before its description unfolds (dub: 100ms, then 0.5s). */
const OPEN_DELAY = 100;
const DETAIL_DELAY = 500;

/**
 * The rail's tooltip. It listens on a wrapper around its trigger (pointer
 * and focus both bubble), so the trigger keeps its own handlers; the label
 * repeats the trigger's accessible name, so it is not wired to it again.
 */
export function RailTooltip({
  label,
  description,
  disabled = false,
  children,
}: {
  label: string;
  description?: string;
  /** Off while the trigger's own popover is open. */
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState(false);
  const shown = open && !disabled;
  usePlacement(shown, anchorRef, cardRef, "right", "center");

  const clear = () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
  };
  const show = () => {
    clear();
    timers.current.push(window.setTimeout(() => setOpen(true), OPEN_DELAY));
    if (description) timers.current.push(window.setTimeout(() => setDetail(true), OPEN_DELAY + DETAIL_DELAY));
  };
  const hide = () => {
    clear();
    setOpen(false);
    setDetail(false);
  };
  useEffect(() => clear, []);

  return (
    <span ref={anchorRef} className="block" onPointerEnter={show} onPointerLeave={hide} onFocus={(event) => event.target.matches(":focus-visible") && show()} onBlur={hide} onPointerDown={hide}>
      {children}
      {shown
        ? createPortal(
            <div
              ref={cardRef}
              aria-hidden
              style={{ left: 0, top: 0, visibility: "hidden", ...NUDGE.right }}
              className="animate-nudge-in pointer-events-none fixed z-[80] rounded-lg bg-midnight-ink px-3 py-1.5 text-sm font-medium text-white [html[data-dashboard-theme=dark]_&]:bg-[#262626] [html[data-dashboard-theme=dark]_&]:text-[#ededed] [html[data-dashboard-theme=dark]_&]:shadow-[inset_0_0_0_1px_#333333,0_8px_24px_-6px_rgba(0,0,0,0.6)]"
            >
              {label}
              {description ? (
                <span className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", detail ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}>
                  <span className="overflow-hidden">
                    <span className="block w-44 pb-1 pt-1 text-xs font-normal leading-snug tracking-tight text-silver [html[data-dashboard-theme=dark]_&]:text-[#a3a3a3]">{description}</span>
                  </span>
                </span>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </span>
  );
}
