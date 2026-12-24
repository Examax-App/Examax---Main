import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * PAY (13 Dec 2026): a subscription's life after the checkout, against the Stripe sandbox and examax-dev, as the sweep
 * student (`examax-dev-as=sweep`; never the dev student, never Main). Each path gets its own sandbox test clock, a
 * customer on it linked to the sweep student, and a subscription made through the API (Checkout itself is e4c's).
 * The webhooks come through `stripe listen`, which this spec starts with the sandbox key; the plan is read only from
 * the rows the webhook wrote.
 *
 * Covers: renewal; cancel at the period's end (the line, then Free); the portal's own cancellation (`cancel_at`) and its resume; a failed renewal (the line, no "Następna
 * płatność", then Free with the invoice voided); an upgrade charged now and a downgrade at the period's end; the
 * portal's plan switch; the invoice PDF's name, owner check and Polish locale.
 *
 * Opt-in, since it takes minutes: PAY=1. PAY_SHOTS=<dir> saves the new lines, light and dark, at 1440 and 390.
 * Clocks, customers and the sweep student's rows are removed afterwards.
 */

const BASE = "http://localhost:3000";
const env = (() => {
  if (!existsSync(".env.development.local")) return null;
  const lines = readFileSync(".env.development.local", "utf8").split("\n");
  const value = (name: string) => lines.find((line) => line.startsWith(`${name}=`))?.slice(name.length + 1).trim().replace(/^"|"$/g, "") ?? "";
  const key = value("STRIPE_SECRET_KEY");
  return key.startsWith("sk_test_") ? { key, webhookSecret: value("STRIPE_WEBHOOK_SECRET") } : null;
})();

test.skip(!process.env.PAY || Boolean(process.env.E2E_BASE_URL) || !env || !sweepStudentEnv(), "opt-in (PAY=1): the Stripe sandbox, `stripe listen` and the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const stripe = env ? new Stripe(env.key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const DAY = 86_400;
const EVENTS = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "subscription_schedule.created",
  "subscription_schedule.updated",
  "subscription_schedule.released",
  "subscription_schedule.canceled",
  "invoice.paid",
  "invoice.payment_failed",
].join(",");
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
// Billing dates carry the year (PAY5): long in a sentence, short in the sidebar (lib/billing/dates.ts).
const WARSAW_DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" });
const WARSAW_DAY_SHORT = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Warsaw" });

let sweepId = "";
let listener: ChildProcess | null = null;
const clocks: string[] = [];
const prices: Record<"proMonthly" | "maxMonthly", string> = { proMonthly: "", maxMonthly: "" };

/** Starts `stripe listen` and waits until it forwards; refuses when its signing secret isn't the app's. */
async function startListener() {
  // Its own process group: the npm `stripe` wrapper starts the real binary as a child, and both must stop afterwards.
  const child = spawn("stripe", ["listen", "--api-key", env!.key, "--forward-to", `${BASE}/api/stripe/webhook`, "--events", EVENTS], { stdio: ["ignore", "pipe", "pipe"], detached: true });
  let output = "";
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("stripe listen did not start")), 60_000);
    const read = (chunk: Buffer) => {
      output += chunk.toString();
      if (/Ready!/.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout!.on("data", read);
    child.stderr!.on("data", read);
    child.on("exit", () => reject(new Error("stripe listen exited")));
  });
  const secret = output.match(/whsec_[A-Za-z0-9]+/)?.[0];
  if (!secret || secret !== env!.webhookSecret) {
    stopListener(child);
    throw new Error("stripe listen's signing secret isn't the app's STRIPE_WEBHOOK_SECRET");
  }
  return child;
}

function stopListener(child: ChildProcess) {
  try {
    if (child.pid) process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill();
  }
}

async function resetSweep() {
  const client = db();
  for (const table of ["subscriptions", "billing_customers"]) await client.from(table).delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await client.from("user_settings").update({ appearance: "light" }).eq("user_id", sweepId);
}

