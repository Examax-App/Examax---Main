import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import type { APIRequestContext, Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * PAY6 (16 Dec 2026): plan changes in Examax's own sheet, against the Stripe sandbox and examax-dev, as the sweep
 * student (`examax-dev-as=sweep`), with no `stripe listen`. "money:" tests only call POST /api/stripe/change-plan and
 * compare with Stripe; "sheet:" tests click through it in Chromium, Stripe's 3-D Secure page included.
 *
 * Opt-in: PAY=1. PAY_SHOTS=<dir> saves the sheet, light and dark, at 1440 and 390. Its customers and clocks are deleted
 * afterwards, and the sweep student's rows reset.
 */

const BASE = "http://localhost:3000";
const env = (() => {
  if (!existsSync(".env.development.local")) return null;
  const line = readFileSync(".env.development.local", "utf8").split("\n").find((candidate) => candidate.startsWith("STRIPE_SECRET_KEY="));
  const key = line?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  return key.startsWith("sk_test_") ? { key } : null;
})();

test.skip(!process.env.PAY || Boolean(process.env.E2E_BASE_URL) || !env || !sweepStudentEnv(), "opt-in (PAY=1): the Stripe sandbox and the sweep student on the local dev server");
test.describe.configure({ mode: "default" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const stripe = env ? new Stripe(env.key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const DAY = 86_400;
const WARSAW_DAY = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Warsaw" });
const day = (seconds: number) => WARSAW_DAY.format(new Date(seconds * 1000));

type Plan = { plan: "pro" | "max"; period: "monthly" | "yearly" };
const PRO: Plan = { plan: "pro", period: "monthly" };
const PRO_YEAR: Plan = { plan: "pro", period: "yearly" };
const MAX: Plan = { plan: "max", period: "monthly" };
const MAX_YEAR: Plan = { plan: "max", period: "yearly" };
const prices = new Map<string, string>();
const priceOf = ({ plan, period }: Plan) => prices.get(`examax_${plan}_${period}`)!;

let sweepId = "";
let api: APIRequestContext;
const customers: string[] = [];
const clocks: string[] = [];

async function resetSweep() {
  for (const table of ["subscriptions", "billing_customers"]) await db().from(table).delete().eq("user_id", sweepId);
  await db().from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
}
const planRow = async () => ((await db().from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle()).data as { plan: string } | null)?.plan;

/** Makes a test card the customer's default. */
async function setDefaultCard(customer: string, token: string) {
  const card = await stripe.paymentMethods.attach(token, { customer });
  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: card.id } });
}

/** A sandbox customer stored as the sweep student's, paying for `plan`; on a test clock when asked. */
async function subscribe(plan: Plan, { clock = false, from = Math.floor(Date.now() / 1000) } = {}) {
  let test_clock: string | undefined;
  if (clock) {
    test_clock = (await stripe.testHelpers.testClocks.create({ frozen_time: from, name: "pay6" })).id;
    clocks.push(test_clock);
  }
  const customer = (await stripe.customers.create({ test_clock, email: sweepStudentEnv()!.email, name: "Sweep Student", preferred_locales: ["pl"], metadata: { supabase_user_id: sweepId } })).id;
  customers.push(customer);
  await setDefaultCard(customer, "pm_card_visa");
  const subscription = await stripe.subscriptions.create({ customer, items: [{ price: priceOf(plan) }], metadata: { supabase_user_id: sweepId, ...plan } });
  await db().from("billing_customers").upsert({ user_id: sweepId, stripe_customer_id: customer }, { onConflict: "user_id" });
  return { customer, id: subscription.id, clock: test_clock!, end: subscription.items.data[0].current_period_end };
}

async function advanceTo(clock: string, to: number) {
  // Stripe moves a clock two of the shortest intervals at a time: two months, once a monthly price is scheduled.
  for (let at = (await stripe.testHelpers.testClocks.retrieve(clock)).frozen_time; at < to; ) {
    at = Math.min(to, at + 55 * DAY);
    await stripe.testHelpers.testClocks.advance(clock, { frozen_time: at });
    await expect.poll(async () => (await stripe.testHelpers.testClocks.retrieve(clock)).status, { timeout: 180_000, intervals: [2_000] }).toBe("ready");
  }
}

async function now(id: string) {
  const subscription = await stripe.subscriptions.retrieve(id, { expand: ["schedule"] });
  const item = subscription.items.data[0];
  return { price: item.price.id, start: item.current_period_start, end: item.current_period_end, status: subscription.status, cancels: subscription.cancel_at_period_end, cancelAt: subscription.cancel_at, schedule: subscription.schedule as Stripe.SubscriptionSchedule | null, pending: subscription.pending_update !== null, metadata: subscription.metadata };
}
const changesOf = async (id: string) => (await stripe.invoices.list({ subscription: id, limit: 20 })).data.filter((invoice) => invoice.billing_reason === "subscription_update");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Answer = any;
async function change(body: object): Promise<Answer> {
  const response = await api.post("/api/stripe/change-plan", { headers: { origin: BASE }, data: body });
  // One student makes more changes here than the route's limit allows in ten minutes: wait it out, as the answer says.
  if (response.status() === 429) {
    const wait = Number(response.headers()["retry-after"]) * 1000 + 500;
    test.setTimeout(test.info().timeout + wait);
    await new Promise((resolve) => setTimeout(resolve, wait));
    return change(body);
  }
  return { http: response.status(), ...(await response.json()) };
}
const confirmation = (preview: Answer, id = randomUUID()) => ({ id, amount: preview.amount ?? 0, prorationDate: preview.prorationDate ?? null });
async function previewAndConfirm(target: Plan | "free" | "keep") {
  const { status, preview } = await change({ target });
  expect(status).toBe("preview");
  return { preview, answer: await change({ target, confirm: confirmation(preview) }) };
}

test.beforeAll(async ({ playwright }) => {
  test.setTimeout(180_000);
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  for (const price of (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly", "examax_pro_yearly", "examax_max_monthly", "examax_max_yearly"], active: true })).data) prices.set(price.lookup_key!, price.id);
  const cookie = (name: string, value: string) => ({ name, value, domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const });
  api = await playwright.request.newContext({ baseURL: BASE, timeout: 120_000, storageState: { cookies: [cookie("examax-dev-student", "1"), cookie("examax-dev-as", "sweep")], origins: [] } });
  await resetSweep();
  await db().from("exam_profiles").delete().eq("user_id", sweepId);
  const profile = (await db().from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single()).data as { id: string };
  await db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId);
  await db().from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", appearance: "light" }).eq("user_id", sweepId);
});

async function removeCustomers() {
  for (const clock of clocks.splice(0)) await stripe.testHelpers.testClocks.del(clock).catch(() => {});
  for (const customer of customers.splice(0)) await stripe.customers.del(customer).catch(() => {});
}

test.afterAll(async () => {
  test.setTimeout(180_000);
  await api?.dispose();
  await removeCustomers();
  if (!sweepId) return;
  await resetSweep();
  await db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await db().from("exam_profiles").delete().eq("user_id", sweepId);
  await db().from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", appearance: "light" }).eq("user_id", sweepId);
});

test.beforeEach(async ({ browserName }) => {
  test.skip(test.info().title.startsWith("sheet:"), "the sheet is out of the interface (PAY8)");
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one browser pays");
  test.setTimeout(420_000);
  await removeCustomers();
  await resetSweep();
});

/* ── Money ───────────────────────────────────────────────────────────────── */

test("money: Pro → Max is prorated now, for exactly the previewed amount", async () => {
  const { id, end } = await subscribe(PRO);
  const opened = await change({});
  expect(opened.state).toMatchObject({ current: PRO, ending: false, pastDue: false, next: null, processing: false });
  const { preview, answer } = await previewAndConfirm(MAX);
  expect(answer.status).toBe("done");
  expect(preview).toMatchObject({ kind: "pay", newYear: false, nextPayment: new Date(end * 1000).toISOString() });
  expect((await changesOf(id)).map((invoice) => [invoice.status, invoice.amount_paid])).toEqual([["paid", preview.amount]]);
  expect(await now(id)).toMatchObject({ price: priceOf(MAX), end });
  expect(await planRow()).toBe("max");
});

for (const from of [PRO, MAX])
  test(`money: ${from.plan} monthly → Max yearly starts a new year today`, async () => {
    const { id } = await subscribe(from);
    const { preview, answer } = await previewAndConfirm(MAX_YEAR);
    expect(answer.status).toBe("done");
    const after = await now(id);
    expect(Math.abs(after.start - Date.now() / 1000)).toBeLessThan(300);
    expect((after.end - after.start) / DAY).toBeGreaterThanOrEqual(365);
    expect(preview.newYear).toBe(true);
    expect(preview.price - preview.credit).toBe(preview.amount);
    expect(preview.nextPayment.slice(0, 10)).toBe(new Date(after.end * 1000).toISOString().slice(0, 10));
    expect((await changesOf(id))[0].amount_paid).toBe(preview.amount);
  });

test("money: Max yearly → Pro monthly waits for the end, keeps metadata and discount, then charges 49 zł", async () => {
  const { id, clock, end } = await subscribe(MAX_YEAR, { clock: true });
  const coupon = await stripe.coupons.create({ percent_off: 10, duration: "forever", name: "pay6" });
  try {
    await stripe.subscriptions.update(id, { discounts: [{ coupon: coupon.id }] });
    const { preview, answer } = await previewAndConfirm(PRO);
    expect(preview).toEqual({ kind: "period-end", from: new Date(end * 1000).toISOString() });
    expect(answer.status).toBe("done");
    expect(await changesOf(id)).toHaveLength(0);
    expect((await change({})).state).toMatchObject({ current: MAX_YEAR, next: PRO, ending: false });
    expect(await planRow()).toBe("max");

    await advanceTo(clock, end + DAY);
    const after = await now(id);
    expect(after.price).toBe(priceOf(PRO));
    expect((after.end - after.start) / DAY).toBeLessThan(32);
    expect(after.metadata.supabase_user_id).toBe(sweepId);
    const renewal = (await stripe.invoices.list({ subscription: id, limit: 1 })).data[0];
    // The 10% discount survived the phase change: 49,00 zł less 4,90 zł, and no proration lines.
    expect([renewal.subtotal, renewal.total, renewal.lines.data.length]).toEqual([4900, 4410, 1]);

    // The last phase has no end date: the schedule lets go, and the subscription renews by itself, as it is.
    await advanceTo(clock, after.end + DAY);
    const later = await now(id);
    expect(later).toMatchObject({ price: priceOf(PRO), status: "active", schedule: null, cancels: false, cancelAt: null });
    expect(later.start).toBe(after.end);
    expect(later.metadata.supabase_user_id).toBe(sweepId);
    const next = (await stripe.invoices.list({ subscription: id, limit: 1 })).data[0];
    expect([next.billing_reason, next.status, next.total]).toEqual(["subscription_cycle", "paid", 4410]);
  } finally {
    await stripe.coupons.del(coupon.id);
  }
});

test("money: cancel, then resume; a portal cancellation (cancel_at) resumes too", async () => {
  const { id, end } = await subscribe(MAX);
  expect((await previewAndConfirm("free")).answer.status).toBe("done");
  expect((await now(id)).cancels).toBe(true);
  expect((await change({})).state.ending).toBe(true);
  expect((await previewAndConfirm("keep")).answer.status).toBe("done");
  expect(await now(id)).toMatchObject({ cancels: false, cancelAt: null });

  await stripe.subscriptions.update(id, { cancel_at: end });
  expect((await change({})).state.ending).toBe(true);
  expect((await previewAndConfirm("keep")).answer.status).toBe("done");
  expect(await now(id)).toMatchObject({ cancels: false, cancelAt: null });
  expect(await changesOf(id)).toHaveLength(0);
});

test("money: a scheduled downgrade is replaced, cancelled over, and undone", async () => {
  const { id } = await subscribe(MAX_YEAR);
  await previewAndConfirm(PRO);
  await previewAndConfirm(PRO_YEAR);
  expect((await change({})).state.next).toEqual(PRO_YEAR);
  await previewAndConfirm("free");
  expect((await change({})).state).toMatchObject({ ending: true, next: null });
  await previewAndConfirm(PRO);
  expect((await change({})).state).toMatchObject({ ending: false, next: PRO });
  await previewAndConfirm("keep");
  expect((await change({})).state).toMatchObject({ ending: false, next: null, current: MAX_YEAR });
  expect(await changesOf(id)).toHaveLength(0);
});

test("money: a declined upgrade changes nothing, with a downgrade or a cancellation still in place", async () => {
  const { id, customer, end } = await subscribe(MAX);
  await setDefaultCard(customer, "pm_card_chargeCustomerFail");
  const declined = async () => {
    const { answer } = await previewAndConfirm(MAX_YEAR);
    expect(answer.status).toBe("declined");
    expect(await now(id)).toMatchObject({ price: priceOf(MAX), status: "active", pending: false });
    expect((await changesOf(id)).every((invoice) => invoice.status === "void")).toBe(true);
  };
  await declined();

  await previewAndConfirm(PRO);
  const schedule = (await now(id)).schedule!.id;
  await declined();
  expect((await now(id)).schedule).toMatchObject({ id: schedule, status: "active" });
  expect((await change({})).state.next).toEqual(PRO);

  await previewAndConfirm("keep");
  await stripe.subscriptions.update(id, { cancel_at: end });
  // Looking at the price rewrites nothing.
  await change({ target: MAX_YEAR });
  expect(await now(id)).toMatchObject({ cancels: false, cancelAt: end });
  await declined();
  expect((await change({})).state.ending).toBe(true);
  expect(await now(id)).toMatchObject({ cancels: true, cancelAt: end });
});

test("money: a paid upgrade drops the scheduled downgrade for good, and clears a cancellation", async () => {
  const { id, clock, end } = await subscribe(MAX, { clock: true });
  await previewAndConfirm(PRO);
  const { preview, answer } = await previewAndConfirm(MAX_YEAR);
  expect(answer.status).toBe("done");
  expect((await changesOf(id))[0].amount_paid).toBe(preview.amount);
  const after = await now(id);
  expect(after.schedule).toBeNull();
  expect(after.metadata.examax_release_schedule).toBeUndefined();
  await advanceTo(clock, end + 2 * DAY);
  expect(await now(id)).toMatchObject({ price: priceOf(MAX_YEAR), status: "active", schedule: null });

  const second = await subscribe(PRO);
  await stripe.subscriptions.update(second.id, { cancel_at: second.end });
  expect((await previewAndConfirm(MAX_YEAR)).answer.status).toBe("done");
  expect(await now(second.id)).toMatchObject({ price: priceOf(MAX_YEAR), cancels: false, cancelAt: null });
});

test("money: an old marker never removes a later downgrade", async () => {
  const { id } = await subscribe(MAX);
  await previewAndConfirm(PRO);
  const { schedule } = await now(id);
  await stripe.subscriptions.update(id, { metadata: { examax_release_schedule: "sub_sched_someOlderOne" } });
  expect((await change({})).state.next).toEqual(PRO);
  const after = await now(id);
  expect(after.schedule).toMatchObject({ id: schedule!.id, status: "active" });
  expect(after.metadata.examax_release_schedule).toBeUndefined();
});

test("money: another amount than the one shown charges nothing", async () => {
  const { id } = await subscribe(PRO);
  const { preview } = await change({ target: MAX });
  const answer = await change({ target: MAX, confirm: { ...confirmation(preview), amount: preview.amount - 100 } });
  expect(answer).toMatchObject({ status: "changed", preview: { kind: "pay", amount: preview.amount } });
  expect(await changesOf(id)).toHaveLength(0);
  expect((await now(id)).price).toBe(priceOf(PRO));
});

test("money: under Stripe's smallest charge nothing is taken today, and the preview says so", async () => {
  // A month that ends tomorrow: the rest of it costs about 1 zł more on Max.
  // Paid for on a clock set a month back: Stripe credits nothing for a month nobody paid.
  const today = Math.floor(Date.now() / 1000);
  const from = new Date((today + DAY) * 1000);
  from.setUTCMonth(from.getUTCMonth() - 1);
  const { customer, id, clock } = await subscribe(PRO, { clock: true, from: Math.floor(from.getTime() / 1000) });
  await advanceTo(clock, today);
  const { preview, answer } = await previewAndConfirm(MAX);
  expect(preview).toMatchObject({ kind: "pay", carried: true });
  expect(preview.amount).toBeGreaterThan(0);
  expect(preview.amount).toBeLessThan(200);
  expect(answer.status).toBe("done");
  const [invoice] = await changesOf(id);
  expect([invoice.status, invoice.amount_due, invoice.amount_paid]).toEqual(["paid", 0, 0]);
  expect(((await stripe.customers.retrieve(customer)) as Stripe.Customer).balance).toBe(preview.amount);
});

test("money: a double click makes one invoice, and a repeat says done", async () => {
  const { id } = await subscribe(PRO);
  const { preview } = await change({ target: MAX });
  const body = { target: MAX, confirm: confirmation(preview) };
  const answers = await Promise.all([change(body), change(body)]);
  expect(answers.map((answer) => answer.status)).toContain("done");
  for (const answer of answers) expect(["done", "busy"]).toContain(answer.status);
  expect((await change(body)).status).toBe("done");
  expect((await changesOf(id)).map((invoice) => invoice.status)).toEqual(["paid"]);
});

test("money: the same change confirmed in two tabs is paid once", async () => {
  const { id } = await subscribe(PRO);
  // Each tab has its own price and its own confirmation.
  const [one, two] = [await change({ target: MAX }), await change({ target: MAX })];
  const answers = await Promise.all([one, two].map(({ preview }) => change({ target: MAX, confirm: confirmation(preview) })));
  expect(answers.map((answer) => answer.status)).toContain("done");
  expect((await changesOf(id)).filter((invoice) => invoice.status !== "void").map((invoice) => invoice.status)).toEqual(["paid"]);
  expect((await now(id)).price).toBe(priceOf(MAX));
  expect(await planRow()).toBe("max");
});

test("money: an invoice's PDF is its owner's only", async ({ playwright }) => {
  const { id } = await subscribe(PRO);
  const invoice = (await stripe.invoices.list({ subscription: id, limit: 1 })).data[0].id!;
  const mine = await api.get(`/api/stripe/invoices/${invoice}/pdf`);
  expect([mine.status(), mine.headers()["content-type"]]).toEqual([200, "application/pdf"]);
  // The dev student, then nobody.
  const asked = async (cookie: string, of: string) => {
    const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: { cookie } });
    const answer = await request.get(`/api/stripe/invoices/${of}/pdf`);
    const got = { status: answer.status(), text: await answer.text() };
    await request.dispose();
    return got;
  };
  const other = await asked("examax-dev-student=1", invoice);
  expect(other.status).toBe(404);
  expect(other).toEqual(await asked("examax-dev-student=1", "in_0000000000000000"));
  expect((await asked("x=1", invoice)).status).toBe(401);
});

