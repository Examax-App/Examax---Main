import "server-only";

import type Stripe from "stripe";
import { PAYMENT_HOSTS, changeKind, type ChangeAnswer, type ChangePreview, type ChangeState, type ChangeTarget, type PaidPlan } from "@/lib/billing/change";
import { endsWithPeriod } from "@/lib/billing/ending";
import { EXPAND_SCHEDULE, nextPlanOf } from "@/lib/billing/next";
import { CHANGE_KEY, RELEASE_KEY, dropPendingChange, finishPaidChange, pendingPayment } from "@/lib/billing/settle.server";
import { customerFor, syncFromStripe } from "@/lib/billing/sync.server";
import { getStripe, logStripeError } from "@/lib/stripe/client";
import { BILLING_STATUSES } from "@/lib/stripe/customer";
import { priceIdFor, priceInfo } from "@/lib/stripe/plans";

/*
 * Changing a paid plan without the Customer Portal (PAY6, 16 Dec 2026); the rule is lib/billing/change.ts.
 *
 * An upgrade is a pending update (`pending_if_incomplete`): Stripe invoices it now and changes the plan only once that
 * invoice is paid, whatever the payment method, so a refused card or an abandoned 3-D Secure changes nothing, and a
 * downgrade or cancellation set earlier is still there. 3-D Secure is confirmed here with a return_url and the browser
 * redirected: no Stripe.js. BLIK's mandate only takes off-session payments and settles later ("processing").
 *
 * Amounts always come from Stripe's preview. The student confirms the amount they saw; the preview is made again and
 * any difference charges nothing. Stripe refuses a proration_date when a new year starts today, so only that case can
 * move by a grosz between the last preview and the charge.
 */

/** The preview's moment is kept for the charge this long; afterwards the student sees a fresh amount. */
const PREVIEW_SECONDS = 10 * 60;
/** Stripe's smallest charge in PLN. Below it the invoice counts as paid, nothing is taken, and the amount goes to the next one. */
const SMALLEST_CHARGE = 200;

export type Confirmation = { id: string; amount: number; prorationDate: number | null };
type Context = { userId: string; subscription: Stripe.Subscription; item: Stripe.SubscriptionItem; current: PaidPlan };

const iso = (seconds: number) => new Date(seconds * 1000).toISOString();
const nowSeconds = () => Math.floor(Date.now() / 1000);
const scheduleId = (subscription: Stripe.Subscription) => (typeof subscription.schedule === "string" ? subscription.schedule : (subscription.schedule?.id ?? null));
const isEnding = ({ subscription, item }: Context) => endsWithPeriod(subscription, item.current_period_end);

type User = { id: string; email?: string };

/** This user's own billing subscription; null only when nothing bills. */
async function load(user: User): Promise<Context | null> {
  const { customerId: customer, billing: bills } = await customerFor(user);
  if (!customer || !bills) return null;
  const stripe = getStripe();
  const { data } = await stripe.subscriptions.list({ customer, status: "all", limit: 20 });
  const billing = data.find((subscription) => BILLING_STATUSES.has(subscription.status));
  if (!billing) return null;
  const read = () => stripe.subscriptions.retrieve(billing.id, { expand: EXPAND_SCHEDULE });
  let subscription = await read();
  // An earlier paid upgrade may still have its replaced schedule attached; nothing new is built on top of that.
  if (await finishPaidChange(subscription)) subscription = await read();
  const item = subscription.items.data[0];
  const current = priceInfo(item?.price);
  // Paid for, so never "no subscription": a price this app doesn't sell is an error to look into.
  if (!item || !current) throw new Error(`subscription ${subscription.id} has a price this app doesn't sell`);
  return { userId: user.id, subscription, item, current };
}

async function stateOf(context: Context): Promise<ChangeState> {
  const pending = await pendingPayment(context.subscription);
  return {
    current: context.current,
    periodEnd: iso(context.item.current_period_end),
    pastDue: context.subscription.status === "past_due",
    ending: isEnding(context),
    next: nextPlanOf(context.subscription) ?? null,
    processing: pending?.intent?.status === "processing",
  };
}

async function payPreview({ subscription, item }: Context, target: PaidPlan, newYear: boolean, prorationDate: number): Promise<Extract<ChangePreview, { kind: "pay" }>> {
  const price = await priceIdFor(target.plan, target.period);
  const invoice = await getStripe().invoices.createPreview({
    subscription: subscription.id,
    subscription_details: {
      items: [{ id: item.id, price }],
      proration_behavior: "always_invoice",
      ...(newYear ? { billing_cycle_anchor: { type: "now" } } : { proration_date: prorationDate }),
      // The upgrade renews again, so the preview must not prorate to the cancellation. Reads only: nothing is cleared here.
      ...(subscription.cancel_at_period_end ? { cancel_at_period_end: false } : endsWithPeriod(subscription, item.current_period_end) ? { cancel_at: "" as const } : {}),
    },
  });
  const charged = invoice.lines.data.filter((line) => line.amount > 0);
  const credited = invoice.lines.data.filter((line) => line.amount < 0);
  const sum = (lines: Stripe.InvoiceLineItem[]) => lines.reduce((total, line) => total + line.amount, 0);
  return {
    kind: "pay",
    amount: invoice.amount_due,
    carried: invoice.amount_due > 0 && invoice.amount_due < SMALLEST_CHARGE,
    price: sum(charged),
    credit: -sum(credited),
    newYear,
    nextPayment: iso(newYear ? Math.max(...charged.map((line) => line.period.end)) : item.current_period_end),
    prorationDate: newYear ? null : prorationDate,
  };
}

