import "server-only";

import type Stripe from "stripe";
import { StripeConfigError, getStripe } from "@/lib/stripe/client";
import { plans as PRICING, priceFor } from "@/lib/pricing";

/*
 * The plans that can be bought, and where each one's price comes from: Stripe's lookup keys (2 Dec 2026, E4c), the
 * same four in the sandbox and live, so no Price ID lives in the environment or the code. A price is only used when
 * its amount is the one lib/pricing.ts shows (PLN, tax included): a catalogue that drifted from the page refuses to
 * charge rather than charge something else. The catalogue itself is never created from code.
 */

const LOOKUP_KEYS = {
  pro: { monthly: "examax_pro_monthly", yearly: "examax_pro_yearly" },
  max: { monthly: "examax_max_monthly", yearly: "examax_max_yearly" },
} as const;

export type CheckoutPlan = keyof typeof LOOKUP_KEYS;
export type CheckoutPeriod = keyof (typeof LOOKUP_KEYS)[CheckoutPlan];

export const isCheckoutPlan = (value: unknown): value is CheckoutPlan => value === "pro" || value === "max";
export const isCheckoutPeriod = (value: unknown): value is CheckoutPeriod => value === "monthly" || value === "yearly";

/** Which plan and period a price belongs to, by its lookup key; null for a price this app doesn't sell. */
export function priceInfo(price: Pick<Stripe.Price, "lookup_key"> | null | undefined): { plan: CheckoutPlan; period: CheckoutPeriod } | null {
  const key = price?.lookup_key;
  if (!key) return null;
  for (const plan of ["pro", "max"] as const) for (const period of ["monthly", "yearly"] as const) if (LOOKUP_KEYS[plan][period] === key) return { plan, period };
  return null;
}

/** Which plan a price belongs to; null for a price this app doesn't sell. */
export const planForPrice = (price: Pick<Stripe.Price, "lookup_key"> | null | undefined): CheckoutPlan | null => priceInfo(price)?.plan ?? null;

/** What lib/pricing.ts shows for a plan and period, in grosze. */
function shownAmount(plan: CheckoutPlan, period: CheckoutPeriod) {
  const shown = PRICING.find((candidate) => candidate.id === plan);
  const amount = shown ? priceFor(shown, period === "yearly") : null;
  return amount === null ? null : Math.round(amount * 100);
}

const CACHE_MS = 10 * 60_000;
const cache = new Map<string, { id: string; at: number }>();

/** The active price behind a plan and period, by lookup key; checked against the page's amount, cached ten minutes. */
export async function priceIdFor(plan: CheckoutPlan, period: CheckoutPeriod) {
  const key = LOOKUP_KEYS[plan][period];
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.id;
  const { data } = await getStripe().prices.list({ lookup_keys: [key], active: true, limit: 1 });
  const price = data[0];
  if (!price || price.currency !== "pln" || price.unit_amount !== shownAmount(plan, period)) throw new StripeConfigError(`Stripe price "${key}"`);
  cache.set(key, { id: price.id, at: Date.now() });
  return price.id;
}
