import "server-only";

import type Stripe from "stripe";
import { billingDbEnabled, saveCustomer } from "@/lib/billing/store.server";
import { customerFor, syncFromStripe } from "@/lib/billing/sync.server";
import { SITE_URL } from "@/lib/seo";
import { getStripe, logStripeError } from "@/lib/stripe/client";
import { BILLING_STATUSES, createCustomer, linkCustomerToUser, preferPolish } from "@/lib/stripe/customer";
import { fromOurSide } from "@/lib/stripe/mode";
import { priceIdFor, priceInfo, type CheckoutPeriod, type CheckoutPlan } from "@/lib/stripe/plans";

/*
 * Creating a Checkout Session, and reading one back. Payment methods are not
 * named here: Stripe offers the account's default configuration, and in
 * subscription mode only the methods that can renew (card and its wallets,
 * Link, Revolut Pay, and BLIK with the account's blik_recurring_payments
 * capability; not Przelewy24). PAY, 13 Dec 2026. Automatic tax stays off
 * until there is an active tax registration.
 *
 * Trials, coupons or a portal slot in as new parameters or new small files.
 */

/** Marks the sessions this code creates, so a webhook can tell them from any other session on the account. */
const INTEGRATION_ID = "examax_upgrade_qvhtmzkr";

/** Design Rules tokens; the icon is always the production URL because Stripe must be able to fetch it, even from localhost. */
const BRANDING: Stripe.Checkout.SessionCreateParams.BrandingSettings = {
  display_name: "Examax",
  icon: { type: "url", url: `${SITE_URL}/web-app-manifest-512x512.png` },
  button_color: "#000000",
  background_color: "#0a0a0a",
  border_style: "rounded",
  font_family: "inter",
};

const LEGAL_LINE = `Płacąc, akceptujesz [Regulamin](${SITE_URL}/legal/terms) i [Politykę prywatności](${SITE_URL}/legal/privacy) Examax.`;

/** Stripe's minimum is 30 minutes; one more, so clock drift cannot get a session refused. An open session is a window for a second payment. */
const SESSION_MINUTES = 31;

/** A subscription already bills: this user's own (the plan is changed in the sheet), or one under the same e-mail that isn't provably theirs. */
export class ActiveSubscriptionError extends Error {
  constructor(readonly owner: "user" | "unknown") {
    super("The customer already has a billing subscription.");
    this.name = "ActiveSubscriptionError";
  }
}

/**
 * Who the session is for: the signed-in user, or a development guest (no
 * account, no customer; Stripe asks for the e-mail). Only the route decides a
 * guest is allowed, through devGuestCheckout(). Guest sessions are marked
 * dev_guest, and webhooks never turn them into a plan.
 */
type Buyer = { user: { id: string; email?: string } } | { devGuest: true };

/**
 * Where Stripe sends the student back: Ulepsz plan's billing page, or the onboarding's plan step (E4c):
 * paid → /dashboard/onboarding?checkout=<session id>, where the server confirms it; cancelled → the plan step again.
 */
export type CheckoutReturn = "billing" | "onboarding";

const RETURN_URLS: Record<CheckoutReturn, (origin: string) => { success_url: string; cancel_url: string }> = {
  billing: (origin) => ({ success_url: `${origin}/dashboard/settings/billing?session_id={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}/dashboard/settings/billing/plans` }),
  onboarding: (origin) => ({ success_url: `${origin}/dashboard/onboarding?checkout={CHECKOUT_SESSION_ID}`, cancel_url: `${origin}/dashboard/onboarding?checkout=cancel` }),
};

export async function createCheckoutSession({ plan, period, origin, returnTo = "billing", ...buyer }: Buyer & { plan: CheckoutPlan; period: CheckoutPeriod; origin: string; returnTo?: CheckoutReturn }) {
  const price = await priceIdFor(plan, period);
  let owner: Pick<Stripe.Checkout.SessionCreateParams, "client_reference_id" | "customer" | "metadata" | "subscription_data">;
  if ("user" in buyer) {
    const { user } = buyer;
    const { customerId, billing, othersBilling } = await customerFor(user);
    if (billing || othersBilling) throw new ActiveSubscriptionError(billing ? "user" : "unknown");
    const customer = customerId ?? (await createCustomer(user));
    // Not stored, it is still found by the user's id in its metadata, so a failed write doesn't stop the payment.
    if (billingDbEnabled()) await saveCustomer(user.id, customer).catch((error) => logStripeError("customer not stored before checkout", error));
    owner = {
      client_reference_id: user.id,
      customer,
      subscription_data: { metadata: { supabase_user_id: user.id, plan, period } },
    };
  } else {
    const metadata = { dev_guest: "true", plan, period };
    owner = { metadata, subscription_data: { metadata } };
  }

  const session = await getStripe().checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    locale: "pl",
    ...RETURN_URLS[returnTo](origin),
    ...owner,
    // Links, not consent_collection: its required checkbox removes Apple Pay and Link from the page.
    custom_text: { submit: { message: LEGAL_LINE } },
    expires_at: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
    billing_address_collection: "auto",
    // Examax stays the seller: Managed Payments removes BLIK, the black button and control of the page. Review this before live.
    managed_payments: { enabled: false },
    // Prices are PLN only, and BLIK needs PLN, so the page must not open in another currency.
    adaptive_pricing: { enabled: false },
    integration_identifier: INTEGRATION_ID,
    branding_settings: BRANDING,
    // Lets a student enter a code. It also makes Stripe use its order summary layout, with the square product image beside the plan name.
    allow_promotion_codes: true,
  });
  if (!session.url) throw new Error("Stripe returned a session without a URL.");
  if (!("user" in buyer)) return session.url;
  return onlyOpenPage(session, buyer.user);
}

