import "server-only";

import { deletionBlock, endAll, type DeletionCheck } from "@/lib/billing/deletion";
import { storedPlan } from "@/lib/billing/store.server";
import { syncFromStripe } from "@/lib/billing/sync.server";
import { getStripe } from "@/lib/stripe/client";
import { findCustomer } from "@/lib/stripe/customer";

/** `deletionBlock` for this user, asked of Stripe and our own tables. Their open Checkout pages are expired on the way. */
export function billingBeforeDeletion(user: { id: string; email?: string }): Promise<DeletionCheck> {
  return deletionBlock({
    customer: async () => (await findCustomer(user)).customerId,
    openCheckouts: async (customer) => (await getStripe().checkout.sessions.list({ customer, status: "open", limit: 100 })).data.map((session) => session.id),
    expireCheckout: (session) => getStripe().checkout.sessions.expire(session),
    sync: () => syncFromStripe(user.id, { lookFor: user }),
    subscriptions: async (customer) => (await getStripe().subscriptions.list({ customer, status: "all", limit: 100 })).data,
    stored: () => storedPlan(user.id),
  });
}

/**
 * After the account is gone: its subscriptions end now, with no refund and no new invoice. Never throws: the account
 * stays deleted, and the webhook is the safety net. The log carries only a count.
 */
export async function endAfterDeletion(ids: string[]) {
  const failed = await endAll(ids, async (id) => getStripe().subscriptions.cancel(id, { invoice_now: false, prorate: false }));
  if (failed) console.error(`[account] deleted, but ${failed} subscription(s) not ended at Stripe`);
}
