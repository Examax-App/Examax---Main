"use client";

import { useEffect, useSyncExternalStore } from "react";
import { ensureStripeSync, markPortalOpened } from "@/lib/dashboard/stripeSync";

/*
 * The subscription's state for the lines that sit next to the plan (PAY, 13 Dec 2026): a failed renewal Stripe is
 * still retrying (past_due) and a cancellation at the period's end. Read from /api/stripe/current-plan, which answers
 * from the webhook-written subscription. The plan itself still comes only from the server's /me (syncPlan).
 * One read shared by every place that shows it, fresh for a minute, read again when the page comes back from Stripe.
 * A read that failed is not "no subscription": it is tried again, never kept, and what was known stays (23 Dec 2026).
 */

export type Billing = { status: "active" | "trialing" | "past_due" | null; periodEnd: string | null; cancelAtPeriodEnd: boolean; /** The plan scheduled from periodEnd on (a downgrade, PAY3). */ next: { plan: "pro" | "max"; period: "monthly" | "yearly" } | null; /** Payments are off: the portal only cancels or changes the card. */ limited?: true };

const FRESH_MS = 60_000;
/** A read this recent counts as fresh: the same page load. */
const SHARED_MS = 3_000;
/** A failed read is tried again after these. */
const RETRY_WAITS = [1_000, 3_000];
type CacheEntry = { at: number; pending: boolean; promise: Promise<BillingRead> };
let cached: CacheEntry | null = null;

/** The last known subscription (null: none, or not read yet), and whether the latest read failed. */
export type BillingRead = { billing: Billing | null; failed: boolean };
const UNREAD: BillingRead = { billing: null, failed: false };
let latest = UNREAD;
const listeners = new Set<() => void>();
const publish = (next: BillingRead) => {
  latest = next;
  listeners.forEach((listener) => listener());
};

/** One read; null signed out or with no subscription to tell of, "failed" when nobody could say. */
async function readOnce(): Promise<Billing | null | "failed"> {
  try {
    const response = await fetch("/api/stripe/current-plan", { method: "POST" });
    // 404: payments are switched off here, so there is nothing to read.
    if (response.status === 404) return null;
    if (!response.ok) return "failed";
    const body = (await response.json()) as { plan?: unknown; status?: unknown; periodEnd?: unknown; cancelAtPeriodEnd?: unknown; next?: { plan?: unknown; period?: unknown } | null; limited?: unknown };
    if (body.plan !== "free" && body.plan !== "pro" && body.plan !== "max") return null;
    const status = body.status === "active" || body.status === "trialing" || body.status === "past_due" ? body.status : null;
    const { plan, period } = body.next ?? {};
    const next: Billing["next"] = (plan === "pro" || plan === "max") && (period === "monthly" || period === "yearly") ? { plan, period } : null;
    return { status, periodEnd: typeof body.periodEnd === "string" ? body.periodEnd : null, cancelAtPeriodEnd: body.cancelAtPeriodEnd === true, next, ...(body.limited === true ? { limited: true as const } : {}) };
  } catch {
    return "failed";
  }
}

async function read(): Promise<Billing | null | "failed"> {
  await ensureStripeSync().catch(() => undefined);
  let answer = await readOnce();
  for (const wait of RETRY_WAITS) {
    if (answer !== "failed") break;
    await new Promise((resolve) => setTimeout(resolve, wait));
    answer = await readOnce();
  }
  return answer;
}

/**
 * The subscription's state; its `billing` is null signed out or with no customer, and the last known one when the read `failed`. `fresh` asks for a read
 * started now, but shares one still in flight or begun in the last few seconds, so a page load costs one
 * current-plan call however many places ask (the page and the sidebar; PAY3 6).
 */
export function fetchBilling(fresh = false) {
  const age = cached ? Date.now() - cached.at : Infinity;
  if (age > (fresh && !cached?.pending ? SHARED_MS : FRESH_MS)) {
    const entry: CacheEntry = {
      at: Date.now(),
      pending: true,
      promise: read().then((answer) => {
        entry.pending = false;
        const result: BillingRead = answer === "failed" ? { billing: latest.billing, failed: true } : { billing: answer, failed: false };
        // A read from before a plan change never replaces the one made after it (PAY6).
        if (cached !== entry) return result;
        // A failure is never fresh: whoever asks next reads again.
        if (result.failed) cached = null;
        publish(result);
        return result;
      }),
    };
    cached = entry;
  }
  return cached!.promise;
}

/** The subscription read now, whatever was read a moment ago: after a plan change (PAY6). */
export function refetchBilling() {
  cached = null;
  return fetchBilling();
}

/** "Spróbuj ponownie" after a failed read: the error goes while it is read again. */
export function retryBilling() {
  publish({ ...latest, failed: false });
  return refetchBilling();
}

/** The shared read: the last known subscription, and whether the latest read failed. */
export function useBillingRead(): BillingRead {
  const read = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => latest,
    () => UNREAD,
  );
  useEffect(() => {
    void fetchBilling();
    // Back from the portal, the browser may restore the page as it was: read the subscription again.
    const restored = (event: PageTransitionEvent) => event.persisted && void fetchBilling(true);
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);
  return read;
}

/** The last known subscription; a failed read changes nothing here (the sidebar, Ulepsz plan). */
export const useBilling = () => useBillingRead().billing;

/** Where the Customer Portal opens: its home, the plan switch, or the card. */
export type PortalFlow = "home" | "update" | "payment";

/**
 * Goes to Stripe's Customer Portal, only on billing.stripe.com. "none" when this student has no Stripe customer (or no
 * account), "limited" after too many tries, "failed" when the link couldn't be made; on success the page leaves.
 */
export async function openPortal(flow: PortalFlow = "home"): Promise<"none" | "failed" | "limited" | "opened"> {
  try {
    const response = await fetch("/api/stripe/create-portal-session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ flow }) });
    if (response.status === 401 || response.status === 404) return "none";
    if (response.status === 429) return "limited";
    const body: { url?: unknown } = await response.json();
    if (response.ok && typeof body.url === "string") {
      const url = new URL(body.url);
      if (url.protocol === "https:" && url.host === "billing.stripe.com") {
        markPortalOpened();
        window.location.assign(url);
        return "opened";
      }
    }
  } catch {
    // Falls through.
  }
  return "failed";
}
