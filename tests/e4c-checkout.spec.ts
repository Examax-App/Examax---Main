import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import type { BrowserContext, Frame, Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * E4c (6 Dec 2026): the onboarding's plan step, end to end against the Stripe sandbox and examax-dev. As the sweep
 * student (`examax-dev-as=sweep` beside the dev tool cookie, development and localhost only), never the dev student
 * the user tests with, and never an account on Main. Its rows are reset before each path and after the run, through
 * examax-dev's service key and always by its id; its Stripe customers are the sandbox's only (an sk_test_ key, checked).
 *
 * Opt-in, since it pays real sandbox checkouts and takes minutes: E4C=1. With E4C_LISTEN=1 it also waits for the
 * webhook forwarded by `stripe listen --api-key <sandbox key> --forward-to localhost:3000/api/stripe/webhook`.
 */

const stripeEnv = (() => {
  if (!existsSync(".env.development.local")) return null;
  const lines = readFileSync(".env.development.local", "utf8").split("\n");
  const value = (name: string) => lines.find((line) => line.startsWith(`${name}=`))?.slice(name.length + 1).trim() ?? "";
  const key = value("STRIPE_SECRET_KEY");
  return key.startsWith("sk_test_") ? { key, proMonthly: value("STRIPE_PRICE_PRO_MONTHLY"), webhookSecret: value("STRIPE_WEBHOOK_SECRET").replace(/^"|"$/g, "") } : null;
})();

test.skip(!process.env.E4C || Boolean(process.env.E2E_BASE_URL) || !stripeEnv || !sweepStudentEnv(), "opt-in (E4C=1): the Stripe sandbox and the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true });

const stripe = stripeEnv ? new Stripe(stripeEnv.key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const started = new Date().toISOString();
let sweepId = "";

/** Report evidence, off by default: E4C_SHOTS=<dir> saves screenshots (E4C_THEME=dark for the dark set), E4C_PROOF=<file> the rows. */
const theme = process.env.E4C_THEME === "dark" ? "dark" : "light";
async function shot(page: Page, name: string) {
  if (!process.env.E4C_SHOTS) return;
  mkdirSync(process.env.E4C_SHOTS, { recursive: true });
  await page.waitForTimeout(1000); // the step's fade-in and the theme settle
  await page.screenshot({ path: `${process.env.E4C_SHOTS}/${name}-${theme}.png` });
}
async function proof(label: string) {
  if (!process.env.E4C_PROOF) return;
  const client = db();
  const [plans, subscriptions, customers, events] = await Promise.all([
    client.from("user_plans").select("user_id, plan, source, updated_at").eq("user_id", sweepId),
    client.from("subscriptions").select("id, user_id, status, plan, period, cancel_at_period_end, current_period_end").eq("user_id", sweepId),
    client.from("billing_customers").select("user_id, stripe_customer_id").eq("user_id", sweepId),
    client.from("stripe_events").select("id, type, received_at").gte("received_at", started).order("received_at"),
  ]);
  appendFileSync(process.env.E4C_PROOF, JSON.stringify({ label, at: new Date().toISOString(), user_plans: plans.data, subscriptions: subscriptions.data ?? subscriptions.error, billing_customers: customers.data, stripe_events: events.data }, null, 1) + "\n");
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  expect(sweepId).toMatch(/^[0-9a-f-]{36}$/);
});

test.beforeEach(async ({ context, baseURL, browserName }) => {
  test.skip(browserName !== "chromium", "one browser pays");
  test.setTimeout(240_000);
  await resetSweep();
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: baseURL! }]);
  if (theme === "dark") await db().from("user_settings").update({ appearance: "dark" }).eq("user_id", sweepId);
});

test.afterAll(async () => {
  if (sweepId) await resetSweep({ deleteCustomers: true });
});

/** The subscriptions the resets ended. The customer stays between paths, so the app's read from Stripe (PAY4) stores these again, as cancelled. */
const endedByReset = new Set<string>();

