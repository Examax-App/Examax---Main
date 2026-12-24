import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";
import { endsWithPeriod } from "@/lib/billing/ending";
import { nextPlanOf, type NextPlan } from "@/lib/billing/next";
import { createAdminClient } from "@/lib/supabase/admin";
import { priceInfo } from "@/lib/stripe/plans";

/*
 * Where Stripe's webhooks are written (round 2026-11-21, B2): stripe_events,
 * billing_customers, subscriptions and user_plans (docs/database/SCHEMA.md §4a).
 *
 * Off unless BILLING_DB_ENABLED=true (server-only); off, the webhooks only log,
 * as before. The users live in production's auth and production has none of
 * these tables yet, so the store has its own target: EXAMAX_BILLING_DB_URL and
 * EXAMAX_BILLING_DB_SECRET, read here only (the local stack or a dev project),
 * required outside production. In production without them it uses the app's
 * admin client (Main), once Main has the tables (docs/private/production-rollout.md).
 * The app's own Supabase env is never changed for this.
 *
 * Every write is idempotent: the event row is claimed first, and the rest are
 * upserts keyed on Stripe's ids.
 */

/** On with BILLING_DB_ENABLED=true; always on under `next dev`, where it writes to examax-dev (E4c, 2 Dec 2026). */
export const billingDbEnabled = () => process.env.BILLING_DB_ENABLED === "true" || process.env.NODE_ENV === "development";

let client: SupabaseClient | null = null;
/**
 * Production uses the app's admin client (Main), once Main has the tables. Anywhere else an explicit
 * EXAMAX_BILLING_DB_URL and EXAMAX_BILLING_DB_SECRET are required: the admin client is Main's, so falling back
 * to it from development would write billing rows to production.
 */
async function db() {
  if (client) return client;
  const url = process.env.EXAMAX_BILLING_DB_URL;
  const secret = process.env.EXAMAX_BILLING_DB_SECRET;
  if (url && secret) client = createClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
  else if (process.env.NODE_ENV === "production") client = createAdminClient();
  // Under `next dev`: examax-dev, where every dashboard row lives (its own .env.examax-dev; never Main's env).
  else if (process.env.NODE_ENV === "development") client = (await (await import("@/lib/dashboard/data/account.server")).serviceDb()) as unknown as SupabaseClient;
  else throw new Error("BILLING_DB_ENABLED is on outside production and development without EXAMAX_BILLING_DB_URL and EXAMAX_BILLING_DB_SECRET; refusing to fall back to the app's (production) Supabase.");
  return client;
}

const UNIQUE_VIOLATION = "23505";

/** Claims an event: true the first time, false when it was already handled (Stripe's retry or a duplicate). */
export async function claimEvent(event: Pick<Stripe.Event, "id" | "type">) {
  const { error } = await (await db()).from("stripe_events").insert({ id: event.id, type: event.type });
  if (!error) return true;
  if (error.code === UNIQUE_VIOLATION) return false;
  throw new Error(`stripe_events insert failed: ${error.code}`);
}

/** Gives an event back when its handler failed, so Stripe's retry runs it again. */
export async function releaseEvent(id: string) {
  const { error } = await (await db()).from("stripe_events").delete().eq("id", id);
  if (error) throw new Error(`stripe_events delete failed: ${error.code}`);
}

export async function saveCustomer(userId: string, customerId: string) {
  const { error } = await (await db()).from("billing_customers").upsert({ user_id: userId, stripe_customer_id: customerId }, { onConflict: "user_id" });
  if (error) throw new Error(`billing_customers upsert failed: ${error.code}`);
}

