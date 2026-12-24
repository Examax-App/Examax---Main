import "server-only";

import { endsWithPeriod } from "@/lib/billing/ending";
import { EXPAND_SCHEDULE, nextPlanOf } from "@/lib/billing/next";
import { billingDbEnabled, storedPlan, type StoredBilling } from "@/lib/billing/store.server";
import { customerFor } from "@/lib/billing/sync.server";
import { getStripe } from "@/lib/stripe/client";
import { BILLING_STATUSES } from "@/lib/stripe/customer";
import { planForPrice } from "@/lib/stripe/plans";

/**
 * The plan this user's Stripe subscription gives them, read from Stripe.
 * Null when they have no customer, or a subscription on a price we don't know:
 * Stripe has nothing to say about their plan then. Only a customer carrying
 * their ID counts, never an e-mail match.
 *
 * With BILLING_DB_ENABLED=true the stored subscriptions (lib/billing/store.server.ts) answer first; Stripe is
 * the fallback when none is stored yet.
 */
export async function currentPlan(user: { id: string; email?: string }): Promise<StoredBilling | null> {
  if (billingDbEnabled()) {
    const stored = await storedPlan(user.id);
    if (stored) return stored;
  }
  const { customerId, repaired } = await customerFor(user);
  if (!customerId) return null;
  const stored = repaired && billingDbEnabled() ? await storedPlan(user.id) : null;
  if (stored) return stored;
  const { data } = await getStripe().subscriptions.list({ customer: customerId, status: "all", limit: 10 });
  const billing = data.find((subscription) => BILLING_STATUSES.has(subscription.status));
  if (!billing) return { plan: "free", status: null, periodEnd: null, cancelAtPeriodEnd: false, next: null };
  const item = billing.items.data[0];
  const plan = planForPrice(item?.price);
  if (!plan) return null;
  // A list can't expand a schedule this deep, so one with a schedule is read once more.
  const next = billing.schedule ? nextPlanOf(await getStripe().subscriptions.retrieve(billing.id, { expand: EXPAND_SCHEDULE })) : null;
  return { plan, status: billing.status as "active" | "trialing" | "past_due", periodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null, cancelAtPeriodEnd: endsWithPeriod(billing, item?.current_period_end), next: next ?? null };
}
