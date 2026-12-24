"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, LoaderCircle, WifiOff } from "lucide-react";
import { connectionDown, onReconnect, useBackOnline, useConnection, useNetworkDown, useOffline } from "@/lib/dashboard/connection";
import { holdIfOffline, takeHeldNavigation, useHeldNavigationState } from "@/lib/dashboard/navigation";
import { Button } from "@/components/dashboard/ui";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/cn";

/*
 * The dashboard's one offline banner (E8, docs/private/offline-mode.md §2): at the top edge of the main content panel,
 * above the page, which it pushes down. Offline (after 1.5 s), "Łączenie…" while the outbox goes, then
 * "Połączenie wróciło." for 2.5 s before it slides away. Soft amber, soft mint when back; height and opacity, 200 ms.
 */
export function OfflineBanner() {
  const connection = useConnection();
  const back = useBackOnline();
  const shown = connection !== "online" || back;
  // Online, the last state ("back") stays as the banner slides away.
  const state = connection === "offline" ? "offline" : connection === "reconnecting" ? "reconnecting" : "back";

  return (
    <div
      role="status"
      aria-live="polite"
      data-connection={shown ? state : undefined}
      className={cn("grid shrink-0 transition-[grid-template-rows,opacity,visibility] duration-200 ease-out motion-reduce:transition-none", shown ? "visible grid-rows-[1fr] opacity-100" : "invisible grid-rows-[0fr] opacity-0")}
    >
      <div className="min-h-0 overflow-hidden">
        <p
          className={cn(
            "flex min-h-10 items-center gap-2 border-b px-4 py-2 text-sm leading-5 text-charcoal",
            state === "back" ? "border-[#bbf7d0] bg-soft-mint [html[data-dashboard-theme=dark]_&]:border-[#22c55e]/30" : "border-[#fde68a] bg-soft-amber [html[data-dashboard-theme=dark]_&]:border-[#f59e0b]/30",
          )}
        >
          {state === "offline" ? (
            <>
              <WifiOff className="size-4 shrink-0 text-[#b45309] [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" strokeWidth={1.75} aria-hidden />
              {/* One line at 390 (POL 9): the short copy from the brief where the full one can't fit. */}
              <span className="sm:hidden">Brak połączenia.</span>
              <span className="max-sm:hidden">Jesteś offline. Zmiany zapiszą się, gdy wrócisz do sieci.</span>
            </>
          ) : state === "reconnecting" ? (
            <>
              <LoaderCircle className="size-4 shrink-0 animate-spin text-[#b45309] motion-reduce:animate-none [html[data-dashboard-theme=dark]_&]:text-[#fbbf24]" strokeWidth={1.75} aria-hidden />
              <span>Łączenie…</span>
            </>
          ) : (
            <>
              <Check className="size-4 shrink-0 text-[#15803d] [html[data-dashboard-theme=dark]_&]:text-[#4ade80]" strokeWidth={2} aria-hidden />
              <span>Połączenie wróciło.</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

/**
 * Around a control that needs the server (Sprawdź, Start, Send, upgrade…): offline it carries the tooltip "Wymaga
 * połączenia" (the control itself is disabled by its owner). The control takes no pointer events then, so a disabled
 * button still shows the tooltip; online it renders as it is.
 */
export function NeedsConnection({ children, className = "inline-flex rounded-lg", needed = true }: { children: React.ReactNode; /** The wrapper's layout and corners (default inline, rounded-lg). */ className?: string; /** False: this time the control works offline (a practice to continue), so no tooltip. */ needed?: boolean }) {
  const offline = useOffline();
  if (!offline || !needed) return <>{children}</>;
  return (
    <Tooltip content="Wymaga połączenia" className={cn(className, "[&>*]:pointer-events-none")}>
      {children}
    </Tooltip>
  );
}

/** A row or text button that starts something, while offline: still focusable (aria-disabled), and it looks it (POL 9). Its owner skips the click. */
export const OFFLINE_ROW = "cursor-not-allowed opacity-50";

/**
 * A page asked for while the network is down (E8, spec §3; lib/dashboard/navigation.ts): plain clicks on /dashboard
 * links are held here, as the dashboard's own router.push/replace are there, and the content panel shows "Ta strona
 * potrzebuje połączenia." until the connection is back, when the latest held page opens once. Modifier and middle
 * clicks, new tabs, downloads, hash-only and non-dashboard links pass untouched.
 */
export function useHeldNavigation() {
  const router = useRouter();
  const pathname = usePathname();
  const held = useHeldNavigationState();

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || (anchor.target && anchor.target !== "_self") || anchor.hasAttribute("download")) return;
      // Next's Link leaves a prevented click alone; the menus' own handlers still run.
      if (holdIfOffline(anchor.href)) event.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    if (!held) return;
    return onReconnect(() => {
      const next = takeHeldNavigation();
      if (next) (next.replace ? router.replace : router.push)(next.url);
    });
  }, [held, router]);

  // Held only while still on the page it was held from: a back or forward elsewhere drops it.
  const shown = held && held.from.split("?")[0] === pathname;
  const retry = () => {
    if (connectionDown()) return;
    const next = takeHeldNavigation();
    if (next) (next.replace ? router.replace : router.push)(next.url);
  };
  return { held: !!shown, retry };
}

/** The content panel while a held page waits: one heading (focused as it appears) and "Spróbuj ponownie", disabled while still offline. */
export function NeedsConnectionPage({ onRetry }: { onRetry: () => void }) {
  const down = useNetworkDown();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <span aria-hidden className="grid size-10 place-items-center rounded-full border border-ash bg-canvas-muted">
        <WifiOff className="size-4 text-fog" strokeWidth={1.75} />
      </span>
      <h2 ref={heading} tabIndex={-1} className="max-w-56 text-pretty text-sm text-fog outline-none">
        Ta strona potrzebuje połączenia.
      </h2>
      <NeedsConnection>
        <Button variant="secondary" onClick={onRetry} disabled={down}>
          Spróbuj ponownie
        </Button>
      </NeedsConnection>
    </div>
  );
}
