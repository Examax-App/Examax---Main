import "server-only";

import type Stripe from "stripe";
import { endsWithPeriod } from "@/lib/billing/ending";
import { EXPAND_SCHEDULE } from "@/lib/billing/next";
import { finishPaidChange } from "@/lib/billing/settle.server";
import { billingDbEnabled, claimEvent, releaseEvent, saveCustomer, saveSubscription, userExists, userForCustomer } from "@/lib/billing/store.server";
import { isExamaxCheckout } from "@/lib/stripe/checkout";
import { getStripe } from "@/lib/stripe/client";
import { BILLING_STATUSES, linkCustomerToUser, preferPolish } from "@/lib/stripe/customer";

/*
 * One handler per event. Stripe retries and does not keep order, so each must
 * be safe to repeat and in any sequence.
 *
 * With BILLING_DB_ENABLED=true (lib/billing/store.server.ts) the event is
 * claimed in stripe_events first (a repeat stops there), then the customer,
 * the subscription and the user's plan are upserted. A handler that fails
 * gives the event back, so Stripe's retry runs it again. Off, each handler
 * only logs, as before. The user comes from the stored customer link first;
 * the checkout's client_reference_id or the subscription's metadata
 * (supabase_user_id) is the fallback.
 */

const received = (event: Stripe.Event) => console.info(`[stripe] webhook ${event.id} ${event.type}`);

/**
 * A plan only ever changes for a real user. Development guest checkouts
 * (dev_guest, see devGuestCheckout) and events with no user behind them are
 * logged and left alone. Reads only optional fields, so it cannot throw.
 */
function ignoredWithoutUser(event: Stripe.Event, userId: string | null | undefined, metadata: Stripe.Metadata | null | undefined) {
  const devGuest = metadata?.dev_guest === "true";
  if (userId && !devGuest) return false;
  console.info(`[stripe] webhook ${event.id} ${event.type} ignored: ${devGuest ? "development guest checkout" : "no user"}`);
  return true;
}

/** A checkout session's user is its client_reference_id; a subscription's, and an invoice's through its subscription, is in the metadata. */
const sessionIgnored = (event: Stripe.Event, session: Stripe.Checkout.Session) => ignoredWithoutUser(event, session.client_reference_id, session.metadata);
const subscriptionIgnored = (event: Stripe.Event, subscription: Stripe.Subscription) => ignoredWithoutUser(event, subscription.metadata?.supabase_user_id, subscription.metadata);
const invoiceIgnored = (event: Stripe.Event, invoice: Stripe.Invoice) => {
  const metadata = invoice.parent?.subscription_details?.metadata;
  return ignoredWithoutUser(event, metadata?.supabase_user_id, metadata);
};

const idOf = (value: string | { id: string } | null | undefined) => (typeof value === "string" ? value : (value?.id ?? null));

/** Still able to charge: everything but a subscription that ended for good. */
const ENDED: ReadonlySet<Stripe.Subscription.Status> = new Set(["canceled", "incomplete_expired"]);

/**
 * The safety net under account deletion (PAY10, 22 Dec 2026): an event for a student whose account is gone stores
 * nothing, and a subscription that would still renew is ended now, with no refund and no new invoice. One already
 * cancelled runs out by itself. A stored customer link proves the account exists (it is deleted with it), so accounts
 * are looked up only without one. A failed lookup throws: the event is a 500 and Stripe sends it again.
 */
async function endedForDeletedUser(event: Stripe.Event, userId: string | null | undefined, customer: string | { id: string } | null | undefined, subscriptionId: string | null) {
  if (!billingDbEnabled() || !userId) return false;
  const customerId = idOf(customer);
  if (customerId && (await userForCustomer(customerId))) return false;
  if (await userExists(userId)) return false;
  if (subscriptionId) {
    const stripe = getStripe();
    const subscription = await withBackoff(() => stripe.subscriptions.retrieve(subscriptionId)).catch((error: { code?: string }) => {
      if (error.code === "resource_missing") return null;
      throw error;
    });
    if (subscription && !ENDED.has(subscription.status) && !endsWithPeriod(subscription, subscription.items.data[0]?.current_period_end)) {
      await withBackoff(() => stripe.subscriptions.cancel(subscription.id, { invoice_now: false, prorate: false }));
      console.warn(`[stripe] webhook ${event.id} ${event.type}: ended a subscription whose account was deleted`);
    }
    if (subscription) await voidOpenInvoices(subscription.id);
  }
  console.info(`[stripe] webhook ${event.id} ${event.type} ignored: account deleted`);
  return true;
}
const subscriptionOfDeleted = (event: Stripe.Event, subscription: Stripe.Subscription) => endedForDeletedUser(event, subscription.metadata?.supabase_user_id, subscription.customer, subscription.id);
const sessionOfDeleted = (event: Stripe.Event, session: Stripe.Checkout.Session) => (isExamaxCheckout(session) ? endedForDeletedUser(event, session.client_reference_id, session.customer, idOf(session.subscription)) : false);
const invoiceOfDeleted = (event: Stripe.Event, invoice: Stripe.Invoice) => {
  const details = invoice.parent?.subscription_details;
  return endedForDeletedUser(event, details?.metadata?.supabase_user_id, invoice.customer, idOf(details?.subscription));
};

