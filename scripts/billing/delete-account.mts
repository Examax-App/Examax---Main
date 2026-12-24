/*
 * `pnpm billing:delete-account` — what account deletion asks of Stripe first and ends afterwards (lib/billing/deletion.server.ts,
 * PAY10), on the sandbox and examax-dev with throwaway students. `deleteAccount` itself is never run here: it deletes on Main.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { parseEnv } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import Stripe from "stripe";
import { devClient } from "@/scripts/cke/env";

const sandbox = parseEnv(readFileSync(".env.development.local", "utf8"));
if (!/^(sk|rk)_test_/.test(sandbox.STRIPE_SECRET_KEY ?? "")) throw new Error("A sandbox key is required in .env.development.local.");
for (const name of ["VERCEL", "VERCEL_ENV", "EXAMAX_BILLING_DB_URL", "EXAMAX_BILLING_DB_SECRET"]) delete process.env[name];
Object.assign(process.env, { NODE_ENV: "development", STRIPE_SECRET_KEY: sandbox.STRIPE_SECRET_KEY });

const { billingBeforeDeletion, endAfterDeletion } = await import("@/lib/billing/deletion.server");
const db = devClient() as unknown as SupabaseClient;
const stripe = new Stripe(sandbox.STRIPE_SECRET_KEY!);
let failed = 0;
const check = (what: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok ? "" : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`);
};
const price = (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly"], active: true })).data[0].id;
const students: string[] = [];
const customers: string[] = [];

async function student({ pays = false } = {}) {
  const email = `delete-${randomUUID()}@test.local`;
  const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw new Error("throwaway student not created");
  students.push(data.user.id);
  const user = { id: data.user.id, email };
  if (!pays) return { user, customer: "", subscription: "" };
  const customer = await stripe.customers.create({ email, metadata: { supabase_user_id: user.id } });
  customers.push(customer.id);
  const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  const subscription = await stripe.subscriptions.create({ customer: customer.id, items: [{ price }], metadata: { supabase_user_id: user.id } });
  return { user, customer: customer.id, subscription: subscription.id };
}
const status = async (id: string) => (await stripe.subscriptions.retrieve(id)).status;

try {
  const [free, renewing, cancelled, open] = await Promise.all([student(), student({ pays: true }), student({ pays: true }), student({ pays: true })]);

  check("Free, never paid: may go", await billingBeforeDeletion(free.user), { block: null, toEnd: [] });
  check("renewing, not stored by us yet: blocked", await billingBeforeDeletion(renewing.user), { block: "renews" });
  check("renewing: the subscription is untouched", await status(renewing.subscription), "active");

  await stripe.subscriptions.update(cancelled.subscription, { cancel_at_period_end: true });
  const answer = await billingBeforeDeletion(cancelled.user);
  check("cancelled, paid time left: may go", answer, { block: null, toEnd: [cancelled.subscription] });
  check("cancelled: still running until the account is gone", await status(cancelled.subscription), "active");
  await db.auth.admin.deleteUser(cancelled.user.id);
  if (answer.block === null) await endAfterDeletion(answer.toEnd);
  check("cancelled: ended at once after the deletion", await status(cancelled.subscription), "canceled");
  check("cancelled: no refund and no new invoice", (await stripe.invoices.list({ subscription: cancelled.subscription })).data.map((invoice) => [invoice.billing_reason, invoice.status]), [["subscription_create", "paid"]]);

  await stripe.subscriptions.cancel(open.subscription);
  const page = await stripe.checkout.sessions.create({ mode: "subscription", customer: open.customer, line_items: [{ price, quantity: 1 }], success_url: "http://localhost:3000/", cancel_url: "http://localhost:3000/" });
  check("an open payment page: may go", await billingBeforeDeletion(open.user), { block: null, toEnd: [] });
  check("an open payment page: closed", (await stripe.checkout.sessions.retrieve(page.id)).status, "expired");

  // Stripe unreachable: every way out of this process is shut, except to the database.
  const shut = () => {
    throw new Error("network shut");
  };
  const [request, plain] = [https.request, http.request];
  https.request = shut as unknown as typeof https.request;
  http.request = shut as unknown as typeof http.request;
  check("Stripe unreachable: throws, so the account stays", await billingBeforeDeletion(renewing.user).then(() => "answered", () => "threw"), "threw");
  https.request = request;
  http.request = plain;
} finally {
  await Promise.all(customers.map((id) => stripe.customers.del(id).catch(() => undefined)));
  for (const id of students) await db.auth.admin.deleteUser(id);
}
console.log(failed ? `\n${failed} failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
