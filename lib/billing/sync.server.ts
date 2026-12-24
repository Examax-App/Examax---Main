import "server-only";

import type { SettledChange } from "@/lib/billing/change";
import { EXPAND_SCHEDULE } from "@/lib/billing/next";
import { finishPaidChange, settleReturnedChange } from "@/lib/billing/settle.server";
import { billingDbEnabled, customerOfUser, saveSubscription } from "@/lib/billing/store.server";
import { getStripe } from "@/lib/stripe/client";
import { BILLING_STATUSES, findCustomer, type FoundCustomer } from "@/lib/stripe/customer";

/*
 * The plan read back from Stripe (PAY4, 16 Dec 2026). Webhooks stay the main writer, but a missed or late one (and on
 * localhost, every one without `stripe listen`) must not leave a paying student on Free. This is the same write the
 * webhook makes (saveSubscription), from what Stripe says now: on return from Checkout and the portal, and once per
 * browser session.
 */

export type SyncResult = "synced" | "no-customer" | "off";

type User = { id: string; email?: string };

/**
 * This user's own Stripe customer, the one lookup every billing route shares (PAY7). One that wasn't stored (the way
 * back from a payment never ran) is linked, stored, and its subscriptions saved, before anything is answered from it.
 */
export async function customerFor(user: User): Promise<FoundCustomer> {
  const found = await findCustomer(user);
  if (found.repaired) await syncFromStripe(user.id);
  return found;
}

/**
 * Stores every subscription of this user's own customer as Stripe has it now. The customer is the stored one; with
 * `lookFor`, one not stored yet is looked up (findCustomer), and with `again` also when the stored one doesn't bill.
 * Ended subscriptions are written first and billing ones last, so user_plans ends on the plan that bills.
 */
export async function syncFromStripe(userId: string, { lookFor, again = false }: { lookFor?: User; again?: boolean } = {}): Promise<SyncResult> {
  if (!billingDbEnabled()) return "off";
  let customerId = await customerOfUser(userId);
  if (lookFor && (again || !customerId)) customerId = (await findCustomer(lookFor)).customerId;
  if (!customerId) return "no-customer";

  const stripe = getStripe();
  const { data } = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
  // A checkout left unfinished never billed: nothing to store.
  const kept = data.filter((subscription) => subscription.status !== "incomplete" && subscription.status !== "incomplete_expired");
  const billing = kept.filter((subscription) => BILLING_STATUSES.has(subscription.status));
  for (const subscription of kept.filter((candidate) => !BILLING_STATUSES.has(candidate.status))) await saveSubscription(userId, subscription);
  // A list can't expand the schedule this deep, so the billing ones are read once more with it (what comes next).
  for (const subscription of billing) {
    const read = () => stripe.subscriptions.retrieve(subscription.id, { expand: EXPAND_SCHEDULE });
    const current = await read();
    // A paid upgrade may still have to drop the downgrade it replaced (PAY6): also here, when the page was closed.
    await saveSubscription(userId, (await finishPaidChange(current)) ? await read() : current);
  }
  return "synced";
}

/**
 * Back from the bank (PAY6): how a plan change's payment ended. A refused or abandoned one is dropped, so nothing is
 * charged later; one still processing (BLIK) is left to settle. Run before syncFromStripe, which stores the outcome.
 */
export async function settleChangeOf(userId: string): Promise<SettledChange> {
  const customer = billingDbEnabled() ? await customerOfUser(userId) : null;
  if (!customer) return null;
  const { data } = await getStripe().subscriptions.list({ customer, status: "all", limit: 20 });
  const billing = data.find((subscription) => BILLING_STATUSES.has(subscription.status) && subscription.pending_update);
  return billing ? settleReturnedChange(billing) : null;
}
