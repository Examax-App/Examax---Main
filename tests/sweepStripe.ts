import { existsSync, readFileSync } from "node:fs";
import Stripe from "stripe";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/** The Stripe sandbox, for specs only: a live key is never taken. */
function sandbox() {
  if (!existsSync(".env.development.local")) return null;
  const line = readFileSync(".env.development.local", "utf8").split("\n").find((candidate) => candidate.startsWith("STRIPE_SECRET_KEY="));
  const key = line?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  return key.startsWith("sk_test_") ? new Stripe(key) : null;
}

/** What an earlier spec or a walk bought as the sweep student goes: its sandbox customers and their rows. */
export async function clearSweepBilling(sweepId: string) {
  const stripe = sandbox();
  if (!stripe) throw new Error("no Stripe sandbox key: a leftover subscription can't be ruled out");
  const [linked, byEmail] = await Promise.all([stripe.customers.search({ query: `metadata['supabase_user_id']:'${sweepId}'` }), stripe.customers.list({ email: sweepStudentEnv()!.email, limit: 20 })]);
  for (const id of new Set([...linked.data, ...byEmail.data].map((customer) => customer.id))) await stripe.customers.del(id);
  const db = devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
  for (const table of ["subscriptions", "billing_customers"]) {
    const { error } = await db.from(table).delete().eq("user_id", sweepId);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}