/** The sweep student back to where it started: Free, onboarding pending, no billing rows, nothing the run added. By id only. */
async function resetSweep({ deleteCustomers = false } = {}) {
  const cancelled: string[] = [];
  // Between paths the customer stays (only its subscriptions end): Stripe's search keeps a deleted customer for up to a
  // minute, and the app would reuse its id. After the run it goes; one already gone is skipped.
  for (const customer of await sweepCustomers()) {
    if ((customer as Stripe.Customer & { deleted?: boolean }).deleted) continue;
    const subscriptions = await stripe.subscriptions.list({ customer: customer.id, status: "all" }).catch(() => null);
    for (const subscription of subscriptions?.data ?? []) if (subscription.status !== "canceled" && subscription.status !== "incomplete_expired") cancelled.push((await stripe.subscriptions.cancel(subscription.id)).id);
    for (const id of cancelled) endedByReset.add(id);
    if (deleteCustomers) await stripe.customers.del(customer.id).catch((error: { code?: string }) => {
      if (error.code !== "resource_missing") throw error;
    });
  }
  const client = db();
  // With the listener on, the cancel's own webhook writes the row again: wait for it, then clear, so it can't land later.
  if (process.env.E4C_LISTEN && cancelled.length) {
    await expect.poll(async () => (await client.from("subscriptions").select("id").in("id", cancelled).eq("status", "canceled")).data?.length ?? 0, { timeout: 60_000 }).toBe(cancelled.length);
  }
  for (const table of ["subscriptions", "billing_customers", "user_topic_prefs", "notifications", "push_subscriptions"]) await client.from(table).delete().eq("user_id", sweepId);
  await client.from("activity_events").delete().eq("user_id", sweepId).gte("created_at", started);
  // The photo's file too, not only its path: a signed-up student's would stay behind.
  const { data: photos } = await client.storage.from("avatars").list(sweepId);
  if (photos?.length) await client.storage.from("avatars").remove(photos.map((photo) => `${sweepId}/${photo.name}`));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null, avatar_path: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await client
    .from("user_settings")
    .update({ appearance: "light", tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", reminders_push: false, reminders_email: false, reminders_time: "17:00", reminders_days: [1, 2, 3, 4, 5], discovery_source: null, learner_status: null, daily_goal_minutes: null, notifications: {} })
    .eq("user_id", sweepId);
}

/** The sandbox customers that are the sweep student's: linked by its id, or made from its address before the link. */
async function sweepCustomers() {
  const [linked, byEmail] = await Promise.all([stripe.customers.search({ query: `metadata['supabase_user_id']:'${sweepId}'` }), stripe.customers.list({ email: sweepStudentEnv()!.email, limit: 20 })]);
  return [...new Map([...linked.data, ...byEmail.data].map((customer) => [customer.id, customer])).values()];
}

/** The sweep student's billing rows on examax-dev, without the subscriptions an earlier path's reset ended. */
async function billingRows(userId = sweepId) {
  const client = db();
  const [plans, subscriptions, customers, profile] = await Promise.all([
    client.from("user_plans").select("plan, source").eq("user_id", userId),
    client.from("subscriptions").select("id, status").eq("user_id", userId),
    client.from("billing_customers").select("stripe_customer_id").eq("user_id", userId),
    client.from("profiles").select("onboarding_state, onboarding_draft").eq("id", userId).maybeSingle(),
  ]);
  return { plans: plans.data ?? [], subscriptions: (subscriptions.data ?? []).filter((row) => !(endedByReset.has(row.id as string) && row.status === "canceled")), customers: customers.data ?? [], profile: profile.data as { onboarding_state: string; onboarding_draft: { answers?: { plan?: string; period?: string } } | null } | null };
}

/** Through the onboarding to the plan step, the shortest way (the eighth-grade exam, the rest skipped). */
async function toPlanStep(page: Page) {
  await page.goto("/dashboard/onboarding");
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Sweep");
  await page.getByLabel("Wiek").fill("14");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await expect(page.getByRole("heading", { name: "Przypominać Ci o nauce?" })).toBeVisible();
  await page.getByRole("button", { name: "Może później" }).click();
  await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: /Może później|Dalej/ }).first().click();
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
}

/** Picks a paid plan on the plan step: the session is made (its answer checked, so a refusal says why), then Stripe opens. */
async function choose(page: Page, button: string) {
  const made = page.waitForResponse((response) => response.url().endsWith("/api/stripe/create-checkout-session"), { timeout: 60_000 });
  await page.getByRole("button", { name: button }).click();
  const response = await made;
  if (response.status() !== 200) throw new Error(`create-checkout-session ${response.status()}: ${await response.text().catch(() => "")}`);
}