/** The user of a subscription: the stored customer link, else the subscription's own metadata. */
async function subscriptionUser(subscription: Stripe.Subscription) {
  const customerId = idOf(subscription.customer);
  return (customerId ? await userForCustomer(customerId) : null) ?? subscription.metadata?.supabase_user_id ?? null;
}

/** A paid checkout: store the customer, then the subscription and the plan it gives. Unpaid (BLIK, a transfer) waits for async_payment_succeeded. */
export async function storePaidCheckout(session: Stripe.Checkout.Session) {
  const userId = session.client_reference_id;
  const customerId = idOf(session.customer);
  if (!userId || !customerId) return;
  await saveCustomer(userId, customerId);
  if (session.payment_status !== "paid" || !session.subscription) return;
  const subscription = typeof session.subscription === "string" ? await getStripe().subscriptions.retrieve(session.subscription) : session.subscription;
  await saveSubscription(userId, subscription);
}

/**
 * A subscription's state as it is now: read again from Stripe, then upserted, and the plan set from its status. An
 * event carries the state from when it was made, and events come late and out of order: an old "incomplete" must not
 * replace the active subscription already stored (PAY2, 15 Dec 2026). One Stripe no longer has is stored as the event says.
 */
async function storeSubscription(subscription: Stripe.Subscription) {
  const userId = await subscriptionUser(subscription);
  if (!userId) return;
  const read = () => withBackoff(() => getStripe().subscriptions.retrieve(subscription.id, { expand: EXPAND_SCHEDULE }));
  const current = await read().catch((error: { code?: string }) => {
    if (error.code === "resource_missing") return subscription;
    throw error;
  });
  // A paid upgrade drops the downgrade it replaced, also when the student never came back (PAY6).
  await saveSubscription(userId, BILLING_STATUSES.has(current.status) && (await withBackoff(() => finishPaidChange(current))) ? await read() : current);
}

async function onCheckoutCompleted(event: Stripe.CheckoutSessionCompletedEvent) {
  const session = event.data.object;
  if (sessionIgnored(event, session)) return;
  if (await sessionOfDeleted(event, session)) return;
  if (isExamaxCheckout(session)) await linkCustomerToUser(session);
  const customerId = idOf(session.customer);
  if (isExamaxCheckout(session) && customerId) await preferPolish(customerId);
  received(event);
  if (billingDbEnabled() && isExamaxCheckout(session)) await storePaidCheckout(session);
}

async function onAsyncPaymentSucceeded(event: Stripe.CheckoutSessionAsyncPaymentSucceededEvent) {
  const session = event.data.object;
  if (sessionIgnored(event, session)) return;
  if (await sessionOfDeleted(event, session)) return;
  if (isExamaxCheckout(session)) await linkCustomerToUser(session);
  received(event);
  if (billingDbEnabled() && isExamaxCheckout(session)) await storePaidCheckout(session);
}

async function onAsyncPaymentFailed(event: Stripe.CheckoutSessionAsyncPaymentFailedEvent) {
  if (sessionIgnored(event, event.data.object)) return;
  // The plan stays off: nothing to write beyond the event itself.
  received(event);
}

/** A subscription started outside Checkout (the portal, the Dashboard): stored like an update. */
async function onSubscriptionCreated(event: Stripe.CustomerSubscriptionCreatedEvent) {
  if (subscriptionIgnored(event, event.data.object)) return;
  if (await subscriptionOfDeleted(event, event.data.object)) return;
  received(event);
  if (billingDbEnabled()) await storeSubscription(event.data.object);
}

async function onSubscriptionUpdated(event: Stripe.CustomerSubscriptionUpdatedEvent) {
  if (subscriptionIgnored(event, event.data.object)) return;
  if (await subscriptionOfDeleted(event, event.data.object)) return;
  received(event);
  if (billingDbEnabled()) await storeSubscription(event.data.object);
}

async function onSubscriptionDeleted(event: Stripe.CustomerSubscriptionDeletedEvent) {
  if (subscriptionIgnored(event, event.data.object)) return;
  if (await subscriptionOfDeleted(event, event.data.object)) return;
  received(event);
  // Its status is "canceled", so the plan drops to Free here: paid access ends with the subscription.
  if (billingDbEnabled()) await storeSubscription(event.data.object);
  await voidOpenInvoices(event.data.object.id);
}

/**
 * A plan change scheduled, changed or undone in the Customer Portal (PAY3): the subscription is stored again with what
 * comes next. A released schedule names its subscription in released_subscription.
 */