async function previewOf(context: Context, target: ChangeTarget, prorationDate = nowSeconds()): Promise<ChangePreview | null> {
  const end = iso(context.item.current_period_end);
  if (target === "free") return { kind: "free", until: end };
  if (target === "keep") return { kind: "keep", nextPayment: end };
  const kind = changeKind(context.current, target);
  if (kind === "period-end") return { kind: "period-end", from: end };
  if (kind === "now" || kind === "new-year") return payPreview(context, target, kind === "new-year", prorationDate);
  return null;
}

/* ── The changes that charge nothing ─────────────────────────────────────── */

const setEnding = (subscription: Stripe.Subscription) => getStripe().subscriptions.update(subscription.id, { cancel_at_period_end: true });
/** Both forms of a cancellation (lib/billing/ending.ts). */
const clearEnding = (subscription: Stripe.Subscription) => getStripe().subscriptions.update(subscription.id, subscription.cancel_at_period_end ? { cancel_at_period_end: false } : { cancel_at: "" });

/** The new plan from the period's end: a schedule whose first phase is what is paid now. Replaces one already there. */
async function schedulePlan({ subscription, item }: Context, price: string) {
  const stripe = getStripe();
  const existing = scheduleId(subscription);
  const schedule = existing ? await stripe.subscriptionSchedules.retrieve(existing) : await stripe.subscriptionSchedules.create({ from_subscription: subscription.id });
  const start = schedule.current_phase?.start_date ?? schedule.phases[0].start_date;
  // Given to both phases: a phase without its own discounts falls back to the customer's.
  const discounts = subscription.discounts.map((discount) => ({ discount: typeof discount === "string" ? discount : discount.id }));
  const shared = { proration_behavior: "none" as const, metadata: subscription.metadata, ...(discounts.length ? { discounts } : {}) };
  try {
    await stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: "release",
      phases: [
        { items: [{ price: item.price.id }], start_date: start, end_date: item.current_period_end, ...shared },
        { items: [{ price }], ...shared },
      ],
    });
  } catch (error) {
    if (!existing) await stripe.subscriptionSchedules.release(schedule.id).catch(() => {});
    throw error;
  }
}

async function cancelAtEnd(context: Context) {
  if (isEnding(context)) return;
  const { subscription } = context;
  const schedule = scheduleId(subscription);
  const next = nextPlanOf(subscription);
  // Stripe takes no cancellation on a scheduled subscription, so the schedule goes first, and comes back if cancelling fails.
  if (schedule) await getStripe().subscriptionSchedules.release(schedule);
  try {
    await setEnding(subscription);
  } catch (error) {
    if (next) await schedulePlan({ ...context, subscription: { ...subscription, schedule: null } }, await priceIdFor(next.plan, next.period));
    throw error;
  }
}

async function changeAtEnd(context: Context, target: PaidPlan) {
  const price = await priceIdFor(target.plan, target.period);
  const ending = isEnding(context);
  if (ending) await clearEnding(context.subscription);
  try {
    await schedulePlan(context, price);
  } catch (error) {
    // Never leave a cancelled plan renewing because the change after it failed.
    if (ending) await setEnding(context.subscription);
    throw error;
  }
}

async function keepPlan(context: Context) {
  const schedule = scheduleId(context.subscription);
  if (schedule) await getStripe().subscriptionSchedules.release(schedule);
  if (isEnding(context)) await clearEnding(context.subscription);
}

/* ── An upgrade ──────────────────────────────────────────────────────────── */

const codeOf = (error: unknown) => (error as { code?: string }).code;

/** Where the change's payment stands, moved on as far as the server can take it. */
async function advance(subscription: Stripe.Subscription, returnUrl: string): Promise<ChangeAnswer> {
  const pending = await pendingPayment(subscription);
  // Nothing pending: paid, and the plan is changed.
  if (!pending || pending.invoice.status === "paid") return { status: "done" };
  const { invoice } = pending;
  let { intent } = pending;
  const stripe = getStripe();

  // BLIK: the saved mandate only takes a payment marked off-session.
  if (intent?.status === "requires_confirmation") {
    try {
      intent = await stripe.paymentIntents.confirm(intent.id, { off_session: true });
    } catch (error) {
      logStripeError("plan change payment not confirmed", error);
      intent = await stripe.paymentIntents.retrieve(intent.id);
    }
  }
  if (intent?.status === "processing" || intent?.status === "succeeded") return { status: "processing" };
  if (intent?.status === "requires_action") {
    let url: string | null | undefined;
    try {
      url = (await stripe.paymentIntents.confirm(intent.id, { return_url: returnUrl })).next_action?.redirect_to_url?.url;
    } catch (error) {
      logStripeError("3-D Secure not started", error);
    }
    url ??= invoice.hosted_invoice_url;
    if (url && PAYMENT_HOSTS.has(new URL(url).host)) return { status: "redirect", url };
  }
  await dropPendingChange(invoice);
  return { status: "declined" };
}

