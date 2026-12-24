import { endsWithPeriod } from "@/lib/billing/ending";
import type { StoredBilling } from "@/lib/billing/store.server";
import type { SyncResult } from "@/lib/billing/sync.server";

/*
 * Whether an account may be deleted without Stripe charging it afterwards (PAY10, 22 Dec 2026). Stripe is asked,
 * not only our tables: a payment may not be stored yet. Anything that can't be read throws, and the account stays.
 */

/** What Stripe says about one subscription, as far as deleting needs it. */
export type DeletionSubscription = {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  cancel_at: number | null;
  items: { data: Array<{ current_period_end: number }> };
};

export type DeletionDeps = {
  /** The user's own Stripe customer, null when they have none. */
  customer: () => Promise<string | null>;
  openCheckouts: (customer: string) => Promise<string[]>;
  expireCheckout: (session: string) => Promise<unknown>;
  sync: () => Promise<SyncResult>;
  subscriptions: (customer: string) => Promise<DeletionSubscription[]>;
  stored: () => Promise<StoredBilling | null>;
};

/**
 * `block` "renews": Stripe would charge again; "processing": a first payment hasn't settled; null: the account may go.
 * `toEnd`: the subscriptions still running then, ended at Stripe once the account is gone, so a portal page left open
 * can't bring one back.
 */
export type DeletionCheck = { block: "renews" | "processing" } | { block: null; toEnd: string[] };

const OVER = new Set(["canceled", "incomplete_expired"]);

/** Charges again: billing and not ending. A failed renewal does too, even when cancelled: Stripe is still retrying it. */
const renews = ({ status, cancel_at_period_end, cancel_at, items }: DeletionSubscription) =>
  status === "past_due" || ((status === "active" || status === "trialing") && !endsWithPeriod({ cancel_at_period_end, cancel_at }, items.data[0]?.current_period_end));

export async function deletionBlock(deps: DeletionDeps): Promise<DeletionCheck> {
  const customer = await deps.customer();
  // Open payment pages first: one paid before it could be expired is then seen by the reads below. Stripe refuses to
  // expire a page just paid, which throws, so the account stays.
  if (customer) for (const session of await deps.openCheckouts(customer)) await deps.expireCheckout(session);
  if ((await deps.sync()) === "off") throw new Error("billing is off: Stripe can't be asked");
  const subscriptions = customer ? await deps.subscriptions(customer) : [];
  if (subscriptions.some(renews)) return { block: "renews" };
  if (subscriptions.some(({ status }) => status === "incomplete")) return { block: "processing" };
  const stored = await deps.stored();
  if (stored?.status && (stored.status === "past_due" || !stored.cancelAtPeriodEnd)) return { block: "renews" };
  return { block: null, toEnd: subscriptions.filter(({ status }) => !OVER.has(status)).map(({ id }) => id) };
}

/** Ends each subscription; one that fails doesn't stop the rest. Returns how many failed. */
export async function endAll(ids: string[], end: (id: string) => Promise<unknown>) {
  const results = await Promise.allSettled(ids.map((id) => end(id)));
  return results.filter((result) => result.status === "rejected").length;
}