test("money: Pro yearly → Max monthly is refused; past_due allows only a cancellation", async () => {
  await subscribe(PRO_YEAR);
  expect((await change({ target: MAX })).http).toBe(400);
  expect((await change({ target: MAX, confirm: { id: randomUUID(), amount: 0, prorationDate: null } })).http).toBe(400);

  const { id, customer, clock, end } = await subscribe(PRO, { clock: true });
  await setDefaultCard(customer, "pm_card_chargeCustomerFail");
  await advanceTo(clock, end + 2 * 3_600);
  expect((await now(id)).status).toBe("past_due");
  expect((await change({})).state.pastDue).toBe(true);
  expect((await change({ target: MAX })).status).toBe("past-due");
  expect((await previewAndConfirm("free")).answer.status).toBe("done");
  // A failed renewal's invoice still shows as owed.
  await expect
    .poll(async () => ((await (await api.post("/api/stripe/invoices", { headers: { origin: BASE } })).json()) as { invoices: Array<{ status: string }> }).invoices.some((invoice) => invoice.status === "open"), { timeout: 90_000, intervals: [5_000] })
    .toBe(true);
});

test("money: BLIK settles later: processing, the old plan meanwhile, then the new one through the sync", async () => {
  const { id, customer } = await subscribe(PRO);
  const setup = await stripe.setupIntents.create({
    customer,
    allowed_payment_method_types: ["blik"],
    payment_method_data: { type: "blik", billing_details: { email: "sweep@example.com", name: "Sweep Student" } },
    payment_method_options: { blik: { code: "777123" } },
    confirm: true,
    usage: "off_session",
    return_url: BASE,
    mandate_data: { customer_acceptance: { type: "online", online: { ip_address: "127.0.0.1", user_agent: "pay6" } } },
  });
  await expect.poll(async () => (await stripe.setupIntents.retrieve(setup.id)).status, { timeout: 60_000 }).toBe("succeeded");
  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: setup.payment_method as string } });

  const { preview, answer } = await previewAndConfirm(MAX);
  expect(answer.status).toBe("processing");
  const sync = async () => (await (await api.post("/api/stripe/sync", { headers: { origin: BASE }, data: { reason: "return" } })).json()) as { change: string | null };
  await expect.poll(async () => (await sync()).change, { timeout: 90_000, intervals: [3_000] }).toBeNull();
  expect((await changesOf(id)).map((invoice) => [invoice.status, invoice.amount_paid])).toEqual([["paid", preview.amount]]);
  expect((await now(id)).price).toBe(priceOf(MAX));
  expect(await planRow()).toBe("max");
});

