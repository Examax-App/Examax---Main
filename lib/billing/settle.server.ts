import "server-only";

import type Stripe from "stripe";
import type { SettledChange } from "@/lib/billing/change";
import { getStripe } from "@/lib/stripe/client";

/*
 * After a plan change's payment (PAY6, 16 Dec 2026). An upgrade is a Stripe pending update: the plan, the cleared
 * cancellation and the markers below reach the subscription only once its invoice is paid. Used by the change itself,
 * the sync and the webhook, so it finishes whichever comes first, also when the student has closed the page.
 */

/** In the subscription's metadata: the confirmation that made the change, and the one schedule it replaces. */
export const CHANGE_KEY = "examax_change";
export const RELEASE_KEY = "examax_release_schedule";

const idOf = (value: string | { id: string } | null | undefined) => (typeof value === "string" ? value : (value?.id ?? null));

/**
 * A paid upgrade replaces the downgrade scheduled before it: that schedule, by its id and no other, is released, and
 * the marker cleared only afterwards. Safe to repeat. Returns whether anything changed.
 */
export async function finishPaidChange(subscription: Stripe.Subscription) {
  const marked = subscription.metadata?.[RELEASE_KEY];
  if (!marked) return false;
  const stripe = getStripe();
  if (idOf(subscription.schedule) === marked) {
    try {
      await stripe.subscriptionSchedules.release(marked);
    } catch (error) {
      // Released by the other caller meanwhile: carry on to the marker. Anything else keeps it for the next run.
      const schedule = await stripe.subscriptionSchedules.retrieve(marked);
      if (schedule.status === "active" || schedule.status === "not_started") throw error;
    }
  }
  await stripe.subscriptions.update(subscription.id, { metadata: { [RELEASE_KEY]: "" } });
  return true;
}

/** A plan change's own invoice: never a renewal's or the first one. */
const isChangeInvoice = (invoice: Stripe.Invoice) => invoice.billing_reason === "subscription_update";

/** The invoice a pending update waits for, with its payment; null when nothing is pending. */
export async function pendingPayment(subscription: Stripe.Subscription) {
  const latest = subscription.pending_update ? idOf(subscription.latest_invoice) : null;
  if (!latest) return null;
  const stripe = getStripe();
  let invoice: Stripe.Invoice = await stripe.invoices.retrieve(latest, { expand: ["payments"] });
  if (!isChangeInvoice(invoice)) {
    // A renewal came in between: the change's invoice is the open one behind it.
    const open = (await stripe.invoices.list({ subscription: subscription.id, status: "open", limit: 20, expand: ["data.payments"] })).data.find(isChangeInvoice);
    if (!open) return null;
    invoice = open;
  }
  const intentId = idOf(invoice.payments?.data.find((payment) => payment.is_default)?.payment.payment_intent ?? invoice.payments?.data[0]?.payment.payment_intent);
  return { invoice, intent: intentId ? await stripe.paymentIntents.retrieve(intentId) : null };
}

/** Voids an unpaid change's invoice, which drops the pending update: the plan and what was scheduled stay. No other invoice is ever voided here. */
export async function dropPendingChange(invoice: Stripe.Invoice) {
  if (invoice.status !== "open" || !invoice.id || !isChangeInvoice(invoice)) return;
  await getStripe().invoices.voidInvoice(invoice.id);
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Back from the bank: a refused or abandoned payment is dropped, one still processing is left alone. The payment can
 * settle a moment after the return, so an unfinished one is read a few times before it counts as abandoned.
 */
export async function settleReturnedChange(subscription: Stripe.Subscription): Promise<SettledChange> {
  for (let attempt = 1; ; attempt++) {
    const current = attempt === 1 ? subscription : await getStripe().subscriptions.retrieve(subscription.id);
    const pending = await pendingPayment(current);
    if (!pending || pending.invoice.status !== "open") return null;
    const status = pending.intent?.status;
    if (status === "processing" || status === "succeeded") return "processing";
    if (status === "requires_payment_method" || attempt === 4) {
      await dropPendingChange(pending.invoice);
      return "declined";
    }
    await pause(1_000);
  }
}