/** Stripe's payment form (the Payment Element's frame on the hosted page). */
async function paymentFrame(page: Page): Promise<Frame> {
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  await expect.poll(() => page.frames().some((frame) => frame.url().includes("elements-inner-habanero")), { timeout: 60_000 }).toBe(true);
  return page.frames().find((frame) => frame.url().includes("elements-inner-habanero"))!;
}

/** Pays on Stripe's page with a test card. */
async function payWith(page: Page, card: string) {
  const pay = await paymentFrame(page);
  await pay.getByText("Karta").first().click();
  await pay.locator("input[name=number]").fill(card);
  await pay.locator("input[name=expiry]").fill("12 / 34");
  await pay.locator("input[name=cvc]").fill("123");
  await pay.locator("input[name=name]").fill("Sweep Student");
  await pay.locator("[data-testid=payment-form-submit-button]").click();
  return pay;
}

/** A paid return: preparing, the finish, then Start. The Checkout Session's id from the return address. */
async function paidReturn(page: Page) {
  await page.waitForURL(/\/dashboard\/onboarding\?checkout=cs_test_/, { timeout: 90_000, waitUntil: "commit" });
  const sessionId = new URL(page.url()).searchParams.get("checkout")!;
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(600);
  await shot(page, "3-preparing-after-paid-return");
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 90_000 });
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  return sessionId;
}

const confirm = (page: Page, baseURL: string, sessionId: string) => page.request.post("/api/stripe/confirm-checkout", { headers: { origin: new URL(baseURL).origin }, data: { sessionId } });

test("1. Free: preparing, Start with the Free limits, the plan stays free", async ({ page }) => {
  await toPlanStep(page);
  await page.getByRole("radio", { name: /Rocznie/ }).click();
  await shot(page, "5-plan-step-yearly-chip");
  await page.getByRole("radio", { name: /Miesięcznie/ }).click();
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  await expect(page.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*100/, { timeout: 30_000 });
  const rows = await billingRows();
  expect(rows.plans).toEqual([{ plan: "free", source: "default" }]);
  expect(rows.subscriptions).toEqual([]);
  expect(rows.profile?.onboarding_state).toBe("done");
  await proof("path 1: Free");
});

test("2 + 6. Pro monthly, paid: Polish Checkout, the return confirms it, Start and Settings show Pro; a second confirm and the webhook change nothing", async ({ page, baseURL }) => {
  await toPlanStep(page);
  await shot(page, "1-plan-step");
  await choose(page, "Wybierz Pro miesięcznie");
  const pay = await paymentFrame(page);
  await expect(pay.getByText("Karta").first()).toBeVisible();
  await expect(page.getByText("Zasubskrybuj produkt Examax Pro")).toBeVisible();
  await shot(page, "2-stripe-checkout-pl");
  await payWith(page, "4242424242424242");
  const sessionId = await paidReturn(page);
  await expect(page.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*300/, { timeout: 30_000 });
  if (process.env.E4C_SHOTS) {
    await expect(page.getByText("Plan na dziś")).toBeVisible({ timeout: 30_000 });
    const tour = page.getByRole("button", { name: "Pomiń" });
    if (await tour.isVisible()) await tour.click();
    await shot(page, "4-start-on-pro");
  }
  await page.goto("/dashboard/settings");
  await expect(page.getByText("Plan Pro").first()).toBeVisible({ timeout: 30_000 });

  const once = await billingRows();
  expect(once.plans.map((row) => row.plan)).toEqual(["pro"]);
  expect(once.subscriptions).toHaveLength(1);
  expect(once.customers).toHaveLength(1);
  await proof("path 2: Pro monthly, after the return's confirm");

  // Idempotent: the same return confirmed again, then (with the listener) the webhook's own copy.
  expect(await (await confirm(page, baseURL!, sessionId)).json()).toEqual({ status: "paid", plan: "pro", period: "monthly" });
  if (process.env.E4C_LISTEN) {
    await expect.poll(async () => (await db().from("stripe_events").select("id").eq("type", "checkout.session.completed").gte("received_at", started)).data?.length ?? 0, { timeout: 60_000 }).toBeGreaterThan(0);
  }
  const twice = await billingRows();
  expect(twice.plans.map((row) => row.plan)).toEqual(["pro"]);
  expect(twice.subscriptions).toHaveLength(1);
  expect(twice.customers).toHaveLength(1);
  await proof("path 6: after a second confirm and the forwarded webhook");
});