test("money: the route refuses another site, a bad body, and a student with no subscription", async () => {
  expect((await api.post("/api/stripe/change-plan", { headers: { origin: "https://example.com" }, data: {} })).status()).toBe(403);
  for (const data of [{ target: "gold" }, { target: { plan: "max", period: "weekly" } }, { confirm: { id: randomUUID(), amount: 1, prorationDate: null } }, { target: MAX, confirm: { id: "x", amount: 1, prorationDate: null } }, { target: MAX, confirm: { id: randomUUID(), amount: 1.5, prorationDate: null } }])
    expect((await change(data)).http).toBe(400);
  expect((await change({})).http).toBe(404);
});

/* ── The sheet ───────────────────────────────────────────────────────────── */

async function openBilling(page: Page, query = "") {
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
  await page.goto(`/dashboard/settings/billing${query}`);
  await expect(page.getByRole("heading", { name: /^Plan / })).toBeVisible({ timeout: 60_000 });
}
const sheet = (page: Page) => page.getByRole("dialog", { name: "Zmień plan" });
const option = (page: Page, name: RegExp) => sheet(page).getByRole("radio", { name });
async function openSheet(page: Page) {
  await page.getByRole("button", { name: "Zmień plan" }).click();
  await expect(option(page, /^Free/)).toBeVisible({ timeout: 30_000 });
}