async function upgrade(context: Context, target: PaidPlan, newYear: boolean, confirmation: Confirmation, returnUrl: string): Promise<ChangeAnswer> {
  const { item } = context;
  let { subscription } = context;
  const stripe = getStripe();

  const pending = await pendingPayment(subscription);
  if (pending) {
    if (pending.intent?.status === "processing" || pending.intent?.status === "succeeded") return { status: "processing" };
    // The same confirmation again (a second click, a retried request): carry its payment on, never start another.
    if (subscription.pending_update?.metadata?.[CHANGE_KEY] === confirmation.id) return advance(subscription, returnUrl);
  }

  const now = nowSeconds();
  const shownAt = confirmation.prorationDate;
  const fresh = newYear || (shownAt !== null && shownAt <= now && shownAt >= now - PREVIEW_SECONDS && shownAt >= item.current_period_start);
  const pinned = newYear || !fresh ? now : shownAt!;
  const preview = await payPreview(context, target, newYear, pinned);
  // An old preview is always made anew, even for the same amount: one confirmation id stands for one moment.
  if (!fresh || preview.amount !== confirmation.amount) return { status: "changed", preview };

  // An earlier change left unpaid (3-D Secure abandoned) goes before the new one is made.
  if (pending) await dropPendingChange(pending.invoice);
  // A pending update can clear cancel_at_period_end but not the portal's cancel_at, so that one is first written as the
  // other: the subscription still ends on the same day until the upgrade is paid.
  const ending = isEnding(context);
  if (ending && !subscription.cancel_at_period_end) subscription = await setEnding(subscription);

  const schedule = scheduleId(context.subscription);
  try {
    subscription = await stripe.subscriptions.update(
      subscription.id,
      {
        items: [{ id: item.id, price: await priceIdFor(target.plan, target.period) }],
        proration_behavior: "always_invoice",
        payment_behavior: "pending_if_incomplete",
        ...(newYear ? { billing_cycle_anchor: { type: "now" } } : { proration_date: pinned }),
        ...(ending ? { cancel_at_period_end: false } : {}),
        metadata: { [CHANGE_KEY]: confirmation.id, ...(schedule ? { [RELEASE_KEY]: schedule } : {}) },
      },
      { idempotencyKey: `examax-change-${subscription.id}-${confirmation.id}` },
    );
  } catch (error) {
    if (codeOf(error) === "idempotency_key_in_use") return { status: "busy" };
    if ((error as { param?: string }).param === "payment_behavior" || codeOf(error) === "payment_method_not_available") {
      logStripeError("plan change refused for this payment method", error);
      return { status: "unsupported" };
    }
    throw error;
  }
  const answer = await advance(subscription, returnUrl);
  if (answer.status === "done") await finishPaidChange(await stripe.subscriptions.retrieve(subscription.id));
  return answer;
}

/* ── The route's three calls ─────────────────────────────────────────────── */

/** What the sheet opens on; null without a subscription of their own. */
export async function changeState(user: User): Promise<ChangeAnswer | null> {
  const context = await load(user);
  return context && { status: "state", state: await stateOf(context) };
}

/** What the change would do and cost; "refused" for one that isn't offered. Changes nothing. */
export async function previewChange(user: User, target: ChangeTarget): Promise<ChangeAnswer | "refused" | null> {
  const context = await load(user);
  if (!context) return null;
  if (context.subscription.status === "past_due" && target !== "free") return { status: "past-due" };
  const preview = await previewOf(context, target);
  return preview ? { status: "preview", preview } : "refused";
}

export async function confirmChange(user: User, target: ChangeTarget, confirmation: Confirmation, returnUrl: string): Promise<ChangeAnswer | "refused" | null> {
  const context = await load(user);
  if (!context) return null;
  if (context.subscription.status === "past_due" && target !== "free") return { status: "past-due" };

  let answer: ChangeAnswer = { status: "done" };
  const kind = typeof target === "string" ? target : changeKind(context.current, target);
  if (kind === "not-offered") return "refused";
  if (kind === "now" || kind === "new-year") answer = await upgrade(context, target as PaidPlan, kind === "new-year", confirmation, returnUrl);
  // "current" is a confirmation sent twice: the first one has already made the change.
  else if (kind !== "current") {
    const pending = await pendingPayment(context.subscription);
    if (pending?.intent?.status === "processing") return { status: "processing" };
    if (pending) await dropPendingChange(pending.invoice);
    if (kind === "free") await cancelAtEnd(context);
    else if (kind === "keep") await keepPlan(context);
    else await changeAtEnd(context, target as PaidPlan);
  }
  // The change is made by now; a failed write here is caught up by the webhook or the next sync.
  if (answer.status === "done") await syncFromStripe(user.id).catch((error) => logStripeError("plan not synced after a change", error));
  return answer;
}
