"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { connectionDown } from "@/lib/dashboard/connection";
import { leaveStart } from "@/lib/dashboard/starting";

/*
 * Navigations held while the network is down (E8, offline-mode.md §3). Next would fetch the next page and, failing,
 * reload the whole tab into the browser's offline page. Instead a plain navigation to another /dashboard page is held
 * here (only the latest) and made once the connection is back; meanwhile the content panel says the page needs the
 * connection (DashboardShell, OfflineBanner.tsx). Clicks on links reach it through the shell's catcher, the dashboard's
 * own router.push/replace through `useDashboardRouter`. Hash-only moves, other origins and non-dashboard pages pass.
 */

export type HeldNavigation = { url: string; from: string; replace: boolean };

let held: HeldNavigation | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

/** Holds `href` when the network is down and it would leave this page for another dashboard page; true when held. */
export function holdIfOffline(href: string, replace = false): boolean {
  if (typeof window === "undefined" || !connectionDown()) return false;
  const url = new URL(href, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/dashboard")) return false;
  // The same page and address (a hash) moves without the server.
  if (url.pathname === window.location.pathname && url.search === window.location.search) return false;
  held = { url: `${url.pathname}${url.search}${url.hash}`, from: `${window.location.pathname}${window.location.search}`, replace };
  emit();
  return true;
}

/** The held navigation, taken (once): the shell makes it on reconnect. */
export function takeHeldNavigation(): HeldNavigation | null {
  const taken = held;
  held = null;
  if (taken) emit();
  return taken;
}

export function useHeldNavigationState(): HeldNavigation | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => held,
    () => null,
  );
}

/** Next's router for dashboard code: push and replace are held while the network is down (see above), and leave a training that is still starting (starting.ts). */
export function useDashboardRouter() {
  const router = useRouter();
  return useMemo(
    () => ({
      ...router,
      push: (href: string, options?: Parameters<typeof router.push>[1]) => {
        leaveStart(href);
        if (!holdIfOffline(href)) router.push(href, options);
      },
      replace: (href: string, options?: Parameters<typeof router.replace>[1]) => {
        leaveStart(href);
        if (!holdIfOffline(href, true)) router.replace(href, options);
      },
    }),
    [router],
  );
}