test("3. Max yearly, paid: ends on Max", async ({ page }) => {
  await toPlanStep(page);
  await page.getByRole("radio", { name: /Rocznie/ }).or(page.getByRole("button", { name: /Rocznie/ })).first().click();
  await choose(page, "Wybierz Max rocznie");
  await payWith(page, "4242424242424242");
  await paidReturn(page);
  await expect(page.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*600/, { timeout: 30_000 });
  const rows = await billingRows();
  expect(rows.plans.map((row) => row.plan)).toEqual(["max"]);
  expect(rows.subscriptions).toHaveLength(1);
  await proof("path 3: Max yearly");
});

test("4. Cancel at Stripe: back on the plan step, nothing written, the draft kept", async ({ page }) => {
  await toPlanStep(page);
  await choose(page, "Wybierz Pro miesięcznie");
  await paymentFrame(page);
  await page.getByTestId("business-link").click();
  await page.waitForURL(/\/dashboard\/onboarding\?checkout=cancel/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible({ timeout: 60_000 });
  const rows = await billingRows();
  expect(rows.plans.map((row) => row.plan)).toEqual(["free"]);
  expect(rows.subscriptions).toEqual([]);
  expect(rows.profile?.onboarding_state).toBe("pending");
  expect(rows.profile?.onboarding_draft?.answers).toMatchObject({ plan: "pro", period: "monthly" });
});

test("5. A declined card: Stripe keeps the student on its page; leaving is the cancel path", async ({ page }) => {
  await toPlanStep(page);
  await choose(page, "Wybierz Pro miesięcznie");
  const pay = await payWith(page, "4000000000000002");
  await expect(pay.getByText(/odrzucon/i).first()).toBeVisible({ timeout: 60_000 });
  expect(page.url()).toContain("checkout.stripe.com");
  await page.getByTestId("business-link").click();
  await page.waitForURL(/\/dashboard\/onboarding\?checkout=cancel/, { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible({ timeout: 60_000 });
  const rows = await billingRows();
  expect(rows.plans.map((row) => row.plan)).toEqual(["free"]);
  expect(rows.subscriptions).toEqual([]);
});

test("8. Ulepsz plan's checkout with no webhook: the plan is on at the return, and the late events change nothing", async ({ page, baseURL }) => {
  test.skip(Boolean(process.env.E4C_LISTEN), "the webhook must not arrive by itself");
  const client = db();
  const profile = (await client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single()).data as { id: string };
  await client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId);
  await client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId);
  const origin = new URL(baseURL!).origin;

  const made = await page.request.post("/api/stripe/create-checkout-session", { headers: { origin }, data: { plan: "pro", period: "monthly" } });
  expect(made.status()).toBe(200);
  await page.goto(((await made.json()) as { url: string }).url);
  const status = page.waitForResponse((response) => response.url().endsWith("/api/stripe/checkout-status"), { timeout: 120_000 });
  await payWith(page, "4242424242424242");
  const answered = await status;
  const { sessionId } = answered.request().postDataJSON() as { sessionId: string };
  // Only the session's id is sent, and only yes or no comes back.
  expect(Object.keys(answered.request().postDataJSON())).toEqual(["sessionId"]);
  expect(await answered.json()).toEqual({ confirmed: true });
  await expect(page.getByText("Dziękujemy. Plan Pro jest aktywny.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Plan włączy się po potwierdzeniu.")).toHaveCount(0);
  const once = await billingRows();
  expect(once.plans).toEqual([{ plan: "pro", source: "stripe" }]);
  expect(once.subscriptions).toEqual([{ id: expect.stringMatching(/^sub_/), status: "active" }]);
  expect(once.customers).toHaveLength(1);

  // The same return again writes nothing new.
  expect(await (await page.request.post("/api/stripe/checkout-status", { headers: { origin }, data: { sessionId } })).json()).toEqual({ confirmed: true });
  expect(await billingRows()).toEqual(once);

  // Now this purchase's webhooks, signed as Stripe signs them, the newest first so the oldest state comes last; then
  // a "created" from before the payment, which a late or reordered delivery can bring. Each is sent twice.
  // By its subscription: the customer is shared with the paths before.
  const subscriptionId = once.subscriptions[0].id as string;
  // From Stripe's own clock: this computer's was once an hour fast, and the list came back empty (23 Dec 2026).
  const paidFrom = (await stripe.checkout.sessions.retrieve(sessionId)).created - 60;
  const types = ["checkout.session.completed", "customer.subscription.created", "customer.subscription.updated", "invoice.paid"];
  const own = async () => (await stripe.events.list({ types, created: { gte: paidFrom }, limit: 100 })).data.filter((event) => JSON.stringify(event.data.object).includes(subscriptionId));
  await expect.poll(async () => new Set((await own()).map((event) => event.type)).has("invoice.paid"), { timeout: 60_000 }).toBe(true);
  const events = await own();
  const created = events.find((event) => event.type === "customer.subscription.created")!;
  const stale = { ...created, id: `evt_stale${randomBytes(8).toString("hex")}`, data: { object: { ...created.data.object, status: "incomplete" } } };
  for (const event of [...events, stale]) {
    for (let sent = 0; sent < 2; sent++) {
      const payload = JSON.stringify(event);
      const signature = await stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: stripeEnv!.webhookSecret });
      const answer = await page.request.post("/api/stripe/webhook", { headers: { "stripe-signature": signature, "content-type": "application/json" }, data: payload });
      expect(answer.status(), event.type).toBe(200);
    }
  }
  const claimed = await client.from("stripe_events").select("id").in("id", [...events, stale].map((event) => event.id));
  expect(claimed.data).toHaveLength(events.length + 1);
  expect(await billingRows()).toEqual(once);
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^Następna płatność: /)).toBeVisible();
  await client.from("stripe_events").delete().eq("id", stale.id);
});

