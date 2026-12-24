import type { SupabaseClient } from "@supabase/supabase-js";
import type Stripe from "stripe";

/*
 * The dev panel's "Zacznij od nowa (onboarding)" (23 Dec 2026): one student's payments wiped from the Stripe
 * sandbox and examax-dev, so paying can be tried from the very beginning again. Used only by the development route
 * app/api/dev/reset-payments, which checks where it runs and whose account it is. Stripe first: when anything there
 * fails, no row has changed. Safe to run again, also after a failure half-way.
 */

const USER_ID_KEY = "supabase_user_id";
type User = { id: string; email?: string };

/** Theirs by the rule the sync finds customers with (lib/stripe/customer.ts): their id on it or, with no owner, on its subscription. */
function isOwn(customer: Stripe.Customer, userId: string) {
  const owner = customer.metadata[USER_ID_KEY];
  return owner ? owner === userId : (customer.subscriptions?.data.some((subscription) => subscription.metadata[USER_ID_KEY] === userId) ?? false);
}

/** Every customer the sync could find for this student: the stored one, by their id, and by their e-mail when provably theirs. */
async function customersOf(stripe: Stripe, user: User, storedId: string | null) {
  const [bySearch, byEmail] = await Promise.all([
    stripe.customers.search({ query: `metadata['${USER_ID_KEY}']:'${user.id.replace(/[\\']/g, "\\$&")}'`, limit: 100 }),
    user.email ? stripe.customers.list({ email: user.email, limit: 100 }) : null,
  ]);
  const ids = new Set([...(storedId ? [storedId] : []), ...bySearch.data.map(({ id }) => id), ...(byEmail?.data ?? []).map(({ id }) => id)]);
  const found: Stripe.Customer[] = [];
  for (const id of ids) {
    const customer = await stripe.customers.retrieve(id, { expand: ["subscriptions"] }).catch((error: { code?: string }) => {
      if (error.code === "resource_missing") return null;
      throw error;
    });
    if (!customer || customer.deleted) continue;
    if (isOwn(customer, user.id)) found.push(customer);
    // A stored customer that isn't provably theirs is never deleted, and never silently left behind either.
    else if (id === storedId) throw new Error("the stored customer isn't this student's");
  }
  if (found.some((customer) => customer.livemode !== false)) throw new Error("a live customer");
  return found;
}

async function wipeStripe(stripe: Stripe, user: User, storedId: string | null) {
  // All of them checked before the first is touched.
  const customers = await customersOf(stripe, user, storedId);
  for (const customer of customers) {
    // An open payment page could still be paid: closed first. One that can't be was paid just now, and goes with its customer.
    for (const { id } of (await stripe.checkout.sessions.list({ customer: customer.id, status: "open", limit: 100 })).data)
      await stripe.checkout.sessions.expire(id).catch(async (error) => {
        if ((await stripe.checkout.sessions.retrieve(id)).status === "open") throw error;
      });
    // Its subscriptions stop naming the student, so a late webhook about their end doesn't write the rows back. The
    // customer names them first: a second run after a failure still finds it.
    if (!customer.metadata[USER_ID_KEY]) await stripe.customers.update(customer.id, { metadata: { [USER_ID_KEY]: user.id } });
    for (const { id } of (await stripe.subscriptions.list({ customer: customer.id, limit: 100 })).data) await stripe.subscriptions.update(id, { metadata: { [USER_ID_KEY]: "" } });
    await stripe.customers.del(customer.id);
  }
}

/** Payments gone, the plan Free and the onboarding pending with no draft; everything learned stays. */
export async function resetPayments(stripe: Stripe, db: SupabaseClient, user: User) {
  const ok = (what: string, { error }: { error: { code?: string } | null }) => {
    if (error) throw new Error(`${what} failed: ${error.code ?? "unknown"}`);
  };
  const stored = await db.from("billing_customers").select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
  ok("billing_customers read", stored);
  await wipeStripe(stripe, user, (stored.data?.stripe_customer_id as string | undefined) ?? null);

  ok("subscriptions delete", await db.from("subscriptions").delete().eq("user_id", user.id));
  ok("billing_customers delete", await db.from("billing_customers").delete().eq("user_id", user.id));
  ok("user_plans upsert", await db.from("user_plans").upsert({ user_id: user.id, plan: "free", source: "default" }, { onConflict: "user_id" }));
  ok("profiles update", await db.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null }).eq("id", user.id));
}
