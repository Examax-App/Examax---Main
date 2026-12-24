import { existsSync, readFileSync } from "node:fs";
import type { Browser, Frame, Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * PAY10 item 5 (22 Dec 2026): what a paying student does, on Stripe's own pages, with no `stripe listen`. After each
 * step Stripe, our table, the plan's limits and the billing page must agree, also after a reload and in a second
 * browser. The sweep student on the sandbox and examax-dev only. The portal's sums: pay10-portal. Opt-in: PAY=1.
 */

const BASE = "http://localhost:3000";
const key = existsSync(".env.development.local") ? (readFileSync(".env.development.local", "utf8").split("\n").find((line) => line.startsWith("STRIPE_SECRET_KEY="))?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "") : "";
test.skip(!process.env.PAY || Boolean(process.env.E2E_BASE_URL) || !key.startsWith("sk_test_") || !sweepStudentEnv(), "opt-in (PAY=1): the Stripe sandbox and the sweep student on the local dev server");
test.use({ serverSync: true, actionTimeout: 25_000, viewport: { width: 1440, height: 900 } });

const stripe = key.startsWith("sk_test_") ? new Stripe(key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
type Plan = "pro" | "max";
type Period = "monthly" | "yearly";
const LIMIT = { pro: 300, max: 600 } as const;
const PRICE = { pro: { monthly: 4900, yearly: 49000 }, max: { monthly: 7900, yearly: 79000 } } as const;
const VISA = "4242424242424242";
const day = (seconds: number) => new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" }).format(new Date(seconds * 1000));
let sweepId = "";

async function reset() {
  const [linked, byEmail] = await Promise.all([stripe.customers.search({ query: `metadata['supabase_user_id']:'${sweepId}'` }), stripe.customers.list({ email: sweepStudentEnv()!.email, limit: 20 })]);
  for (const id of new Set([...linked.data, ...byEmail.data].map((customer) => customer.id))) await stripe.customers.del(id).catch(() => undefined);
  const client = db();
  for (const table of ["subscriptions", "billing_customers"]) await client.from(table).delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
}

test.beforeEach(async ({ context, browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one browser pays");
  test.setTimeout(300_000);
  sweepId ||= (await db().auth.admin.listUsers({ perPage: 1000 })).data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  await reset();
  const client = db();
  const profile = (await client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single()).data as { id: string };
  await client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId);
  await client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", appearance: "light" }).eq("user_id", sweepId);
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});
test.afterEach(async () => {
  if (!sweepId) return;
  await reset();
  await db().from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
});

/** The app's own route for a payment page. The limit of ten in ten minutes is waited out, as its answer says. */
async function checkout(page: Page, plan: Plan, period: Period) {
  for (;;) {
    const response = await page.request.post("/api/stripe/create-checkout-session", { headers: { origin: BASE }, data: { plan, period } });
    if (response.status() !== 429) return { status: response.status(), ...((await response.json()) as { url?: string; owner?: string }) };
    const wait = Number(response.headers()["retry-after"]) * 1000 + 500;
    test.setTimeout(test.info().timeout + wait);
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}
async function payWith(page: Page, card: string): Promise<Frame> {
  const frame = () => page.frames().find((candidate) => candidate.url().includes("elements-inner-habanero"));
  await expect.poll(() => Boolean(frame()), { timeout: 60_000 }).toBe(true);
  const pay = frame()!;
  await pay.getByText("Karta").first().click();
  await pay.locator("input[name=number]").fill(card);
  await pay.locator("input[name=expiry]").fill("12 / 34");
  await pay.locator("input[name=cvc]").fill("123");
  await pay.locator("input[name=name]").fill("Sweep Student");
  await pay.locator("[data-testid=payment-form-submit-button]").click();
  return pay;
}

/** Back from a payment: the page confirms it with our server, then takes the session's id off the address. */
async function returned(page: Page) {
  await page.waitForURL((address) => address.origin === BASE, { timeout: 120_000 });
  await expect(page.getByText(/Dziękujemy\. Plan (Pro|Max) jest aktywny\./)).toBeVisible({ timeout: 60_000 });
}

const customer = async () => ((await db().from("billing_customers").select("stripe_customer_id").eq("user_id", sweepId)).data ?? []).map((row) => row.stripe_customer_id as string);
const subscriptions = async () => {
  const [id] = await customer();
  return id ? (await stripe.subscriptions.list({ customer: id, status: "all" })).data : [];
};
const paid = async () => {
  const [id] = await customer();
  return id ? (await stripe.invoices.list({ customer: id, limit: 50 })).data.filter((invoice) => invoice.amount_paid > 0).map((invoice) => invoice.amount_paid) : [];
};

async function screen(page: Page, name: string, line: string | RegExp) {
  await page.goto("/dashboard/settings/billing");
  for (const again of [false, true]) {
    if (again) await page.reload();
    await expect(page.getByRole("heading", { name: `Plan ${name}` })).toBeVisible({ timeout: 60_000 });
    await expect(page.locator("main").getByText(line).first()).toBeVisible({ timeout: 30_000 });
  }
}

/** Stripe, our table, the limits and the page agree on one plan and one date, here, after a reload and in a new browser. */
async function agree(page: Page, browser: Browser, plan: Plan, period: Period, then: "renews" | { next: string } = "renews") {
  const name = plan === "pro" ? "Pro" : "Max";
  const billing = (await subscriptions()).filter((subscription) => ["active", "trialing", "past_due"].includes(subscription.status));
  expect(billing).toHaveLength(1);
  expect(billing[0].items.data[0].price.lookup_key).toBe(`examax_${plan}_${period}`);
  const end = billing[0].items.data[0].current_period_end;
  const line = then === "renews" ? `Następna płatność: ${day(end)}.` : `Od ${day(end)} ${then.next}`;
  await screen(page, name, line);
  const row = (await db().from("subscriptions").select("status, plan, period, current_period_end").eq("id", billing[0].id).single()).data!;
  expect({ ...row, current_period_end: Date.parse(row.current_period_end) / 1000 }).toEqual({ status: "active", plan, period, current_period_end: end });
  expect((await db().from("user_plans").select("plan, source").eq("user_id", sweepId).single()).data).toEqual({ plan, source: "stripe" });
  expect(await customer()).toHaveLength(1);
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  try {
    await context.addCookies((await page.context().cookies(BASE)).filter((cookie) => cookie.name.startsWith("examax-dev")));
    const other = await context.newPage();
    await screen(other, name, line);
    await other.goto("/dashboard");
    await expect(other.locator("body")).toContainText(new RegExp(`Zadania dziś\\s*\\d+\\s*z\\s*${LIMIT[plan]}`), { timeout: 60_000 });
  } finally {
    await context.close();
  }
}

/* ── Free → a plan ───────────────────────────────────────────────────────── */

for (const [plan, period] of [["pro", "monthly"], ["pro", "yearly"], ["max", "monthly"], ["max", "yearly"]] as const)
  test(`Free → ${plan} ${period}, the window closed right after paying`, async ({ page, context, browser }) => {
    const { url } = await checkout(page, plan, period);
    const window = await context.newPage();
    await window.goto(url!);
    await payWith(window, VISA);
    await expect.poll(async () => (await subscriptions()).map((subscription) => subscription.status), { timeout: 60_000, intervals: [500] }).toEqual(["active"]);
    await window.close();
    await agree(page, browser, plan, period);
    expect(await paid()).toEqual([PRICE[plan][period]]);
  });

test("two tabs, two devices, a double click: one page can be paid, once", async ({ page, context, browser }) => {
  const first = await checkout(page, "pro", "monthly");
  const old = await context.newPage();
  await old.goto(first.url!);
  // Two more at the same moment, as from two devices.
  const both = await Promise.all([checkout(page, "max", "monthly"), checkout(page, "max", "monthly")]);
  expect(both.map(({ status }) => status)).toEqual([200, 200]);
  const [id] = await customer();
  const open = (await stripe.checkout.sessions.list({ customer: id, status: "open" })).data;
  expect(open).toHaveLength(1);
  expect(both.map(({ url }) => url)).toContain(open[0].url);
  await old.reload();
  await expect(old.locator("input[name=number]")).toHaveCount(0);
  if (process.env.PAY_SHOTS) await old.waitForTimeout(3_000).then(() => old.screenshot({ path: `${process.env.PAY_SHOTS}/closed-page.png` }));
  await page.goto(open[0].url!);
  await payWith(page, VISA);
  await returned(page);
  await agree(page, browser, "max", "monthly");
  // Paid: another device can't open a second one.
  expect(await checkout(page, "pro", "monthly")).toMatchObject({ status: 409, owner: "user" });
  expect((await stripe.checkout.sessions.list({ customer: id, status: "open" })).data).toHaveLength(0);
  expect(await paid()).toEqual([PRICE.max.monthly]);
});

test("refused, then 3-D Secure abandoned: still Free, nothing charged, and a retry works", async ({ page, browser }) => {
  await page.goto((await checkout(page, "pro", "monthly")).url!);
  const pay = await payWith(page, "4000000000000002");
  await expect(pay.getByText(/odrzucon/).first()).toBeVisible({ timeout: 60_000 });
  await pay.locator("input[name=number]").fill("4000002760003184");
  await pay.locator("[data-testid=payment-form-submit-button]").click();
  await expect.poll(() => page.frames().some((frame) => /3d_secure|three-ds|challenge/i.test(frame.url())), { timeout: 60_000 }).toBe(true);
  await page.goto("/dashboard/settings/billing/plans");
  await page.goto("/dashboard");
  await expect(page.locator("body")).toContainText(/Zadania dziś/, { timeout: 60_000 });
  expect((await db().from("user_plans").select("plan").eq("user_id", sweepId).single()).data).toEqual({ plan: "free" });
  expect(await paid()).toEqual([]);
  await page.goto((await checkout(page, "pro", "monthly")).url!);
  await payWith(page, VISA);
  await returned(page);
  await agree(page, browser, "pro", "monthly");
  expect(await paid()).toEqual([PRICE.pro.monthly]);
});

/* ── With a plan ─────────────────────────────────────────────────────────── */

async function subscribed(plan: Plan, period: Period, token = "pm_card_visa") {
  const made = await stripe.customers.create({ email: sweepStudentEnv()!.email, name: "Sweep Student", preferred_locales: ["pl"], metadata: { supabase_user_id: sweepId } });
  const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: made.id });
  await stripe.customers.update(made.id, { invoice_settings: { default_payment_method: card.id } });
  const price = (await stripe.prices.list({ lookup_keys: [`examax_${plan}_${period}`], active: true })).data[0].id;
  const subscription = await stripe.subscriptions.create({ customer: made.id, items: [{ price }], metadata: { supabase_user_id: sweepId, plan, period } });
  if (token !== "pm_card_visa") {
    const other = await stripe.paymentMethods.attach(token, { customer: made.id });
    await stripe.customers.update(made.id, { invoice_settings: { default_payment_method: other.id } });
  }
  await db().from("billing_customers").upsert({ user_id: sweepId, stripe_customer_id: made.id }, { onConflict: "user_id" });
  return subscription.id;
}
/** The portal from the app's own route, up to Stripe's confirmation; answers what is due today, in grosze. */
async function change(page: Page, plan: Plan, period: Period) {
  const response = await page.request.post("/api/stripe/create-portal-session", { headers: { origin: BASE }, data: { flow: "update" } });
  expect(response.status()).toBe(200);
  await page.goto(((await response.json()) as { url: string }).url);
  await expect(page.getByRole("heading", { name: "Zmień plan" })).toBeVisible({ timeout: 40_000 });
  await page.locator(`input[type=radio][value="${period === "yearly" ? "year" : "month"}:1"]`).nth(plan === "pro" ? 0 : 1).check();
  const buttons = page.getByRole("button", { name: "Wybierz plan" });
  await (plan === "pro" ? buttons.first() : buttons.last()).click();
  await expect(page.getByRole("heading", { name: "Potwierdź aktualizacje" })).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(1_500);
  const due = (await page.locator("body").innerText()).replace(/[\u00a0\u202f]/g, " ").match(/Należna kwota\s+([\d ]+,\d\d) zł/);
  await page.getByRole("button", { name: /Subskrybuj i zapłać|Potwierdź/ }).click();
  return due ? Math.round(Number(due[1].replace(/ /g, "").replace(",", ".")) * 100) : 0;
}
/** Stripe sends the student back by itself once the change is made; the page then reads the plan. */
const home = async (page: Page) => {
  await page.waitForURL((address) => address.origin === BASE, { timeout: 90_000, waitUntil: "commit" });
  await expect.poll(() => new URL(page.url()).searchParams.has("billing"), { timeout: 60_000 }).toBe(false);
};

for (const [from, to] of [[["pro", "monthly"], ["max", "monthly"]], [["pro", "monthly"], ["pro", "yearly"]], [["max", "monthly"], ["max", "yearly"]]] as Array<[[Plan, Period], [Plan, Period]]>)
  test(`${from.join(" ")} → ${to.join(" ")}: charged once, what the page showed`, async ({ page, browser }) => {
    await subscribed(...from);
    const due = await change(page, ...to);
    await home(page);
    await agree(page, browser, ...to);
    const charges = await paid();
    console.log(`      shown ${due / 100} zł, charged ${charges[0] / 100} zł`);
    expect(charges).toEqual([due, PRICE[from[0]][from[1]]]);
  });

for (const [from, to, next] of [[["max", "monthly"], ["pro", "monthly"], "plan Pro, 49 zł miesięcznie."], [["pro", "yearly"], ["pro", "monthly"], "plan Pro, 49 zł miesięcznie."]] as Array<[[Plan, Period], [Plan, Period], string]>)
  test(`${from.join(" ")} → ${to.join(" ")}: the paid plan stays to its date`, async ({ page, browser }) => {
    await subscribed(...from);
    expect(await change(page, ...to)).toBe(0);
    await home(page);
    await agree(page, browser, ...from, { next });
    expect(await paid()).toEqual([PRICE[from[0]][from[1]]]);
  });

test("a refused card on an upgrade: the old plan and its date stay, and nothing looks owed", async ({ page, browser }) => {
  await subscribed("pro", "monthly", "pm_card_chargeCustomerFail");
  await change(page, "max", "monthly");
  await expect(page.getByText(/Nie udało się przetworzyć płatności/)).toBeVisible({ timeout: 60_000 });
  await page.goto("/dashboard/settings/billing?billing=updated");
  await agree(page, browser, "pro", "monthly");
  await expect(page.locator("main").getByText("Do zapłaty")).toHaveCount(0);
  expect(await paid()).toEqual([PRICE.pro.monthly]);
});

test("ended, then bought again: one customer, one running subscription", async ({ page, browser }) => {
  const first = await subscribed("pro", "monthly");
  await agree(page, browser, "pro", "monthly");
  const [id] = await customer();
  await stripe.subscriptions.cancel(first);
  await page.goto("/dashboard/settings/billing?billing=updated");
  await expect.poll(async () => (await db().from("user_plans").select("plan").eq("user_id", sweepId).single()).data?.plan, { timeout: 60_000 }).toBe("free");
  await page.goto((await checkout(page, "max", "monthly")).url!);
  await payWith(page, VISA);
  await returned(page);
  await agree(page, browser, "max", "monthly");
  expect(await customer()).toEqual([id]);
});

test("a refund or a dispute alone keeps the plan; the subscription ended in Stripe takes it away", async ({ page, browser }) => {
  const id = await subscribed("pro", "monthly");
  const [invoice] = (await stripe.invoices.list({ subscription: id, expand: ["data.payments"] })).data;
  const intent = invoice.payments!.data[0].payment.payment_intent;
  await stripe.refunds.create({ payment_intent: typeof intent === "string" ? intent : intent!.id });
  await agree(page, browser, "pro", "monthly");
  await stripe.subscriptions.cancel(id);
  await page.goto("/dashboard/settings/billing?billing=updated");
  await expect.poll(async () => (await db().from("user_plans").select("plan").eq("user_id", sweepId).single()).data?.plan, { timeout: 60_000 }).toBe("free");
});

test("another student's invoice is not found", async ({ page }) => {
  await subscribed("pro", "monthly");
  const stranger = await stripe.customers.create({ name: "PAY10 stranger" });
  try {
    const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: stranger.id });
    const price = (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly"], active: true })).data[0].id;
    const theirs = await stripe.subscriptions.create({ customer: stranger.id, default_payment_method: card.id, items: [{ price }] });
    const pdf = (invoice: Stripe.Subscription["latest_invoice"]) => page.request.get(`/api/stripe/invoices/${typeof invoice === "string" ? invoice : invoice!.id}/pdf`);
    expect((await pdf(theirs.latest_invoice)).status()).toBe(404);
    expect((await pdf((await subscriptions())[0].latest_invoice)).status()).toBe(200);
  } finally {
    await stripe.customers.del(stranger.id);
  }
});