async function onScheduleChanged(event: Stripe.Event, schedule: Stripe.SubscriptionSchedule) {
  const id = idOf(schedule.subscription) ?? idOf(schedule.released_subscription);
  if (!id) return;
  const subscription = await withBackoff(() => getStripe().subscriptions.retrieve(id));
  if (subscriptionIgnored(event, subscription)) return;
  if (await subscriptionOfDeleted(event, subscription)) return;
  received(event);
  if (billingDbEnabled()) await storeSubscription(subscription);
}

/**
 * After the last failed retry Stripe cancels the subscription but leaves its invoice open, so Faktury would show
 * "Do zapłaty" for a plan that is gone, and paying it would restore nothing (PAY, 13 Dec 2026). Safe to repeat.
 */
async function voidOpenInvoices(subscriptionId: string) {
  const stripe = getStripe();
  const { data } = await withBackoff(() => stripe.invoices.list({ subscription: subscriptionId, status: "open", limit: 20 }));
  for (const invoice of data) if (invoice.id) await withBackoff(() => stripe.invoices.voidInvoice(invoice.id!));
}

/** Stripe's rate limit (429) is worth a short wait, up to three tries; any other error fails the event, so Stripe retries it. */
async function withBackoff<T>(call: () => Promise<T>) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await call();
    } catch (error) {
      if ((error as { type?: string }).type !== "StripeRateLimitError" || attempt === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}

async function onInvoicePaid(event: Stripe.InvoicePaidEvent) {
  const invoice = event.data.object;
  if (invoiceIgnored(event, invoice)) return;
  if (await invoiceOfDeleted(event, invoice)) return;
  received(event);
  // The period moves with customer.subscription.updated; a paid invoice only makes sure the customer is linked.
  const customerId = idOf(invoice.customer);
  const userId = invoice.parent?.subscription_details?.metadata?.supabase_user_id;
  if (billingDbEnabled() && customerId && userId && !(await userForCustomer(customerId))) await saveCustomer(userId, customerId);
}

async function onInvoicePaymentFailed(event: Stripe.InvoicePaymentFailedEvent) {
  if (invoiceIgnored(event, event.data.object)) return;
  if (await invoiceOfDeleted(event, event.data.object)) return;
  // Changes nothing: past_due arrives as customer.subscription.updated and keeps the plan through Stripe's retries;
  // if they all fail, access ends at customer.subscription.deleted.
  received(event);
}

async function onDisputeCreated(event: Stripe.ChargeDisputeCreatedEvent) {
  // Recorded in stripe_events for review; the plan is unchanged.
  received(event);
}

async function onChargeRefunded(event: Stripe.ChargeRefundedEvent) {
  // Recorded in stripe_events. A refund alone does not end a plan; canceling does.
  received(event);
}

async function onEarlyFraudWarning(event: Stripe.RadarEarlyFraudWarningCreatedEvent) {
  // Recorded in stripe_events for review; the plan is unchanged.
  received(event);
}

const HANDLED = new Set<Stripe.Event["type"]>([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "subscription_schedule.created",
  "subscription_schedule.updated",
  "subscription_schedule.released",
  "subscription_schedule.canceled",
  "invoice.paid",
  "invoice.payment_failed",
  "charge.dispute.created",
  "charge.refunded",
  "radar.early_fraud_warning.created",
]);

/**
 * Events not listed here are ignored; Stripe still gets its 200. A handler's error becomes a 500, so Stripe retries.
 * With the store on, each event is claimed once: a repeat returns without running its handler again.
 */
export async function handleStripeEvent(event: Stripe.Event) {
  if (!HANDLED.has(event.type)) return;
  if (!billingDbEnabled()) return dispatch(event);
  if (!(await claimEvent(event))) {
    console.info(`[stripe] webhook ${event.id} ${event.type} already handled`);
    return;
  }
  try {
    await dispatch(event);
  } catch (error) {
    await releaseEvent(event.id);
    throw error;
  }
}

async function dispatch(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
      return onCheckoutCompleted(event);
    case "checkout.session.async_payment_succeeded":
      return onAsyncPaymentSucceeded(event);
    case "checkout.session.async_payment_failed":
      return onAsyncPaymentFailed(event);
    case "customer.subscription.created":
      return onSubscriptionCreated(event);
    case "customer.subscription.updated":
      return onSubscriptionUpdated(event);
    case "customer.subscription.deleted":
      return onSubscriptionDeleted(event);
    case "subscription_schedule.created":
    case "subscription_schedule.updated":
    case "subscription_schedule.released":
    case "subscription_schedule.canceled":
      return onScheduleChanged(event, event.data.object);
    case "invoice.paid":
      return onInvoicePaid(event);
    case "invoice.payment_failed":
      return onInvoicePaymentFailed(event);
    case "charge.dispute.created":
      return onDisputeCreated(event);
    case "charge.refunded":
      return onChargeRefunded(event);
    case "radar.early_fraud_warning.created":
      return onEarlyFraudWarning(event);
  }
}
