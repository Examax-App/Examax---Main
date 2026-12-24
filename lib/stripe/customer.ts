import "server-only";

import { createHash } from "node:crypto";
import type Stripe from "stripe";
import { billingDbEnabled, customerOfUser, saveCustomer } from "@/lib/billing/store.server";
import { getStripe } from "@/lib/stripe/client";

/*
 * Whose Stripe customer is whose. Every billing route finds the customer through here (lib/billing/sync.server.ts
 * `customerFor`, PAY7), so no two screens can disagree about whether a subscription exists.
 */

export const USER_ID_KEY = "supabase_user_id";
/** A subscription in one of these is still billing, so a second checkout would charge twice. */
export const BILLING_STATUSES: ReadonlySet<Stripe.Subscription.Status> = new Set(["active", "trialing", "past_due"]);

const isBilling = (customer: Stripe.Customer) => customer.subscriptions?.data.some((subscription) => BILLING_STATUSES.has(subscription.status)) ?? false;

/**
 * Whether the customer is provably this user's: it carries their id, or it has no owner yet and one of its
 * subscriptions carries it, which only our server writes, at checkout. The same e-mail proves nothing.
 */
const isOwn = (customer: Stripe.Customer, userId: string) => {
  const owner = customer.metadata[USER_ID_KEY];
  return owner ? owner === userId : (customer.subscriptions?.data.some((subscription) => subscription.metadata[USER_ID_KEY] === userId) ?? false);
};

export type FoundCustomer = {
  /** This user's own customer, linked and stored by now; null when they have none. */
  customerId: string | null;
  /** That customer has a subscription that bills, so a second checkout would charge twice. */
  billing: boolean;
  /** The customer wasn't the stored one: its subscriptions may not be stored either. */
  repaired: boolean;
  /** A billing subscription under the same e-mail that isn't provably theirs: never linked, but it blocks a second one. */
  othersBilling: boolean;
};

/**
 * This user's customer: the stored one when it bills, else any of theirs that does, by the id on the customer or, for
 * the same e-mail, on its subscription. Search can miss a new customer, and list a deleted one, for about a minute; the
 * list by e-mail does neither, so it comes first.
 */
export async function findCustomer(user: { id: string; email?: string }): Promise<FoundCustomer> {
  const stripe = getStripe();
  const read = async (id: string) => {
    const customer = await stripe.customers.retrieve(id, { expand: ["subscriptions"] }).catch((error: { code?: string }) => {
      if (error.code === "resource_missing") return null;
      throw error;
    });
    return customer && !customer.deleted ? customer : null;
  };
  const storedId = billingDbEnabled() ? await customerOfUser(user.id) : null;
  const stored = storedId ? await read(storedId) : null;
  if (stored && isBilling(stored)) return { customerId: stored.id, billing: true, repaired: false, othersBilling: false };

  const [bySearch, byEmail] = await Promise.all([
    stripe.customers.search({ query: `metadata['${USER_ID_KEY}']:'${user.id.replace(/[\\']/g, "\\$&")}'`, limit: 10 }),
    user.email ? stripe.customers.list({ email: user.email, limit: 10, expand: ["data.subscriptions"] }) : null,
  ]);
  const listed = byEmail?.data ?? [];
  const searched = await Promise.all(bySearch.data.filter((match) => !listed.some((customer) => customer.id === match.id)).map((match) => read(match.id)));
  const own = [...listed, ...searched].filter((customer) => customer !== null).filter((customer) => isOwn(customer, user.id));
  const found = own.find(isBilling) ?? stored ?? own[0] ?? null;
  const billing = found ? isBilling(found) : false;
  if (found && found.id !== storedId) {
    if (!found.metadata[USER_ID_KEY]) await stripe.customers.update(found.id, { metadata: { [USER_ID_KEY]: user.id } });
    if (billingDbEnabled()) await saveCustomer(user.id, found.id);
  }
  return { customerId: found?.id ?? null, billing, repaired: found !== null && found.id !== storedId, othersBilling: !billing && listed.some((customer) => !isOwn(customer, user.id) && isBilling(customer)) };
}

/**
 * A customer of this user's own, made before the payment (PAY7, 16 Dec 2026): any later read from Stripe then finds
 * what they paid, even when the page they came back to never ran. Two clicks at once make one customer.
 */
export async function createCustomer(user: { id: string; email?: string }) {
  const stripe = getStripe();
  const details: Stripe.CustomerCreateParams = { email: user.email, preferred_locales: ["pl"], metadata: { [USER_ID_KEY]: user.id } };
  const key = `examax-customer-${createHash("sha256").update(`${user.id}:${user.email ?? ""}`).digest("hex")}`;
  // For a day a key answers with its first customer, even one deleted since: the next key then follows from that one.
  for (let idempotencyKey = key; ; ) {
    const { id } = await stripe.customers.create(details, { idempotencyKey });
    if (!(await stripe.customers.retrieve(id)).deleted) return id;
    idempotencyKey = `${key}-${id}`;
  }
}

/**
 * Invoices, receipts, Stripe's e-mails and proration lines follow the customer's preferred_locales, which Checkout
 * copies from the browser (an English browser got English invoices). Every Examax customer is Polish (PAY, 13 Dec 2026).
 */
export async function preferPolish(customerId: string) {
  await getStripe().customers.update(customerId, { preferred_locales: ["pl"] });
}

/** Records whose customer this is, once. Safe to repeat, and never takes a customer from another user. */
export async function linkCustomerToUser(session: Stripe.Checkout.Session) {
  const userId = session.client_reference_id;
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (!userId || !customerId) return;

  const stripe = getStripe();
  const customer = await stripe.customers.retrieve(customerId);
  if (customer.deleted) return;
  const owner = customer.metadata[USER_ID_KEY];
  if (owner === userId) return;
  if (owner) {
    console.warn(`[stripe] customer ${customerId} is linked to another user; left as it is`);
    return;
  }
  await stripe.customers.update(customerId, { metadata: { [USER_ID_KEY]: userId } });
}
