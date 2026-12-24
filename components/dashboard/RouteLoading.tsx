"use client";

/*
 * The routes' loading screens (every loading.tsx under app/dashboard but the onboarding's), from the second page on (O3, 13 Dec 2026). On a full-page
 * arrival the shell swaps its arrival screen for the frame the moment this browser's copy is in, and the page's own code
 * can land a few milliseconds later: Next then shows the route's loading screen beside the sidebar for that moment, a
 * skeleton flash at every sign-in. So until the shell has arrived (`markArrived`, DashboardShell), the loading screen
 * is empty and the page fades in by itself; every navigation after that shows the skeleton as before (C10).
 *
 * While a training is being opened (lib/dashboard/starting.ts) the loading screen waits instead of showing itself: React
 * then keeps the page the student is on, its button loading, and swaps it for the first question.
 */

import { use } from "react";
import { usePathname } from "next/navigation";
import { heldRoute } from "@/lib/dashboard/starting";

let arrived = false;

/** The shell's first frame with its content is up: route changes from now on show their loading screens. */
export function markArrived() {
  arrived = true;
}

export function RouteLoading({ children }: { children: React.ReactNode }) {
  const held = heldRoute(usePathname());
  if (held) use(held);
  return arrived ? children : null;
}
