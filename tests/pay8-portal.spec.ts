import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { lookShots } from "./shots";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * PAY8 (16 Dec 2026): "Zarządzaj subskrypcją" clicked through on Stripe's own page, with no `stripe listen`: back without
 * a change, Pro → Max, then cancelled. The sweep student on the sandbox and examax-dev only. Opt-in: PAY=1.
 */

const BASE = "http://localhost:3000";
const key = existsSync(".env.development.local") ? (readFileSync(".env.development.local", "utf8").split("\n").find((line) => line.startsWith("STRIPE_SECRET_KEY="))?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "") : "";
test.skip(!process.env.PAY || Boolean(process.env.E2E_BASE_URL) || !key.startsWith("sk_test_") || !sweepStudentEnv(), "opt-in (PAY=1): the Stripe sandbox and the sweep student on the local dev server");
test.use({ serverSync: true, actionTimeout: 25_000, viewport: { width: 1440, height: 900 } });

const stripe = key.startsWith("sk_test_") ? new Stripe(key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";
let customerId = "";

async function reset() {
  if (customerId) await stripe.customers.del(customerId).catch(() => undefined);
  customerId = "";
  const client = db();
  for (const table of ["subscriptions", "billing_customers"]) await client.from(table).delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
}

test.beforeEach(async ({ context, browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one browser pays");
  test.setTimeout(300_000);
  sweepId = (await db().auth.admin.listUsers({ perPage: 1000 })).data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  await reset();
  const client = db();
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  const profile = (await client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single()).data as { id: string };
  await client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId);
  await client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", appearance: "light" }).eq("user_id", sweepId);
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});

test.afterEach(async () => {
  if (!sweepId) return;
  await reset();
  const client = db();
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
});

const plan = (page: Page, name: string) => expect(page.getByRole("heading", { name: `Plan ${name}` })).toBeVisible({ timeout: 60_000 });
async function manage(page: Page) {
  await page.getByRole("button", { name: "Zarządzaj subskrypcją" }).click();
  await page.waitForURL(/billing\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  await expect(page.getByText(/Examax (Pro|Max)/).first()).toBeVisible({ timeout: 60_000 });
}
const back = (page: Page) => page.waitForURL((url) => url.origin === BASE && url.pathname === "/dashboard/settings/billing", { timeout: 60_000, waitUntil: "commit" });

test("Stripe's page: back unchanged, Pro → Max, then cancelled", async ({ page }) => {
  const price = (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly"], active: true, limit: 1 })).data[0].id;
  const customer = await stripe.customers.create({ email: sweepStudentEnv()!.email, name: "Sweep Student", preferred_locales: ["pl"], metadata: { supabase_user_id: sweepId }, payment_method: "pm_card_visa" });
  customerId = customer.id;
  const card = (await stripe.paymentMethods.list({ customer: customer.id, type: "card" })).data[0];
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  const subscription = await stripe.subscriptions.create({ customer: customer.id, items: [{ price }], metadata: { supabase_user_id: sweepId, plan: "pro", period: "monthly" } });
  await db().from("billing_customers").upsert({ user_id: sweepId, stripe_customer_id: customer.id }, { onConflict: "user_id" });

  await page.goto("/dashboard/settings/billing");
  await plan(page, "Pro");
  // One button, as before PAY6.
  for (const gone of ["Zmień plan", "Zmień kartę"]) await expect(page.getByRole("button", { name: gone })).toHaveCount(0);
  await lookShots(page, "billing-pro");

  await manage(page);
  await lookShots(page, "stripe-home");
  await page.getByRole("link", { name: "Powrót do Examax" }).first().click();
  await back(page);
  await plan(page, "Pro");

  await manage(page);
  await page.getByRole("link", { name: /Examax Pro/ }).first().click();
  await page.getByRole("link", { name: /Zaktualizuj subskrypcję|Zmień plan|Aktualizuj/ }).or(page.getByRole("button", { name: /Zaktualizuj subskrypcję|Zmień plan|Aktualizuj/ })).first().click();
  await page.getByText("Examax Max").first().waitFor({ timeout: 60_000 });
  await lookShots(page, "stripe-plans");
  await page.getByRole("button", { name: /^(Wybierz|Select)/ }).last().click();
  await page.getByRole("button", { name: "Subskrybuj i zapłać" }).click();
  await expect.poll(async () => (await stripe.subscriptions.retrieve(subscription.id)).items.data[0].price.lookup_key, { timeout: 60_000 }).toBe("examax_max_monthly");
  await page.getByRole("link", { name: "Powrót do Examax" }).first().click();
  await back(page);
  await plan(page, "Max");

  await manage(page);
  await page.getByRole("link", { name: /Examax Max/ }).first().click();
  const cancel = page.getByRole("link", { name: /^Anuluj (subskrypcję|plan)/ }).or(page.getByRole("button", { name: /^Anuluj (subskrypcję|plan)/ }));
  await cancel.first().click();
  await page.waitForURL(/cancel/, { timeout: 30_000 });
  await lookShots(page, "stripe-cancel");
  await page.getByRole("button", { name: /^Anuluj (subskrypcję|plan)/ }).last().click();
  await expect.poll(async () => { const now = await stripe.subscriptions.retrieve(subscription.id); return now.cancel_at_period_end || now.cancel_at !== null; }, { timeout: 60_000 }).toBe(true);
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Powrót do Examax" }).first().click();
  await back(page);
  await expect(page.locator("main").getByText(/^Subskrypcja anulowana\. Plan Max działa do \d+ \p{L}+ \d{4}, bez kolejnych opłat\./u)).toBeVisible({ timeout: 60_000 });
  await lookShots(page, "billing-cancelled");
});
