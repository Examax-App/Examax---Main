"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

const noop = () => () => {};

/**
 * A side sheet — dub.co's drawer, one to one (read off its live DOM on
 * dub.co/analytics, `DesignRules/dom-captures/analytics-customer-sheet.html`):
 * a white panel floating 8px in from the right edge and from top and bottom,
 * 540px wide, 12px radius, over a dimmed page. It slides in on vaul's ease
 * (0.5s, cubic-bezier(0.32, 0.72, 0, 1)) and back out the same way.
 *
 * `bar` is the app's own sheet (dub's claim-bounty and submission sheets):
 * the title in a hairlined bar that stays put, the body scrolling under it,
 * and `footer`, when given, pinned in a bar of its own at the foot.
 * `actions` sit beside the close button (a sheet's ↑ ↓).
 *
 * Rendered into <body> through a portal, so a transformed or clipped band
 * around the trigger can never trap it. The parent owns `open`; Escape, the
 * close button and a click on the dimmed page all call `onClose`. Focus moves
 * to the close button on open, stays inside while open, and returns to the
 * trigger on close.
 */
export function Sheet({
  open,
  onClose,
  title,
  bar = false,
  actions,
  footer,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  bar?: boolean;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const trigger = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    trigger.current = document.activeElement;
    closeButton.current?.focus({ preventScroll: true });
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = "hidden";
    document.body.style.paddingRight = `${scrollbar}px`;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (event.key !== "Tab" || !panel.current) return;
      const focusable = panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      document.body.style.paddingRight = "";
      if (trigger.current instanceof HTMLElement) trigger.current.focus({ preventScroll: true });
    };
  }, [open, onClose]);

  if (!hydrated) return null;

  const close = (
    <button
      ref={closeButton}
      type="button"
      onClick={onClose}
      aria-label="Zamknij"
      className="focus-ring flex items-center justify-center rounded-lg p-1 text-slate transition-colors hover:bg-charcoal/5"
    >
      <X className="size-5" strokeWidth={1.5} />
    </button>
  );

  return createPortal(
    // The app's sheet rises over the dashboard's floating Korepetytor AI (z-55), whose corner its footer shares.
    <div className={cn("fixed inset-0", bar ? "z-[56]" : "z-50", !open && "pointer-events-none")} inert={!open}>
      <div
        aria-hidden
        onClick={onClose}
        className={cn("absolute inset-0 bg-[rgb(0_0_0/0.2)] transition-opacity duration-500 ease-[cubic-bezier(0.32,0.72,0,1)]", open ? "opacity-100" : "opacity-0")}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "absolute bottom-2 right-2 top-2 flex w-[min(540px,calc(100%-16px))] duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
          // Visible at once on the way in (so focus can land), hidden only once it has slid out.
          open ? "visible translate-x-0 transition-transform" : "invisible translate-x-[calc(100%+8px)] transition-[transform,visibility]",
        )}
      >
        {bar ? (
          <div className="flex size-full grow flex-col overflow-hidden rounded-xl bg-white">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-ash px-5 py-4">
              <h2 className="min-w-0 truncate text-base font-semibold text-charcoal">{title}</h2>
              <div className="flex shrink-0 items-center gap-1">
                {actions}
                {close}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:none]">{children}</div>
            {footer ? <div className="flex shrink-0 items-center justify-between gap-2 border-t border-ash bg-white p-4">{footer}</div> : null}
          </div>
        ) : (
          <div className="flex size-full grow flex-col overflow-y-auto rounded-xl bg-white [scrollbar-width:none]">
            <div className="flex items-start justify-between p-6">
              <h2 className="text-xl font-semibold text-charcoal">{title}</h2>
              {close}
            </div>
            {children}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
