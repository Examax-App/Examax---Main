import "server-only";

import type Stripe from "stripe";
import { customerFor } from "@/lib/billing/sync.server";
import { getStripe } from "@/lib/stripe/client";
import { BILLING_STATUSES } from "@/lib/stripe/customer";

/** Where the portal opens: its home, straight on the plan switch, or on the card (PAY, 13 Dec 2026). */
export type PortalFlow = "home" | "update" | "payment";
export const isPortalFlow = (value: unknown): value is PortalFlow => value === "home" || value === "update" || value === "payment";

/**
 * A Customer Portal session for this user, where they switch plan, change their card or
 * cancel. Null when they have no customer: only one carrying their ID counts,
 * never an e-mail match, because an e-mail proves no ownership of the billing.
 * "update" without a billing subscription falls back to the portal's home.
 * `limited` (payments off): only cancelling or the card, as Stripe's single-action pages that lead straight back here,
 * because an upgrade in the portal is charged at once. Null too when there is nothing left to cancel.
 */
export async function createPortalSession({ user, origin, flow = "home", limited = false }: { user: { id: string; email?: string }; origin: string; flow?: PortalFlow; limited?: boolean }) {
  const { customerId } = await customerFor(user);
  if (!customerId) return null;
  const stripe = getStripe();
  // The app recognises the way back and reads the subscription from Stripe before showing the plan (PAY4).
  const return_url = `${origin}/dashboard/settings/billing?billing=updated`;
  let flow_data: Stripe.BillingPortal.SessionCreateParams.FlowData | undefined;
  const back = { type: "redirect", redirect: { return_url } } as const;
  const subscription = async () => (await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 10 })).data.find((candidate) => BILLING_STATUSES.has(candidate.status));
  if (flow === "payment") flow_data = { type: "payment_method_update", ...(limited ? { after_completion: back } : {}) };
  else if (limited) {
    const billing = await subscription();
    if (!billing || billing.cancel_at_period_end || billing.cancel_at) return null;
    flow_data = { type: "subscription_cancel", subscription_cancel: { subscription: billing.id }, after_completion: back };
  } else if (flow === "update") {
    const billing = await subscription();
    if (billing) flow_data = { type: "subscription_update", subscription_update: { subscription: billing.id }, after_completion: back };
  }
  const session = await stripe.billingPortal.sessions.create({ customer: customerId, locale: "pl", return_url, ...(flow_data ? { flow_data } : {}) });
  return session.url;
}
