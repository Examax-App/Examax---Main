/*
 * The plan read back from Stripe before the dashboard shows it (PAY4, 16 Dec 2026): POST /api/stripe/sync, when the
 * page has just come back from the Customer Portal (`?billing=updated`, the portal's return_url) and once per browser
 * session. Every plan and billing read (followServerPlan, syncPlan, lib/dashboard/billing.ts) waits for it, so the
 * first of them starts it and none shows the plan from before. A failure never blocks a read: the stored plan shows.
 */

import { useSyncExternalStore } from "react";
import type { SettledChange } from "@/lib/billing/change";

const SESSION_KEY = "examax:stripe-synced";
const RETURN_PARAM = "billing";

/** Set while a plan change's payment settles (BLIK, PAY6), so a reloaded page asks Stripe again and keeps saying so. */
const PROCESSING_KEY = "examax:plan-change-processing";

/**
 * When this browser last left for Checkout (PAY7). The tab may close on Stripe's page, so until a session can no
 * longer be paid (31 minutes, lib/stripe/checkout.ts) every dashboard load asks Stripe again, in any tab.
 */
const CHECKOUT_KEY = "examax:checkout-opened";
const CHECKOUT_WINDOW_MS = 35 * 60_000;

export function markCheckoutOpened() {
  try {
    localStorage.setItem(CHECKOUT_KEY, String(Date.now()));
  } catch {
    // No storage: the way back from Stripe still confirms the payment.
  }
}

/** The payment was confirmed: nothing left to look up. */
export function clearCheckoutOpened() {
  try {
    localStorage.removeItem(CHECKOUT_KEY);
  } catch {
    // Nothing was stored either.
  }
}

/**
 * When this browser last left for the Customer Portal, and when it asked Stripe since (23 Dec 2026). Only the portal's
 * own link comes back with `?billing=updated`: after the browser's Back, a typed address or a tab closed there, every
 * dashboard load asks Stripe again, in any tab. No return proves the portal is done with (Forward opens it again), so
 * the mark lasts an hour, and the first answer asked for after that is the last. At most PORTAL_READS of the route's 20
 * in ten minutes go on it, so ordinary page loads never use up what Stripe's own returns need.
 */
const PORTAL_KEY = "examax:portal-opened";
const PORTAL_WINDOW_MS = 60 * 60_000;
const PORTAL_READS = 12;
const PORTAL_READS_MS = 10 * 60_000;

type PortalMark = { at: number; reads: number[] };

function portalMark(): PortalMark | null {
  try {
    const mark = JSON.parse(localStorage.getItem(PORTAL_KEY) ?? "null") as PortalMark | null;
    return mark && typeof mark.at === "number" && Array.isArray(mark.reads) ? mark : null;
  } catch {
    return null;
  }
}

export function markPortalOpened() {
  try {
    // The reads already made still count towards the route's limit.
    localStorage.setItem(PORTAL_KEY, JSON.stringify({ at: Date.now(), reads: portalMark()?.reads ?? [] } satisfies PortalMark));
  } catch {
    // No storage: the portal's own link and the webhook still bring the change.
  }
}

/** Whether this page load asks Stripe because of the portal; counts it when it does. */
function takePortalRead() {
  const mark = portalMark();
  if (!mark) return false;
  const now = Date.now();
  const reads = mark.reads.filter((read) => now - read < PORTAL_READS_MS);
  if (reads.length >= PORTAL_READS) return false;
  localStorage.setItem(PORTAL_KEY, JSON.stringify({ at: mark.at, reads: [...reads, now] } satisfies PortalMark));
  return true;
}

let running: Promise<void> | null = null;

let settled: SettledChange = null;
const settledListeners = new Set<() => void>();

/** How the last plan change's payment stands: "processing" shows its line, "declined" is said once. */
export function setSettledChange(change: SettledChange) {
  try {
    if (change === "processing") sessionStorage.setItem(PROCESSING_KEY, "1");
    else sessionStorage.removeItem(PROCESSING_KEY);
  } catch {
    // No storage: the line lasts until the page is left.
  }
  if (change === settled) return;
  settled = change;
  settledListeners.forEach((listener) => listener());
}

export function useSettledChange() {
  return useSyncExternalStore(
    (listener) => {
      settledListeners.add(listener);
      return () => settledListeners.delete(listener);
    },
    () => settled,
    () => null,
  );
}

function reasonNow(): "return" | "session" | null {
  if (typeof window === "undefined") return null;
  const url = new URL(window.location.href);
  if (url.pathname.startsWith("/dashboard") && url.searchParams.get(RETURN_PARAM) === "updated") {
    url.searchParams.delete(RETURN_PARAM);
    window.history.replaceState(window.history.state, "", url);
    return "return";
  }
  try {
    if (sessionStorage.getItem(PROCESSING_KEY) || localStorage.getItem(CHECKOUT_KEY)) return "return";
    if (takePortalRead()) return "return";
    return sessionStorage.getItem(SESSION_KEY) ? null : "session";
  } catch {
    return null;
  }
}

async function sync(reason: "return" | "session") {
  const startedAt = Date.now();
  try {
    const response = await fetch("/api/stripe/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason }), cache: "no-store" });
    if (!response.ok) return;
    const { change } = (await response.json()) as { change?: unknown };
    if (reason === "return") {
      // Left out when it couldn't be read: what this page knew stays.
      if (change === "processing" || change === "declined" || change === null) setSettledChange(change);
    }
    sessionStorage.setItem(SESSION_KEY, "1");
    // Asked after the last moment that checkout could be paid: this answer is final.
    const opened = Number(localStorage.getItem(CHECKOUT_KEY));
    if (opened && startedAt - opened > CHECKOUT_WINDOW_MS) clearCheckoutOpened();
    const portal = portalMark();
    if (portal && startedAt - portal.at > PORTAL_WINDOW_MS) localStorage.removeItem(PORTAL_KEY);
  } catch {
    // Offline or refused: the plan stored on the server shows; the next page load tries again.
  }
}

/** Stripe read again now: after a plan change, and while its payment settles (PAY6). The reads that follow wait for it. */
export function syncAgain(): Promise<void> {
  running = sync("return");
  return running;
}

let listening = false;

/** Resolves once the plan has been read back from Stripe, when this page load needs that; at once otherwise. */
export function ensureStripeSync(): Promise<void> {
  if (!listening && typeof window !== "undefined") {
    listening = true;
    // Back into a page the browser restored as it was (the back button from the portal): Stripe is read again. Added
    // on the first read, so it runs before the readers' own pageshow listeners, which then wait for it.
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) running = sync("return");
    });
  }
  if (running) return running;
  const reason = reasonNow();
  if (!reason) return Promise.resolve();
  running = sync(reason);
  return running;
}
