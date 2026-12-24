/*
 * Replays the ten webhook events of the README's `stripe listen` list through
 * handleStripeEvent twice, against the LOCAL Supabase stack, and checks that
 * each is stored once and the plan follows the subscription (round
 * 2026-11-21, B2).
 *
 *   pnpm billing:replay
 *
 * It refuses any database but 127.0.0.1 / localhost. It reads the sandbox key
 * and price ids from .env.development.local (a live key is refused), creates
 * one sandbox customer for its local test user (checkout handlers read it),
 * and deletes that customer at the end. Events are built here, not sent by
 * Stripe, so the signature step is the route's and is covered by
 * tests/stripe-api.spec.ts.
 */
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createClient } from "@supabase/supabase-js";
import Stripe from "stripe";

const LOCAL_URL = process.env.EXAMAX_BILLING_DB_URL ?? "http://127.0.0.1:54321";
const LOCAL_SECRET = process.env.EXAMAX_BILLING_DB_SECRET;
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(LOCAL_URL)) throw new Error(`Refusing ${LOCAL_URL}: the replay runs on the local stack only.`);
if (!LOCAL_SECRET) throw new Error("Set EXAMAX_BILLING_DB_SECRET to the local stack's secret key (`supabase status`).");

const sandbox = parseEnv(readFileSync(".env.development.local", "utf8"));
if (!/^(sk|rk)_test_/.test(sandbox.STRIPE_SECRET_KEY ?? "")) throw new Error("A sandbox key is required in .env.development.local.");
process.env.STRIPE_SECRET_KEY = sandbox.STRIPE_SECRET_KEY;
process.env.BILLING_DB_ENABLED = "true";
process.env.EXAMAX_BILLING_DB_URL = LOCAL_URL;

const { handleStripeEvent } = await import("@/lib/stripe/webhooks");
const db = createClient(LOCAL_URL, LOCAL_SECRET, { auth: { autoRefreshToken: false, persistSession: false } });
const stripe = new Stripe(sandbox.STRIPE_SECRET_KEY!);

let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}`);
  if (!ok) failures += 1;
};

// ── A local test user (auth.users → profiles → user_plans, by the sign-up trigger) ──
const email = `billing-replay-${Date.now()}@test.local`;
const { data: created, error: userError } = await db.auth.admin.createUser({ email, email_confirm: true });
if (userError || !created.user) throw new Error(`local user not created: ${userError?.message}`);
const userId = created.user.id;
const customer = await stripe.customers.create({ email, metadata: { supabase_user_id: userId }, description: "billing replay (local test)" });

const run = Date.now().toString(36);
const now = Math.floor(Date.now() / 1000);
const subscriptionId = `sub_replay${run}`;
// Prices are matched by lookup key (lib/stripe/plans.ts), as Stripe's own events carry them.
const subscription = (status: Stripe.Subscription.Status, price = "examax_pro_monthly") =>
  ({
    id: subscriptionId,
    object: "subscription",
    customer: customer.id,
    status,
    cancel_at_period_end: false,
    metadata: { supabase_user_id: userId, plan: "pro", period: "monthly" },
    items: { object: "list", data: [{ id: "si_replay", price: { id: `price_replay_${price}`, lookup_key: price }, current_period_end: now + 30 * 86400 }] },
  }) as unknown as Stripe.Subscription;
const session = (payment_status: "paid" | "unpaid") =>
  ({ id: `cs_replay${run}`, object: "checkout.session", integration_identifier: "examax_upgrade_qvhtmzkr", client_reference_id: userId, customer: customer.id, payment_status, subscription: subscription("active"), metadata: {} }) as unknown as Stripe.Checkout.Session;
const invoice = { id: `in_replay${run}`, object: "invoice", customer: customer.id, parent: { subscription_details: { subscription: subscriptionId, metadata: { supabase_user_id: userId } } } } as unknown as Stripe.Invoice;
const charge = { id: `ch_replay${run}`, object: "charge", customer: customer.id } as unknown as Stripe.Charge;
const event = (n: number, type: string, object: unknown) => ({ id: `evt_replay${run}x${n}`, object: "event", type, created: now + n, data: { object } }) as unknown as Stripe.Event;

// In the order a real purchase and its life go: paid by BLIK later, upgraded to Max, a failed renewal, then canceled.
const events = [
  event(1, "checkout.session.completed", session("unpaid")),
  event(2, "checkout.session.async_payment_failed", session("unpaid")),
  event(3, "checkout.session.async_payment_succeeded", session("paid")),
  event(4, "invoice.paid", invoice),
  event(5, "customer.subscription.updated", subscription("active", "examax_max_yearly")),
  event(6, "invoice.payment_failed", invoice),
  event(7, "charge.refunded", charge),
  event(8, "charge.dispute.created", { id: `dp_replay${run}`, object: "dispute", charge: charge.id }),
  event(9, "radar.early_fraud_warning.created", { id: `issfr_replay${run}`, object: "radar.early_fraud_warning", charge: charge.id }),
  event(10, "customer.subscription.deleted", subscription("canceled", "examax_max_yearly")),
];

const plan = async () => (await db.from("user_plans").select("plan").eq("user_id", userId).single()).data?.plan;
const expectedPlan: Record<number, string> = { 1: "free", 3: "pro", 5: "max", 6: "max", 10: "free" };

try {
  for (const [index, item] of events.entries()) {
    await handleStripeEvent(item);
    await handleStripeEvent(item); // Stripe's retry: must change nothing.
    const want = expectedPlan[index + 1];
    if (want) check((await plan()) === want, `${item.type}: plan is ${want}`);
  }
  const ids = events.map((item) => item.id);
  const stored = await db.from("stripe_events").select("id").in("id", ids);
  check(stored.data?.length === 10, `10 event types, each sent twice: ${stored.data?.length} stripe_events rows`);
  const subs = await db.from("subscriptions").select("id, status, plan, period").eq("user_id", userId);
  check(subs.data?.length === 1 && subs.data[0].status === "canceled" && subs.data[0].plan === "max" && subs.data[0].period === "yearly", `one subscriptions row: ${JSON.stringify(subs.data)}`);
  const customers = await db.from("billing_customers").select("stripe_customer_id").eq("user_id", userId);
  check(customers.data?.length === 1 && customers.data[0].stripe_customer_id === customer.id, "one billing_customers row");
  const source = await db.from("user_plans").select("source").eq("user_id", userId).single();
  check(source.data?.source === "stripe", "user_plans.source is stripe");
} finally {
  await stripe.customers.del(customer.id);
  await db.auth.admin.deleteUser(userId);
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