/** A test clock, a customer on it linked to the sweep student, and a Pro monthly subscription; waits for its row. */
async function subscribe(name: string, { failingCard = false } = {}) {
  listener ??= await startListener();
  const now = Math.floor(Date.now() / 1000);
  const clock = await stripe.testHelpers.testClocks.create({ frozen_time: now, name: `pay-lifecycle-${name}` });
  clocks.push(clock.id);
  const customer = await stripe.customers.create({
    test_clock: clock.id,
    email: sweepStudentEnv()!.email,
    name: "Sweep Student",
    preferred_locales: ["pl"],
    metadata: { supabase_user_id: sweepId },
    payment_method: "pm_card_visa",
  });
  const card = (await stripe.paymentMethods.list({ customer: customer.id, type: "card" })).data[0];
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  const subscription = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: prices.proMonthly }], metadata: { supabase_user_id: sweepId, plan: "pro", period: "monthly" } });
  if (failingCard) {
    const bad = await stripe.paymentMethods.attach("pm_card_chargeCustomerFail", { customer: customer.id });
    await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: bad.id } });
  }
  await expect.poll(() => rowOf(subscription.id).then((row) => row?.status), { timeout: 60_000 }).toBe("active");
  await expect.poll(planOf, { timeout: 30_000 }).toBe("pro");
  return { clock, customer, subscription, start: now };
}

async function advance(clockId: string, to: number) {
  await stripe.testHelpers.testClocks.advance(clockId, { frozen_time: to });
  await expect.poll(async () => (await stripe.testHelpers.testClocks.retrieve(clockId)).status, { timeout: 180_000, intervals: [2000] }).toBe("ready");
}

async function rowOf(subscriptionId: string) {
  const { data } = await db().from("subscriptions").select("status, plan, current_period_end, cancel_at_period_end, next_plan, next_period").eq("id", subscriptionId).maybeSingle();
  return data as { status: string; plan: string; current_period_end: string | null; cancel_at_period_end: boolean; next_plan: string | null; next_period: string | null } | null;
}
const planOf = async () => ((await db().from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle()).data as { plan: string } | null)?.plan;

/** The cancellation's line: in Subskrypcja and Ulepsz plan, and its one-line form in the sidebar (PAY2). */
const endingLine = (plan: string, until: Date) => `Subskrypcja anulowana. Plan ${plan} działa do ${WARSAW_DAY.format(until)}, bez kolejnych opłat.`;
const sidebarLine = (plan: string, until: Date) => `Plan ${plan} do ${WARSAW_DAY_SHORT.format(until)}.`;

async function openBilling(page: Page) {
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: /^Plan / })).toBeVisible({ timeout: 60_000 });
}

