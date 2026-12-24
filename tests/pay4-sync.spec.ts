import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * PAY4 (16 Dec 2026): the plan follows the real Stripe subscription with no webhook at all. Against the Stripe sandbox
 * and examax-dev, as the sweep student (`examax-dev-as=sweep`; never the dev student, never Main), and deliberately
 * without `stripe listen`: every change reaches the app only through POST /api/stripe/sync.
 *
 * Covers: a stored customer's Pro shown after a return; Max and then Max yearly changed through the API as the portal
 * would, shown on return (`?billing=updated`) with nothing else writing; the once-per-browser-session sync; the
 * return's lookup of a customer not stored yet; the dev panel's plan switch refused on the paying account, user_plans
 * unchanged; a user_plans row forced to free while Max bills, corrected by /me.
 *
 * Opt-in: PAY=1. Its customers are deleted afterwards, and the sweep student's rows reset.
 */

const BASE = "http://localhost:3000";
const env = (() => {
  if (!existsSync(".env.development.local")) return null;
  const lines = readFileSync(".env.development.local", "utf8").split("\n");
  const key = lines.find((line) => line.startsWith("STRIPE_SECRET_KEY="))?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  return key.startsWith("sk_test_") ? { key } : null;
})();

test.skip(!process.env.PAY || Boolean(process.env.E2E_BASE_URL) || !env || !sweepStudentEnv(), "opt-in (PAY=1): the Stripe sandbox and the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const stripe = env ? new Stripe(env.key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const KEYS = { proMonthly: "examax_pro_monthly", maxMonthly: "examax_max_monthly", maxYearly: "examax_max_yearly" } as const;

let sweepId = "";
const prices: Record<keyof typeof KEYS, string> = { proMonthly: "", maxMonthly: "", maxYearly: "" };
const customers: string[] = [];

async function resetSweep() {
  const client = db();
  for (const table of ["subscriptions", "billing_customers"]) await client.from(table).delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
}

const planRow = async () => (await db().from("user_plans").select("plan, source").eq("user_id", sweepId).maybeSingle()).data as { plan: string; source: string } | null;
const subscriptionRow = async (id: string) => (await db().from("subscriptions").select("status, plan, period").eq("id", id).maybeSingle()).data as { status: string; plan: string; period: string } | null;

/** A sandbox customer carrying the sweep student's id, with a card, and a Pro monthly subscription made through the API. */
async function subscribe({ storeCustomer }: { storeCustomer: boolean }) {
  const customer = await stripe.customers.create({ email: sweepStudentEnv()!.email, name: "Sweep Student", preferred_locales: ["pl"], metadata: { supabase_user_id: sweepId }, payment_method: "pm_card_visa" });
  customers.push(customer.id);
  const card = (await stripe.paymentMethods.list({ customer: customer.id, type: "card" })).data[0];
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  const subscription = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: prices.proMonthly }], metadata: { supabase_user_id: sweepId, plan: "pro", period: "monthly" } });
  // What Checkout's return links; nothing else is written here: no webhook arrives.
  if (storeCustomer) await db().from("billing_customers").upsert({ user_id: sweepId, stripe_customer_id: customer.id }, { onConflict: "user_id" });
  return { customer, subscription };
}

/** The portal's plan switch, as Stripe applies it: the item's price changed. */
async function switchPrice(subscription: Stripe.Subscription, price: string) {
  const current = await stripe.subscriptions.retrieve(subscription.id);
  await stripe.subscriptions.update(subscription.id, { items: [{ id: current.items.data[0].id, price }], proration_behavior: "none" });
}

/** Back on Subskrypcja from the portal (its return_url). */
async function returnFromPortal(page: Page) {
  await page.goto("/dashboard/settings/billing?billing=updated");
  await expect(page.getByRole("heading", { name: /^Plan / })).toBeVisible({ timeout: 60_000 });
  // The marker is taken off the address once read.
  await expect.poll(() => new URL(page.url()).searchParams.has("billing")).toBe(false);
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  for (const [field, key] of Object.entries(KEYS) as [keyof typeof KEYS, string][]) prices[field] = (await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 })).data[0].id;
  await resetSweep();
  const client = db();
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  const profile = (await client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single()).data as { id: string };
  await client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId);
  await client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", appearance: "light" }).eq("user_id", sweepId);
});

test.afterAll(async () => {
  test.setTimeout(180_000);
  for (const customer of customers) await stripe.customers.del(customer).catch(() => {});
  if (!sweepId) return;
  await resetSweep();
  const client = db();
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
});

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser pays");
  test.setTimeout(300_000);
  for (const customer of customers.splice(0)) await stripe.customers.del(customer).catch(() => {});
  await resetSweep();
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
});