test("7. Someone else's paid session id: refused, nothing written for either student", async ({ page, browser, baseURL }) => {
  const client = db();
  const email = `e4c-${randomBytes(6).toString("hex")}@examax.test`;
  const made = await client.auth.admin.createUser({ email, email_confirm: true });
  const otherId = made.data.user!.id;
  let other: BrowserContext | null = null;
  let sessionId = "";
  try {
    // The other student's own paid checkout, in the app's shape (lib/stripe/checkout.ts), paid on Stripe's page.
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: stripeEnv!.proMonthly, quantity: 1 }],
      locale: "pl",
      client_reference_id: otherId,
      customer_email: email,
      subscription_data: { metadata: { supabase_user_id: otherId, plan: "pro", period: "monthly" } },
      success_url: `${baseURL}/?e4c=done`,
      cancel_url: `${baseURL}/?e4c=cancel`,
      managed_payments: { enabled: false },
      adaptive_pricing: { enabled: false },
      integration_identifier: "examax_upgrade_qvhtmzkr",
    } as Stripe.Checkout.SessionCreateParams);
    sessionId = session.id;
    other = await browser.newContext();
    const payer = await other.newPage();
    await payer.goto(session.url!);
    await payWith(payer, "4242424242424242");
    await expect.poll(async () => (await stripe.checkout.sessions.retrieve(session.id)).payment_status, { timeout: 90_000 }).toBe("paid");

    // The sweep student posts it as its own.
    await page.goto("/dashboard/onboarding");
    const answer = await confirm(page, baseURL!, sessionId);
    expect(await answer.json()).toEqual({ status: "refused" });
    const status = await page.request.post("/api/stripe/checkout-status", { headers: { origin: new URL(baseURL!).origin }, data: { sessionId } });
    expect(await status.json()).toEqual({ confirmed: false });
    const sweep = await billingRows();
    expect(sweep.plans.map((row) => row.plan)).toEqual(["free"]);
    expect(sweep.subscriptions).toEqual([]);
    expect(sweep.customers).toEqual([]);
  } finally {
    await other?.close();
    if (sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      if (typeof session.subscription === "string") await stripe.subscriptions.cancel(session.subscription).catch(() => undefined);
      if (typeof session.customer === "string") await stripe.customers.del(session.customer).catch(() => undefined);
    }
    for (const table of ["subscriptions", "billing_customers", "user_plans"]) await client.from(table).delete().eq("user_id", otherId);
    await client.auth.admin.deleteUser(otherId);
    expect((await client.auth.admin.getUserById(otherId)).data.user).toBeNull();
  }
});