/** The new line, light and dark, at 1440 and 390 (PAY_SHOTS=<dir>). The sidebar is only on desktop. */
async function shots(page: Page, name: string, path: string) {
  const dir = process.env.PAY_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await db().from("user_settings").update({ appearance: theme }).eq("user_id", sweepId);
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${dir}/pay-${name}-${width}-${theme}.png` });
    }
  }
  await db().from("user_settings").update({ appearance: "light" }).eq("user_id", sweepId);
  await page.setViewportSize({ width: 1440, height: 900 });
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  for (const [field, key] of [["proMonthly", "examax_pro_monthly"], ["maxMonthly", "examax_max_monthly"]] as const) prices[field] = (await stripe.prices.list({ lookup_keys: [key], active: true, limit: 1 })).data[0].id;
  await resetSweep();
  const client = db();
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  const profile = (await client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single()).data as { id: string };
  await client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId);
  await client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId);
});

test.afterAll(async () => {
  test.setTimeout(180_000);
  // Deleting a clock deletes its customers and their subscriptions; their webhooks are no longer needed.
  for (const clock of clocks) await stripe.testHelpers.testClocks.del(clock).catch(() => {});
  if (listener) stopListener(listener);
  if (!sweepId) return;
  await resetSweep();
  const client = db();
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
});

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser pays");
  test.setTimeout(600_000);
  // One sweep customer at a time: the app takes the first customer carrying the student's id. Deleting the last path's
  // clock deletes its customer (Stripe's search can still list it for about a minute, so the reads below retry).
  for (const clock of clocks.splice(0)) await stripe.testHelpers.testClocks.del(clock).catch(() => {});
  await resetSweep();
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
});

/**
 * The lines from the stored row alone, as the webhook writes it (no listener needed): the cancellation at the period's
 * end and the failed renewal, where the plan shows, and the screenshots of both.
 */
test("the lines, from the stored subscription row", async ({ page }) => {
  const client = db();
  const periodEnd = new Date(Date.now() + 20 * DAY * 1000).toISOString();
  const row = { id: "sub_payLinesProbe", user_id: sweepId, price_id: prices.proMonthly, plan: "pro", period: "monthly", current_period_end: periodEnd, updated_at: new Date().toISOString() };
  await client.from("user_plans").update({ plan: "pro", source: "stripe" }).eq("user_id", sweepId);
  try {
    await client.from("subscriptions").upsert({ ...row, status: "active", cancel_at_period_end: true }, { onConflict: "id" });
    const line = endingLine("Pro", new Date(periodEnd));
    await openBilling(page);
    await expect(page.locator("main").getByText(line)).toBeVisible();
    await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);
    const aside = page.locator("aside, nav").getByText(sidebarLine("Pro", new Date(periodEnd))).first();
    await expect(aside).toBeVisible();
    // One line at 1440: no taller than its own line height.
    expect(await aside.evaluate((element) => element.getBoundingClientRect().height / parseFloat(getComputedStyle(element).lineHeight))).toBeLessThan(1.5);
    await page.goto("/dashboard/settings/upgrade");
    await expect(page.locator("main").getByText(line)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("main").getByRole("button", { name: "Wznów" })).toBeVisible();
    await shots(page, "cancel-settings", "/dashboard/settings/billing");
    await shots(page, "cancel-plans", "/dashboard/settings/upgrade");

    await client.from("subscriptions").upsert({ ...row, status: "past_due", cancel_at_period_end: false }, { onConflict: "id" });
    await openBilling(page);
    await expect(page.locator("main").getByText("Płatność nie powiodła się.")).toBeVisible();
    await expect(page.locator("main").getByRole("button", { name: "Zaktualizuj kartę." })).toBeVisible();
    await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);
    await expect(page.locator("aside, nav").getByText("Płatność nie powiodła się.").first()).toBeVisible();
    await page.goto("/dashboard/training");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await shots(page, "past-due-settings", "/dashboard/settings/billing");

    // A change scheduled for the period's end (PAY3): its line in the next payment's place, yearly with the year's amount.
    const from = WARSAW_DAY.format(new Date(periodEnd));
    const scheduled = { status: "active", plan: "max", price_id: prices.maxMonthly, cancel_at_period_end: false, next_plan: "pro" };
    await client.from("user_plans").update({ plan: "max", source: "stripe" }).eq("user_id", sweepId);
    await client.from("subscriptions").upsert({ ...row, ...scheduled, next_period: "monthly" }, { onConflict: "id" });
    await openBilling(page);
    await expect(page.getByText(`Od ${from} plan Pro, 49 zł miesięcznie.`)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible();
    await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);
    await shots(page, "scheduled-settings", "/dashboard/settings/billing");
    await client.from("subscriptions").upsert({ ...row, ...scheduled, period: "yearly", next_period: "yearly" }, { onConflict: "id" });
    await openBilling(page);
    await expect(page.getByText(`Od ${from} plan Pro, 490 zł rocznie.`)).toBeVisible();
    // Cancelled as well: the cancellation wins.
    await client.from("subscriptions").upsert({ ...row, ...scheduled, next_period: "monthly", cancel_at_period_end: true }, { onConflict: "id" });
    await openBilling(page);
    await expect(page.locator("main").getByText(endingLine("Max", new Date(periodEnd)))).toBeVisible();
    await expect(page.getByText(/ plan Pro, /)).toHaveCount(0);
    await client.from("user_plans").update({ plan: "pro", source: "stripe" }).eq("user_id", sweepId);

    // Active again: no line, and "Następna płatność" is back.
    await client.from("subscriptions").upsert({ ...row, status: "active", cancel_at_period_end: false, next_plan: null, next_period: null }, { onConflict: "id" });
    await openBilling(page);
    await expect(page.getByText(/^Następna płatność: /)).toBeVisible();
    await expect(page.getByText("Płatność nie powiodła się.")).toHaveCount(0);
  } finally {
    await client.from("subscriptions").delete().eq("id", row.id);
  }
});

test("renewal: a new invoice, the period moves, the plan stays", async ({ page }) => {
  const { clock, subscription, start } = await subscribe("renewal");
  const before = (await rowOf(subscription.id))!.current_period_end!;
  await advance(clock.id, start + 32 * DAY);
  await expect.poll(async () => (await rowOf(subscription.id))?.current_period_end, { timeout: 60_000 }).not.toBe(before);
  expect((await rowOf(subscription.id))!.status).toBe("active");
  expect(await planOf()).toBe("pro");
  const invoices = await stripe.invoices.list({ subscription: subscription.id });
  expect(invoices.data.map((invoice) => [invoice.billing_reason, invoice.status])).toEqual([
    ["subscription_cycle", "paid"],
    ["subscription_create", "paid"],
  ]);
  await openBilling(page);
  await expect(page.getByText(/^Następna płatność: /)).toBeVisible();
});

test("cancel at the period's end: one line where the plan shows, then Free", async ({ page }) => {
  const { clock, subscription, start } = await subscribe("cancel");
  const cancelled = await stripe.subscriptions.update(subscription.id, { cancel_at_period_end: true });
  await expect.poll(async () => (await rowOf(subscription.id))?.cancel_at_period_end, { timeout: 60_000 }).toBe(true);
  const until = new Date(cancelled.items.data[0].current_period_end * 1000);
  const line = endingLine("Pro", until);

  await openBilling(page);
  const settingsLine = page.locator("main").getByText(line);
  await expect(settingsLine).toBeVisible();
  await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);
  await expect(page.locator("aside, nav").getByText(sidebarLine("Pro", until)).first()).toBeVisible();
  await page.goto("/dashboard/settings/upgrade");
  await expect(page.locator("main").getByText(line)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main").getByRole("button", { name: "Wznów" })).toBeVisible();

  await advance(clock.id, start + 33 * DAY);
  await expect.poll(async () => (await rowOf(subscription.id))?.status, { timeout: 60_000 }).toBe("canceled");
  await expect.poll(planOf, { timeout: 30_000 }).toBe("free");
  await openBilling(page);
  await expect(page.getByRole("heading", { name: "Plan Free" })).toBeVisible();
  await expect(page.getByText(line)).toHaveCount(0);
});

test("cancelled as the Customer Portal does (cancel_at, not cancel_at_period_end), then resumed", async ({ page }) => {
  const { subscription } = await subscribe("portal-cancel");
  const periodEnd = subscription.items.data[0].current_period_end;
  const until = new Date(periodEnd * 1000);
  const cancelled = await stripe.subscriptions.update(subscription.id, { cancel_at: periodEnd });
  // The shape the portal leaves: only cancel_at says it.
  expect(cancelled.cancel_at).toBe(periodEnd);
  expect(cancelled.cancel_at_period_end).toBe(false);
  await expect.poll(async () => (await rowOf(subscription.id))?.cancel_at_period_end, { timeout: 60_000 }).toBe(true);
  await openBilling(page);
  await expect(page.locator("main").getByText(endingLine("Pro", until))).toBeVisible();
  await expect(page.locator("aside, nav").getByText(sidebarLine("Pro", until)).first()).toBeVisible();
  await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);
  // The plan stays until the period ends.
  expect(await planOf()).toBe("pro");

  await stripe.subscriptions.update(subscription.id, { cancel_at: "" });
  await expect.poll(async () => (await rowOf(subscription.id))?.cancel_at_period_end, { timeout: 60_000 }).toBe(false);
  await openBilling(page);
  await expect(page.getByText(/^Następna płatność: /)).toBeVisible();
  await expect(page.getByText(/Subskrypcja anulowana/)).toHaveCount(0);
  expect(await planOf()).toBe("pro");
});

test("failed renewal: the line and no next payment, then Free with the invoice voided", async ({ page }) => {
  const { clock, subscription, start } = await subscribe("failed", { failingCard: true });
  await advance(clock.id, start + 32 * DAY);
  await expect.poll(async () => (await rowOf(subscription.id))?.status, { timeout: 60_000 }).toBe("past_due");
  expect(await planOf()).toBe("pro");

  await openBilling(page);
  await expect(page.locator("main").getByText("Płatność nie powiodła się.")).toBeVisible();
  await expect(page.locator("main").getByRole("button", { name: "Zaktualizuj kartę." })).toBeVisible();
  await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);
  await expect(page.locator("aside, nav").getByText("Płatność nie powiodła się.").first()).toBeVisible();
  // Nothing blocks practice: the training library opens as usual.
  await page.goto("/dashboard/training");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The card link goes to the portal's payment-method page.
  const portal = await page.request.post("/api/stripe/create-portal-session", { data: { flow: "payment" }, headers: { origin: BASE } });
  expect(portal.status()).toBe(200);
  expect(new URL(((await portal.json()) as { url: string }).url).host).toBe("billing.stripe.com");

  // Stripe's retries run out after ~2 weeks (the sandbox cancels then).
  await advance(clock.id, start + 47 * DAY);
  await expect.poll(async () => (await rowOf(subscription.id))?.status, { timeout: 90_000 }).toBe("canceled");
  await expect.poll(planOf, { timeout: 30_000 }).toBe("free");
  await expect.poll(async () => (await stripe.invoices.list({ subscription: subscription.id, status: "open" })).data.length, { timeout: 60_000, intervals: [3000] }).toBe(0);
  const failed = (await stripe.invoices.list({ subscription: subscription.id })).data.find((invoice) => invoice.billing_reason === "subscription_cycle")!;
  expect(failed.status).toBe("void");
  await openBilling(page);
  await expect(page.getByText("Do zapłaty")).toHaveCount(0);
  // The voided invoice isn't listed; the first, paid one is (PAY3).
  await expect(page.getByText("Anulowana")).toHaveCount(0);
  await expect(page.getByText("Opłacona")).toHaveCount(1);
  await expect(page.getByText("Płatność nie powiodła się.")).toHaveCount(0);
});

test("upgrade is charged now; downgrade waits for the period's end", async ({ page }) => {
  const { clock, customer, subscription, start } = await subscribe("change");
  // The portal's plan switch opens on the update flow.
  await expect(async () => {
    const portal = await page.request.post("/api/stripe/create-portal-session", { data: { flow: "update" }, headers: { origin: BASE } });
    expect(portal.status()).toBe(200);
    await page.goto(((await portal.json()) as { url: string }).url);
    await expect(page.getByText("Examax Max").first()).toBeVisible({ timeout: 20_000 });
  }).toPass({ timeout: 150_000, intervals: [10_000] });

  // What the portal does on an upgrade: a new full period from today, its price minus the unused part (PAY10).
  await advance(clock.id, start + 10 * DAY);
  await stripe.subscriptions.update(subscription.id, { items: [{ id: subscription.items.data[0].id, price: prices.maxMonthly }], proration_behavior: "always_invoice", billing_cycle_anchor: { type: "now" } });
  await expect.poll(planOf, { timeout: 60_000 }).toBe("max");
  const proration = (await stripe.invoices.list({ subscription: subscription.id })).data.find((invoice) => invoice.billing_reason === "subscription_update")!;
  expect(proration.status).toBe("paid");
  expect(proration.amount_paid).toBeGreaterThan(0);
  // In Polish (preferred_locales ["pl"]), as every line the customer sees.
  expect(proration.lines.data.map((line) => line.description).join(" ")).not.toMatch(/Unused time|Remaining time/);
  expect((await stripe.customers.retrieve(customer.id)) as Stripe.Customer).toMatchObject({ preferred_locales: ["pl"] });

  // What the portal does on a downgrade: Pro from the period's end, Max until then.
  const current = await stripe.subscriptions.retrieve(subscription.id);
  const periodEnd = current.items.data[0].current_period_end;
  const downgrade = async () => {
    const schedule = await stripe.subscriptionSchedules.create({ from_subscription: subscription.id });
    await stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: "release",
      phases: [
        { items: [{ price: prices.maxMonthly }], start_date: schedule.phases[0].start_date, end_date: periodEnd, proration_behavior: "none" },
        { items: [{ price: prices.proMonthly }], proration_behavior: "none" },
      ],
    });
    await expect.poll(async () => (await rowOf(subscription.id))?.next_plan, { timeout: 60_000 }).toBe("pro");
    return schedule.id;
  };
  const line = `Od ${WARSAW_DAY.format(new Date(periodEnd * 1000))} plan Pro, 49 zł miesięcznie.`;
  const first = await downgrade();
  expect(await planOf()).toBe("max");
  await openBilling(page);
  await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible();
  await expect(page.getByText(/^Następna płatność/)).toHaveCount(0);

  // Undone: the next payment is back.
  await stripe.subscriptionSchedules.release(first);
  await expect.poll(async () => (await rowOf(subscription.id))?.next_plan, { timeout: 60_000 }).toBeNull();
  await openBilling(page);
  await expect(page.getByText(/^Następna płatność: /)).toBeVisible();

  // Scheduled, then cancelled: the cancellation's line only. Then resumed and scheduled again.
  const second = await downgrade();
  await stripe.subscriptionSchedules.release(second);
  await stripe.subscriptions.update(subscription.id, { cancel_at: periodEnd });
  await expect.poll(async () => (await rowOf(subscription.id))?.cancel_at_period_end, { timeout: 60_000 }).toBe(true);
  await openBilling(page);
  await expect(page.locator("main").getByText(endingLine("Max", new Date(periodEnd * 1000)))).toBeVisible();
  await expect(page.getByText(line)).toHaveCount(0);
  await stripe.subscriptions.update(subscription.id, { cancel_at: "" });
  await expect.poll(async () => (await rowOf(subscription.id))?.cancel_at_period_end, { timeout: 60_000 }).toBe(false);

  // The switch itself: Pro, with nothing scheduled any more.
  await downgrade();
  await advance(clock.id, periodEnd + DAY);
  await expect.poll(planOf, { timeout: 90_000 }).toBe("pro");
  await expect.poll(async () => (await rowOf(subscription.id))?.next_plan, { timeout: 60_000 }).toBeNull();
  await openBilling(page);
  await expect(page.getByText(/^Następna płatność: /)).toBeVisible();
});

test("the invoice PDF: our name, the owner only, in Polish", async ({ page }) => {
  const { subscription } = await subscribe("invoice");
  const invoice = (await stripe.invoices.list({ subscription: subscription.id, limit: 1 })).data[0];

  await expect(async () => {
    await openBilling(page);
    await expect(page.getByRole("link", { name: "Pobierz" }).first()).toHaveAttribute("href", `/api/stripe/invoices/${invoice.id}/pdf`, { timeout: 10_000 });
  }).toPass({ timeout: 150_000, intervals: [10_000] });
  const response = await page.request.get(`/api/stripe/invoices/${invoice.id}/pdf`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("application/pdf");
  expect(response.headers()["content-disposition"]).toBe(`attachment; filename="Faktura-Examax-${invoice.number}.pdf"`);
  expect(response.headers()["cache-control"]).toContain("no-store");
  expect((await response.body()).subarray(0, 4).toString()).toBe("%PDF");
  // Another customer's invoice, a malformed id, and no session all give nothing.
  const foreign = (await stripe.invoices.list({ limit: 20 })).data.find((other) => other.customer !== invoice.customer && other.status !== "draft");
  if (foreign) expect((await page.request.get(`/api/stripe/invoices/${foreign.id}/pdf`)).status()).toBe(404);
  expect((await page.request.get("/api/stripe/invoices/not-an-id/pdf")).status()).toBe(404);
  await page.context().clearCookies({ name: "examax-dev-as" });
  await page.context().clearCookies({ name: "examax-dev-student" });
  expect([401, 404]).toContain((await page.request.get(`/api/stripe/invoices/${invoice.id}/pdf`)).status());
  // The invoice is written in Polish: its customer's locale is "pl" from creation.
  expect(((await stripe.customers.retrieve(invoice.customer as string)) as Stripe.Customer).preferred_locales).toEqual(["pl"]);
});
