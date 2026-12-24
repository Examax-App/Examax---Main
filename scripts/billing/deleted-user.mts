/*
 * `pnpm billing:deleted` — the webhook's safety net for a deleted account (lib/stripe/webhooks.ts, PAY10), on the Stripe
 * sandbox and examax-dev, through the webhook route itself with signed events. A throwaway student is made and deleted;
 * its sandbox customers and test clocks are removed at the end. Any key but a sandbox one is refused.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { devClient } from "@/scripts/cke/env";

const sandbox = parseEnv(readFileSync(".env.development.local", "utf8"));
if (!/^(sk|rk)_test_/.test(sandbox.STRIPE_SECRET_KEY ?? "")) throw new Error("A sandbox key is required in .env.development.local.");
const SECRET = `whsec_${randomBytes(16).toString("hex")}`;
for (const name of ["VERCEL", "VERCEL_ENV", "EXAMAX_BILLING_DB_URL", "EXAMAX_BILLING_DB_SECRET"]) delete process.env[name];
Object.assign(process.env, { NODE_ENV: "development", STRIPE_SECRET_KEY: sandbox.STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET: SECRET });

const { POST } = await import("@/app/api/stripe/webhook/route");
const db = devClient() as unknown as SupabaseClient;
const stripe = new Stripe(sandbox.STRIPE_SECRET_KEY!);

let failed = 0;
const check = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const events: string[] = [];
async function send(type: string, object: unknown, id = `evt_del${randomBytes(8).toString("hex")}`) {
  events.push(id);
  const payload = JSON.stringify({ id, object: "event", type, livemode: false, data: { object } });
  return (await POST(new Request("http://localhost:3000/api/stripe/webhook", { method: "POST", body: payload, headers: { "stripe-signature": Stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET }) } }))).status;
}

const price = (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly"], active: true })).data[0].id;
const { data: made, error } = await db.auth.admin.createUser({ email: `deleted-${randomUUID()}@test.local`, email_confirm: true });
if (error || !made.user) throw new Error("throwaway student not created");
const userId = made.user.id;
let gone = false;
const customers: string[] = [];
const clocks: string[] = [];

async function subscribe(clock?: string) {
  const customer = await stripe.customers.create({ name: "PAY10 deleted", test_clock: clock, metadata: { supabase_user_id: userId } });
  customers.push(customer.id);
  const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  return stripe.subscriptions.create({ customer: customer.id, items: [{ price }], metadata: { supabase_user_id: userId } });
}
const status = async (id: string) => (await stripe.subscriptions.retrieve(id)).status;
async function advance(clock: string, to: number) {
  await stripe.testHelpers.testClocks.advance(clock, { frozen_time: to });
  for (let tries = 0; tries < 90; tries++) {
    if ((await stripe.testHelpers.testClocks.retrieve(clock)).status === "ready") return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("test clock not ready");
}

try {
  const start = Math.floor(Date.now() / 1000);
  const clock = (await stripe.testHelpers.testClocks.create({ frozen_time: start, name: "pay10 deleted" })).id;
  clocks.push(clock);
  const [renewing, ending, scheduled, renewal] = await Promise.all([subscribe(), subscribe(), subscribe(), subscribe(clock)]);
  await stripe.subscriptions.update(ending.id, { cancel_at_period_end: true });
  await stripe.subscriptionSchedules.create({ from_subscription: scheduled.id });

  check("the account exists: 200", await send("customer.subscription.updated", renewing), 200);
  check("the account exists: the subscription is left alone", await status(renewing.id), "active");

  await db.auth.admin.deleteUser(userId);
  gone = true;

  // A lookup that fails isn't "deleted": Stripe is told to send the event again, and nothing is ended.
  const real = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => (String(input instanceof Request ? input.url : input).includes("/auth/v1/admin/users/") ? new Response("{}", { status: 503 }) : real(input, init))) as typeof fetch;
  const retried = `evt_del${randomBytes(8).toString("hex")}`;
  check("failed lookup: 500", await send("customer.subscription.updated", renewing, retried), 500);
  globalThis.fetch = real;
  check("failed lookup: nothing ended", await status(renewing.id), "active");

  check("deleted account, renewing: Stripe's retry gets 200", await send("customer.subscription.updated", renewing, retried), 200);
  check("deleted account, renewing: ended at Stripe", await status(renewing.id), "canceled");
  check("deleted account: the late 'deleted' event, 200", await send("customer.subscription.deleted", await stripe.subscriptions.retrieve(renewing.id)), 200);
  check("no refund and no new invoice", (await stripe.invoices.list({ subscription: renewing.id })).data.map((invoice) => [invoice.billing_reason, invoice.status]), [["subscription_create", "paid"]]);

  check("deleted account, already cancelled: 200", await send("customer.subscription.updated", await stripe.subscriptions.retrieve(ending.id)), 200);
  check("deleted account, already cancelled: runs out by itself", await status(ending.id), "active");
  check("deleted account, a downgrade scheduled: 200", await send("customer.subscription.updated", await stripe.subscriptions.retrieve(scheduled.id)), 200);
  check("deleted account, a downgrade scheduled: ended", await status(scheduled.id), "canceled");

  // The renewal itself: Stripe makes a draft invoice and charges it about an hour later. The net acts in between.
  const end = renewal.items.data[0].current_period_end;
  await advance(clock, end + 60);
  const drafts = (await stripe.invoices.list({ subscription: renewal.id })).data;
  check("a renewal starts as a draft", drafts.map((invoice) => invoice.status), ["draft", "paid"]);
  check("a renewal after the deletion: 200", await send("customer.subscription.updated", await stripe.subscriptions.retrieve(renewal.id)), 200);
  await advance(clock, end + 3 * 86_400);
  check("a renewal after the deletion: never charged", (await stripe.invoices.list({ subscription: renewal.id })).data.filter((invoice) => invoice.amount_paid > 0).length, 1);
  console.log("     its renewal invoice ends as:", (await stripe.invoices.retrieve(drafts[0].id!)).status);

  const { data: rows } = await db.from("subscriptions").select("id").in("id", [renewing.id, ending.id, scheduled.id, renewal.id]);
  check("nothing stored for a deleted account", rows, []);
} finally {
  if (!gone) await db.auth.admin.deleteUser(userId);
  await db.from("stripe_events").delete().in("id", events);
  for (const clock of clocks) await stripe.testHelpers.testClocks.del(clock).catch(() => console.log("clock left behind"));
  for (const customer of customers) await stripe.customers.del(customer).catch(() => undefined);
}
console.log(failed ? `\n${failed} failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