/**
 * One payment page open per student (PAY10, 22 Dec 2026): two tabs or two devices each had a page that could be paid,
 * so two subscriptions and two charges. Once a new page exists, the older ones are closed; run after creating, so of
 * two made at once both sides keep the same one. A page that can't be closed was paid just now: then this one goes too.
 *
 * No separate check for a payment still settling: with our methods a page stays "open" until it is paid (BLIK too, 41 s in
 * the sandbox), and closing it then cancels that payment with nothing charged. A method that settles after its page is
 * finished (a transfer) would need one.
 */
async function onlyOpenPage(session: Stripe.Checkout.Session, user: { id: string; email?: string }) {
  const stripe = getStripe();
  const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (!customer) return session.url!;
  const open = (await stripe.checkout.sessions.list({ customer, status: "open", limit: 100 })).data.filter(isExamaxCheckout);
  const [newest, ...older] = [...open.filter(({ id }) => id !== session.id), session].sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1));
  const close = async (id: string) => {
    try {
      await stripe.checkout.sessions.expire(id);
    } catch (error) {
      // Closed by the other request, or paid: only a paid one matters, and the check below sees it.
      if ((await stripe.checkout.sessions.retrieve(id)).status === "open") throw error;
    }
  };
  await Promise.all(older.map(({ id }) => close(id)));
  const { billing } = await customerFor(user);
  if (billing) {
    await close(newest.id);
    throw new ActiveSubscriptionError("user");
  }
  return newest.url ?? session.url!;
}

export const isExamaxCheckout = (session: Stripe.Checkout.Session) => session.integration_identifier === INTEGRATION_ID;

/** A session with its subscription; null when Stripe has no such session (an id typed or cut short), or it is from the other side (live or sandbox). */
async function readSession(sessionId: string) {
  const session = await getStripe().checkout.sessions.retrieve(sessionId, { expand: ["subscription"] }).catch((error: { code?: string }) => {
    if (error.code === "resource_missing") return null;
    throw error;
  });
  return session && fromOurSide(session.livemode, process.env) ? session : null;
}

/** This user's own finished checkout, its subscription read with it; null for any other session. */
export async function ownCompletedCheckout(sessionId: string, userId: string) {
  const session = await readSession(sessionId);
  return session?.client_reference_id === userId && session.status === "complete" ? session : null;
}

/** Stores a checkout read from Stripe exactly as its webhook does (`storePaidCheckout`); whichever comes second changes nothing. */
async function storeCheckout(session: Stripe.Checkout.Session) {
  const { storePaidCheckout } = await import("@/lib/stripe/webhooks");
  await linkCustomerToUser(session);
  if (typeof session.customer === "string") await preferPolish(session.customer);
  await storePaidCheckout(session);
}

/**
 * The webhook can be late, and a student who has paid must not stay on Free meanwhile (PAY2, 15 Dec 2026). Back from
 * Checkout, their own paid one is saved from what Stripe says now, and then every subscription of theirs (PAY4: also
 * when one was stored already, since an older row can be out of date). The caller has checked whose session it is;
 * an unpaid one (BLIK, a transfer) still waits for async_payment_succeeded.
 */
export async function storeLateCheckout(session: Stripe.Checkout.Session, userId: string) {
  if (!billingDbEnabled() || !isExamaxCheckout(session) || session.metadata?.dev_guest === "true" || session.payment_status === "unpaid") return;
  await storeCheckout(session);
  await syncFromStripe(userId);
}

/** "refused": not paid, or not this student's. "ended": paid once, but its subscription no longer bills (an old address opened again). */
export type CheckoutConfirmation = { status: "paid" | "pending"; plan: CheckoutPlan; period: CheckoutPeriod } | { status: "refused" | "ended" };

/**
 * E4c: a checkout the onboarding came back from. Retrieved on the server by its id — nothing from the return URL is
 * trusted beyond the id — and accepted only when it is a session this code made, for this user, complete and
 * paid. Then it is stored exactly as the webhook stores it (lib/stripe/webhooks.ts `storePaidCheckout`: the customer,
 * the subscription, user_plans), so whichever arrives first, the second changes nothing. Paid later (BLIK, a
 * transfer) is "pending": async_payment_succeeded's webhook grants the plan. The plan and period are the subscription's
 * own, as it is now. Anything unreadable throws: a payment that may have gone through is never called refused (PAY7).
 */
export async function confirmCheckout(sessionId: string, userId: string): Promise<CheckoutConfirmation> {
  const session = await readSession(sessionId);
  if (!session || !isExamaxCheckout(session) || session.client_reference_id !== userId || session.metadata?.dev_guest === "true") return { status: "refused" };
  if (session.status !== "complete") return { status: "refused" };
  const subscription = typeof session.subscription === "object" ? session.subscription : null;
  const bought = priceInfo(subscription?.items.data[0]?.price);
  if (!subscription || !bought) throw new Error(`checkout ${session.id} has no subscription this app sells`);
  if (session.payment_status === "unpaid") return subscription.status === "incomplete_expired" || subscription.status === "canceled" ? { status: "refused" } : { status: "pending", ...bought };
  await storeCheckout(session);
  if (billingDbEnabled()) await syncFromStripe(userId);
  return BILLING_STATUSES.has(subscription.status) ? { status: "paid", ...bought } : { status: "ended" };
}