/** The open sheet with `pick` chosen, in both themes and sizes (PAY_SHOTS=<dir>). */
async function shots(page: Page, name: string, pick: RegExp | null) {
  const dir = process.env.PAY_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await db().from("user_settings").update({ appearance: theme }).eq("user_id", sweepId);
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await openBilling(page);
      await openSheet(page);
      if (pick) {
        await option(page, pick).click();
        await expect(sheet(page).getByRole("button", { name: /^(Zapłać|Potwierdź)/ })).toBeEnabled({ timeout: 30_000 });
      }
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${dir}/pay6-${name}-${width}-${theme}.png` });
    }
  }
  await db().from("user_settings").update({ appearance: "light" }).eq("user_id", sweepId);
  await page.setViewportSize({ width: 1440, height: 900 });
}

test("sheet: Pro → Max, then a downgrade, its undo, a cancellation and Wznów, all in place", async ({ page }) => {
  const { id, end } = await subscribe(PRO);
  await shots(page, "upgrade", /^Max.*miesięcznie/);
  await shots(page, "new-year", /^Max.*rocznie/);
  await openBilling(page);
  await openSheet(page);
  await option(page, /^Max.*miesięcznie/).click();
  const pay = sheet(page).getByRole("button", { name: /^Zapłać/ });
  await expect(pay).toBeEnabled({ timeout: 30_000 });
  const label = (await pay.textContent())!;
  await expect(sheet(page).getByText(new RegExp(`Potem 79 zł miesięcznie, od ${day(end)}\\.`))).toBeVisible();
  await pay.dblclick();
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  const invoices = await changesOf(id);
  expect(invoices).toHaveLength(1);
  expect(label.replace(/\s/g, " ")).toBe(`Zapłać ${(invoices[0].amount_paid / 100).toFixed(2).replace(".", ",")} zł`);

  await shots(page, "downgrade", /^Pro.*miesięcznie/);
  await openBilling(page);
  await openSheet(page);
  await option(page, /^Pro.*miesięcznie/).click();
  await expect(sheet(page).getByText(`Plan Max działa do ${day(end)}. Potem Pro, 49 zł miesięcznie.`)).toBeVisible({ timeout: 30_000 });
  await sheet(page).getByRole("button", { name: "Potwierdź zmianę" }).click();
  await expect(page.getByText(`Od ${day(end)} plan Pro, 49 zł miesięcznie.`)).toBeVisible({ timeout: 60_000 });

  await shots(page, "undo", /^Zostań przy Max/);
  await openSheet(page);
  await option(page, /^Zostań przy Max/).click();
  await sheet(page).getByRole("button", { name: "Potwierdź zmianę" }).click();
  await expect(page.getByText(`Następna płatność: ${day(end)}.`)).toBeVisible({ timeout: 60_000 });

  await shots(page, "free", /^Free/);
  await openSheet(page);
  await option(page, /^Free/).click();
  await expect(sheet(page).getByText(`Plan Max działa do ${day(end)}, bez kolejnych opłat.`)).toBeVisible({ timeout: 30_000 });
  await sheet(page).getByRole("button", { name: "Potwierdź zmianę" }).click();
  await expect(page.locator("main").getByText(/^Subskrypcja anulowana/)).toBeVisible({ timeout: 60_000 });
  await page.locator("main").getByRole("button", { name: "Wznów" }).click();
  await expect(page.getByText(`Następna płatność: ${day(end)}.`)).toBeVisible({ timeout: 60_000 });
  expect(new URL(page.url()).host).toBe("localhost:3000");
});

test("sheet: 3-D Secure on Stripe's own page: refused keeps the plan, completed changes it", async ({ page }) => {
  const { id, customer } = await subscribe(PRO);
  await setDefaultCard(customer, "pm_card_authenticationRequired");
  const bank = async (button: RegExp) => {
    await openBilling(page);
    await openSheet(page);
    await option(page, /^Max.*miesięcznie/).click();
    await sheet(page).getByRole("button", { name: /^Zapłać/ }).click();
    await page.waitForURL(/stripe\.com/, { timeout: 60_000 });
    // The test bank's page nests its buttons in frames.
    await expect
      .poll(async () => {
        for (const frame of page.frames()) {
          const target = frame.getByRole("button", { name: button }).or(frame.locator(button.source.includes("fail") ? "#test-source-fail-3ds" : "#test-source-authorize-3ds")).first();
          if (await target.isVisible().catch(() => false)) return target.click().then(() => true, () => false);
        }
        return false;
      }, { timeout: 60_000, intervals: [1_000] })
      .toBe(true);
    await page.waitForURL("http://localhost:3000/dashboard/settings/billing**", { timeout: 90_000 });
  };
  await bank(/^fail/i);
  await expect(page.getByText("Płatność nie powiodła się. Twój plan się nie zmienił.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible();
  expect(await now(id)).toMatchObject({ price: priceOf(PRO), pending: false });
  expect((await changesOf(id)).map((invoice) => invoice.status)).toEqual(["void"]);

  await bank(/^complete/i);
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  expect((await now(id)).price).toBe(priceOf(MAX));
});

test("sheet: abandoned 3-D Secure isn't owed, and a new change voids it", async ({ page }) => {
  const { id, customer } = await subscribe(PRO);
  await setDefaultCard(customer, "pm_card_authenticationRequired");
  expect((await previewAndConfirm(MAX)).answer.status).toBe("redirect");
  await openBilling(page);
  await expect(page.getByText("Do zapłaty")).toHaveCount(0);
  await setDefaultCard(customer, "pm_card_visa");
  expect((await previewAndConfirm(MAX)).answer.status).toBe("done");
  expect((await changesOf(id)).map((invoice) => invoice.status).sort()).toEqual(["paid", "void"]);
});

test("sheet: a declined card is one calm line, with the card a click away; a scheduled plan is marked", async ({ page }) => {
  const { id, customer } = await subscribe(MAX);
  await previewAndConfirm(PRO);
  await setDefaultCard(customer, "pm_card_chargeCustomerFail");
  await openBilling(page);
  await openSheet(page);
  await expect(option(page, /^Pro.*miesięcznie · Od /)).toBeDisabled();
  await option(page, /^Max.*rocznie/).click();
  await sheet(page).getByRole("button", { name: /^Zapłać/ }).click();
  await expect(sheet(page).getByText("Płatność nie powiodła się. Twój plan się nie zmienił.")).toBeVisible({ timeout: 60_000 });
  await expect(sheet(page).getByRole("button", { name: "Zmień kartę" })).toBeVisible();
  if (process.env.PAY_SHOTS) await page.screenshot({ path: `${process.env.PAY_SHOTS}/pay6-declined-1440-light.png` });
  expect((await now(id)).schedule?.status).toBe("active");
});

test("sheet: an answer lost on the way back is looked up, never called a failure", async ({ page }) => {
  const { id } = await subscribe(PRO);
  const confirms: string[] = [];
  let cut = true;
  await page.route("**/api/stripe/change-plan", async (route) => {
    const body = route.request().postDataJSON() as { confirm?: { id: string } };
    if (body.confirm) confirms.push(body.confirm.id);
    // The server makes the change; its answer never arrives.
    if (body.confirm && cut) {
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.fallback();
  });
  await openBilling(page);
  await openSheet(page);
  await option(page, /^Max.*miesięcznie/).click();
  await sheet(page).getByRole("button", { name: /^Zapłać/ }).click();
  await expect(page.getByRole("heading", { name: "Plan Max" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Nie udało się/)).toHaveCount(0);
  expect((await changesOf(id)).map((invoice) => invoice.status)).toEqual(["paid"]);

  // Nothing answers at all: it says so, and a second try is the same confirmation.
  confirms.length = 0;
  await openSheet(page);
  await option(page, /^Max.*rocznie/).click();
  const pay = sheet(page).getByRole("button", { name: /^Zapłać/ });
  await expect(pay).toBeEnabled({ timeout: 30_000 });
  await page.route("**/api/stripe/change-plan", (route) => {
    const body = route.request().postDataJSON() as { confirm?: { id: string } };
    if (body.confirm) confirms.push(body.confirm.id);
    return route.abort("connectionreset");
  });
  await pay.click();
  await expect(sheet(page).getByText("Nie wiemy jeszcze, czy zmiana się udała. Odśwież stronę za chwilę.")).toBeVisible({ timeout: 30_000 });
  await pay.click();
  await expect.poll(() => confirms.length).toBe(2);
  expect(confirms[0]).toBe(confirms[1]);
  cut = false;
});

test("sheet: Pro yearly sees Max yearly only; Ulepsz plan opens the sheet on it", async ({ page }) => {
  await subscribe(PRO_YEAR);
  await openBilling(page);
  await openSheet(page);
  await expect(option(page, /^Max.*rocznie/)).toBeVisible();
  await expect(option(page, /^Max.*miesięcznie/)).toHaveCount(0);
  await page.goto("/dashboard/settings/upgrade");
  await page.getByRole("button", { name: "Przejdź na Max" }).click();
  await expect(option(page, /^Max.*rocznie/)).toBeChecked({ timeout: 30_000 });
  await expect(sheet(page).getByRole("button", { name: /^Zapłać/ })).toBeEnabled({ timeout: 30_000 });
});