test("Pro, then Max, then Max yearly, each shown on return from the portal with no webhook", async ({ page }) => {
  const { subscription } = await subscribe({ storeCustomer: true });

  await returnFromPortal(page);
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible();
  expect(await planRow()).toEqual({ plan: "pro", source: "stripe" });

  await switchPrice(subscription, prices.maxMonthly);
  await returnFromPortal(page);
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible();
  expect((await planRow())?.plan).toBe("max");
  expect(await subscriptionRow(subscription.id)).toMatchObject({ status: "active", plan: "max", period: "monthly" });

  await switchPrice(subscription, prices.maxYearly);
  await returnFromPortal(page);
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible();
  expect(await subscriptionRow(subscription.id)).toMatchObject({ plan: "max", period: "yearly" });
  const periodEnd = (await stripe.subscriptions.retrieve(subscription.id)).items.data[0].current_period_end;
  // The year's end of the period, with its year (PAY5), Warsaw time.
  const day = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(new Date(periodEnd * 1000));
  await expect(page.getByText(`Następna płatność: ${day}.`)).toBeVisible();
  expect(periodEnd * 1000 - Date.now()).toBeGreaterThan(300 * 86_400_000);
});

test("once per browser session: a change with no return is read on the first visit", async ({ page }) => {
  const { subscription } = await subscribe({ storeCustomer: true });
  await switchPrice(subscription, prices.maxMonthly);
  // A fresh browser session (a new context in each test): the first dashboard visit reads Stripe.
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  expect((await planRow())?.plan).toBe("max");

  // Once only: a second visit in the same session doesn't call it again.
  const syncs: string[] = [];
  page.on("request", (request) => request.url().endsWith("/api/stripe/sync") && syncs.push(request.url()));
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  expect(syncs).toHaveLength(0);
});

test("the return finds a customer not stored yet, by the student's id", async ({ page }) => {
  await subscribe({ storeCustomer: false });
  // Stripe's customer search can take up to a minute to list a new customer.
  await expect(async () => {
    await page.goto("/dashboard/settings/billing?billing=updated");
    await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 20_000 });
  }).toPass({ timeout: 120_000, intervals: [5_000, 10_000] });
  expect((await db().from("billing_customers").select("stripe_customer_id").eq("user_id", sweepId).maybeSingle()).data).not.toBeNull();
});

test("the dev panel's plan switch is refused on a paying account; /me corrects a row that disagrees", async ({ page }) => {
  const { subscription } = await subscribe({ storeCustomer: true });
  await switchPrice(subscription, prices.maxMonthly);
  await returnFromPortal(page);
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible();

  // The switch: refused, and nothing written.
  const before = await planRow();
  const refused = await page.request.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops: [{ op: "plan", plan: "free" }] } });
  expect((await refused.json()).results[0]).toMatchObject({ ok: false, code: "EX409" });
  expect(await planRow()).toEqual(before);

  // A row forced to Free while Max bills (as the switch did before PAY4): /me answers Max and corrects it.
  await db().from("user_plans").update({ plan: "free", source: "dev" }).eq("user_id", sweepId);
  const me = await page.request.get("/api/dashboard/me?parts=ai", { headers: { origin: BASE } });
  expect((await me.json()).plan).toBe("max");
  expect(await planRow()).toEqual({ plan: "max", source: "stripe" });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
});

test("the dev panel's plan switch still works on an account with nothing billing, marked dev", async ({ page }) => {
  await page.goto("/dashboard");
  const response = await page.request.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops: [{ op: "plan", plan: "pro" }] } });
  expect((await response.json()).results[0]).toEqual({ ok: true });
  expect(await planRow()).toEqual({ plan: "pro", source: "dev" });
  // Nothing bills, so /me leaves it.
  expect((await (await page.request.get("/api/dashboard/me?parts=ai", { headers: { origin: BASE } })).json()).plan).toBe("pro");
});

test("a change made in Stripe's portal shows after Back, and in a new tab after the portal's tab is closed", async ({ page, context }) => {
  const { subscription } = await subscribe({ storeCustomer: true });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 60_000 });
  const toPortal = async (from: Page) => {
    await from.getByRole("button", { name: "Zarządzaj subskrypcją" }).click();
    await from.waitForURL(/billing\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  };

  await toPortal(page);
  await switchPrice(subscription, prices.maxMonthly);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  expect(await subscriptionRow(subscription.id)).toMatchObject({ plan: "max", period: "monthly" });

  await toPortal(page);
  await switchPrice(subscription, prices.maxYearly);
  await page.close();
  const typed = await context.newPage();
  await typed.goto("/dashboard/settings/billing");
  await expect(typed.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await subscriptionRow(subscription.id))?.period, { timeout: 30_000 }).toBe("yearly");
});