/** This user's stored Stripe customer; null when none is linked yet. */
export async function customerOfUser(userId: string) {
  const { data, error } = await (await db()).from("billing_customers").select("stripe_customer_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`billing_customers read failed: ${error.code}`);
  return (data?.stripe_customer_id as string | undefined) ?? null;
}

/**
 * The plan row agreeing with the billing subscription (PAY4, 16 Dec 2026): a user_plans row that says otherwise
 * (the dev panel's switch over a paying account, a missed write) is set to the subscription's plan. Returns the
 * plan the account has, or null when no subscription bills, and then the row stays as it is.
 */
export async function healPlan(userId: string, current: "free" | "pro" | "max" | null) {
  const billing = await storedPlan(userId);
  if (!billing?.status || billing.plan === "free") return null;
  if (current !== billing.plan) {
    const { error } = await (await db()).from("user_plans").upsert({ user_id: userId, plan: billing.plan, source: "stripe", updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) throw new Error(`user_plans upsert failed: ${error.code}`);
  }
  return billing.plan;
}

/** The user behind a Stripe customer, from the stored link; null when there is none yet. */
export async function userForCustomer(customerId: string) {
  const { data, error } = await (await db()).from("billing_customers").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
  if (error) throw new Error(`billing_customers read failed: ${error.code}`);
  return (data?.user_id as string | undefined) ?? null;
}

/**
 * Whether the student's account still exists. Only Supabase's own "not found" means deleted; any other failure throws,
 * so nothing is ended on a guess. In production always the app's own accounts, whatever the billing store points at.
 */
export async function userExists(userId: string) {
  const client = process.env.NODE_ENV === "production" ? createAdminClient() : await db();
  const { data, error } = await client.auth.admin.getUserById(userId);
  if (!error) return Boolean(data.user);
  if (error.status === 404 && error.code === "user_not_found") return false;
  throw new Error(`user lookup failed: ${error.code ?? error.status ?? "unknown"}`);
}

/** What a subscription status does to the plan: on, off, or nothing (past_due keeps it through Stripe's retries). */
function planFromStatus(status: Stripe.Subscription.Status, plan: "pro" | "max"): "free" | "pro" | "max" | null {
  if (status === "active" || status === "trialing") return plan;
  if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") return "free";
  return null;
}

/**
 * Upserts the subscription and sets the user's plan from it. A price this app doesn't sell is logged and left alone.
 * Returns the plan written, or null when the plan was left as it was.
 */
export async function saveSubscription(userId: string, subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  const info = priceInfo(item?.price);
  if (!item || !info) {
    console.warn(`[billing] subscription ${subscription.id} has a price this app doesn't sell; left alone`);
    return null;
  }
  const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
  await saveCustomer(userId, customerId);
  // Unknown (the schedule came as an id): the stored one stays.
  const next = nextPlanOf(subscription);
  const { error } = await (await db())
    .from("subscriptions")
    .upsert(
      {
        id: subscription.id,
        user_id: userId,
        status: subscription.status,
        price_id: item.price.id,
        plan: info.plan,
        period: info.period,
        current_period_end: item.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
        cancel_at_period_end: endsWithPeriod(subscription, item.current_period_end),
        ...(next === undefined ? {} : { next_plan: next?.plan ?? null, next_period: next?.period ?? null }),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
  if (error) throw new Error(`subscriptions upsert failed: ${error.code}`);

  const plan = planFromStatus(subscription.status, info.plan);
  if (!plan) return null;
  // An old subscription ending (a late webhook) never takes away the plan another, still billing subscription gives.
  if (plan === "free") {
    const { data: others, error: othersError } = await (await db()).from("subscriptions").select("id").eq("user_id", userId).neq("id", subscription.id).in("status", ["active", "trialing", "past_due"]).limit(1);
    if (othersError) throw new Error(`subscriptions read failed: ${othersError.code}`);
    if (others?.length) return null;
  }
  const { error: planError } = await (await db()).from("user_plans").upsert({ user_id: userId, plan, source: "stripe" }, { onConflict: "user_id" });
  if (planError) throw new Error(`user_plans upsert failed: ${planError.code}`);
  return plan;
}

/** `status` is the billing subscription's: "past_due" while Stripe retries a failed renewal (the plan is kept), null on Free. `next` is the plan scheduled from periodEnd on. */
export type StoredBilling = { plan: "free" | "pro" | "max"; status: "active" | "trialing" | "past_due" | null; periodEnd: string | null; cancelAtPeriodEnd: boolean; next: NextPlan | null };

/** The plan from the stored subscriptions: the newest billing one's, "free" when none bills, null when none is stored. */
export async function storedPlan(userId: string): Promise<StoredBilling | null> {
  const { data, error } = await (await db()).from("subscriptions").select("status, plan, current_period_end, cancel_at_period_end, next_plan, next_period").eq("user_id", userId).order("updated_at", { ascending: false }).limit(10);
  if (error) throw new Error(`subscriptions read failed: ${error.code}`);
  if (!data?.length) return null;
  const billing = data.find((row) => row.status === "active" || row.status === "trialing" || row.status === "past_due");
  if (!billing) return { plan: "free", status: null, periodEnd: null, cancelAtPeriodEnd: false, next: null };
  return { plan: billing.plan as "pro" | "max", status: billing.status as "active" | "trialing" | "past_due", periodEnd: billing.current_period_end as string | null, cancelAtPeriodEnd: !!billing.cancel_at_period_end, next: billing.next_plan && billing.next_period ? ({ plan: billing.next_plan, period: billing.next_period } as NextPlan) : null };
}
