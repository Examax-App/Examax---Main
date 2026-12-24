import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import Stripe from "stripe";

/*
 * PAY10 (22 Dec 2026): plan changes clicked on Stripe's own portal page, ten days into a period on test clocks. An
 * upgrade starts a new full period that day, for its price minus the unused part of the old plan; a downgrade waits.
 * Only Stripe's sandbox: no page of ours is opened and no student is used.
 *
 * Opt-in: PAY=1. PAY_PORTAL=<bpc_…> tests that portal configuration instead of the account's default one.
 */

const key = existsSync(".env.development.local") ? (readFileSync(".env.development.local", "utf8").split("\n").find((line) => line.startsWith("STRIPE_SECRET_KEY="))?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "") : "";
test.skip(!process.env.PAY || !key.startsWith("sk_test_"), "opt-in (PAY=1): the Stripe sandbox");
test.describe.configure({ mode: "default", timeout: 150_000 });
test.use({ viewport: { width: 1440, height: 1000 }, actionTimeout: 25_000 });

const stripe = key.startsWith("sk_test_") ? new Stripe(key) : (null as unknown as Stripe);
const DAY = 86_400;
const PLANS = ["pro_monthly", "pro_yearly", "max_monthly", "max_yearly"] as const;
type Plan = (typeof PLANS)[number];
const prices = {} as Record<Plan, { id: string; amount: number }>;
const zl = (amount: number) => `${(amount / 100).toFixed(2).replace(".", ",")} zł`;
const plain = (text: string) => text.replace(/[\u00a0\u202f]/g, " ");

type Student = { clock: string; customer: string; subscription: string };
const students = {} as Record<string, Student>;
const START: Record<string, Plan> = { proMax: "pro_monthly", proYear: "pro_monthly", maxProYear: "max_monthly", yearYear: "pro_yearly", down: "max_monthly", shorter: "pro_yearly", cancelled: "pro_monthly", refused: "pro_monthly", secure: "pro_monthly" };

const frozen = async (clock: string) => (await stripe.testHelpers.testClocks.retrieve(clock)).frozen_time;
async function advance(clock: string, to: number) {
  await stripe.testHelpers.testClocks.advance(clock, { frozen_time: to });
  await expect.poll(async () => (await stripe.testHelpers.testClocks.retrieve(clock)).status, { timeout: 100_000, intervals: [1_000] }).toBe("ready");
}
async function card(customer: string, token: string) {
  const { id } = await stripe.paymentMethods.attach(token, { customer });
  await stripe.customers.update(customer, { invoice_settings: { default_payment_method: id } });
}
async function now({ subscription }: Student) {
  const current = await stripe.subscriptions.retrieve(subscription, { expand: ["schedule"] });
  const item = current.items.data[0];
  return { plan: PLANS.find((plan) => prices[plan].id === item.price.id), start: item.current_period_start, end: item.current_period_end, status: current.status, ends: current.cancel_at_period_end || current.cancel_at !== null, schedule: current.schedule as Stripe.SubscriptionSchedule | null };
}
const invoices = async ({ subscription }: Student) => (await stripe.invoices.list({ subscription, limit: 20 })).data;

test.beforeAll(async ({ browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one browser pays");
  test.setTimeout(180_000);
  for (const price of (await stripe.prices.list({ lookup_keys: PLANS.map((plan) => `examax_${plan}`), active: true })).data) prices[price.lookup_key!.slice("examax_".length) as Plan] = { id: price.id, amount: price.unit_amount! };
  await Promise.all(
    Object.entries(START).map(async ([name, plan]) => {
      const start = Math.floor(Date.now() / 1000);
      const clock = (await stripe.testHelpers.testClocks.create({ frozen_time: start, name: `pay10 portal ${name}` })).id;
      const customer = (await stripe.customers.create({ test_clock: clock, name: "PAY10 test", preferred_locales: ["pl"] })).id;
      students[name] = { clock, customer, subscription: "" };
      await card(customer, "pm_card_visa");
      students[name].subscription = (await stripe.subscriptions.create({ customer, items: [{ price: prices[plan].id }] })).id;
      await advance(clock, start + 10 * DAY);
    }),
  );
});
test.afterAll(async () => {
  for (const { clock } of Object.values(students)) await stripe.testHelpers.testClocks.del(clock).catch(() => {});
});

/** Stripe's page for a change to `to`, up to its confirmation. Answers what it says. */
async function choose(page: Page, student: Student, to: Plan) {
  const session = await stripe.billingPortal.sessions.create({ customer: student.customer, configuration: process.env.PAY_PORTAL || undefined, locale: "pl", return_url: "https://example.com/", flow_data: { type: "subscription_update", subscription_update: { subscription: student.subscription } } });
  await page.goto(session.url);
  await expect(page.getByRole("heading", { name: "Zmień plan" })).toBeVisible({ timeout: 40_000 });
  const [plan, period] = to.split("_");
  await page.locator(`input[type=radio][value="${period === "yearly" ? "year" : "month"}:1"]`).nth(plan === "pro" ? 0 : 1).check();
  // The other card's button reads the same, so the one under this plan is taken by its place.
  const buttons = page.getByRole("button", { name: "Wybierz plan" });
  await expect(buttons.first()).toBeVisible();
  await (plan === "pro" ? buttons.first() : buttons.last()).click();
  await expect(page.getByRole("heading", { name: "Potwierdź aktualizacje" })).toBeVisible({ timeout: 40_000 });
  await page.waitForTimeout(1_500);
  return plain(await page.locator("body").innerText());
}
const dueToday = (text: string) => {
  const found = text.match(/Należna kwota\s+([\d ]+,\d\d) zł/);
  return found ? Number(found[1].replace(/ /g, "").replace(",", ".")) * 100 : null;
};
const pay = (page: Page) => page.getByRole("button", { name: /Subskrybuj i zapłać|Potwierdź/ }).click();
const by = (at: number) => plain(new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Warsaw" }).format(new Date(at * 1000)));

/** An upgrade, clicked and paid: shown = charged = invoiced = worked out by hand, and a new full period from today. */
async function upgrade(page: Page, name: string, from: Plan, to: Plan) {
  const student = students[name];
  const before = await now(student);
  expect(before.plan).toBe(from);
  const known = new Set((await invoices(student)).map((invoice) => invoice.id));
  const at = await frozen(student.clock);
  const byHand = prices[to].amount - Math.round((prices[from].amount * (before.end - at)) / (before.end - before.start));
  const text = await choose(page, student, to);
  const shown = dueToday(text);
  await pay(page);
  await expect.poll(async () => (await now(student)).plan, { timeout: 60_000 }).toBe(to);
  const after = await now(student);
  const fresh = (await invoices(student)).filter((invoice) => !known.has(invoice.id));
  console.log(`      ${from} → ${to}: by hand ${zl(byHand)}, shown ${shown === null ? "nothing" : zl(shown)}, charged ${fresh.map((invoice) => zl(invoice.amount_paid)).join(" + ")}; next payment ${by(after.end)}`);
  expect(fresh.map((invoice) => [invoice.status, invoice.total, invoice.amount_paid])).toEqual([["paid", byHand, byHand]]);
  expect(Math.round(shown!)).toBe(byHand);
  expect(text).toContain(`Od ${by(after.end)}`);
  expect(after).toMatchObject({ start: at, status: "active", ends: false });
  expect(after.end - after.start).toBeGreaterThan((to.endsWith("yearly") ? 364 : 27) * DAY);
  expect(((await stripe.customers.retrieve(student.customer)) as Stripe.Customer).balance).toBe(0);
  return after;
}

/** A downgrade, clicked: nothing is charged, and the plan paid for stays to its date. */
async function downgrade(page: Page, name: string, to: Plan) {
  const student = students[name];
  const before = await now(student);
  const count = (await invoices(student)).length;
  const text = await choose(page, student, to);
  console.log(`      ${before.plan} → ${to}: due today ${dueToday(text) ?? "not shown"}; date in the text ${text.includes(by(before.end))}`);
  await pay(page);
  await expect.poll(async () => (await now(student)).schedule?.phases.length ?? 0, { timeout: 60_000 }).toBeGreaterThan(1);
  const after = await now(student);
  expect(after).toMatchObject({ plan: before.plan, start: before.start, end: before.end, status: "active" });
  expect(after.schedule!.phases.at(-1)!.items[0].price).toBe(prices[to].id);
  expect(await invoices(student)).toHaveLength(count);
  return after;
}

test("Pro → Max, monthly, then the renewal at full price on the date shown", async ({ page }) => {
  const { end } = await upgrade(page, "proMax", "pro_monthly", "max_monthly");
  await advance(students.proMax.clock, end + 2 * 3_600);
  const [renewal] = await invoices(students.proMax);
  expect([renewal.billing_reason, renewal.status, renewal.amount_paid]).toEqual(["subscription_cycle", "paid", prices.max_monthly.amount]);
});

test("Pro monthly → yearly", async ({ page }) => void (await upgrade(page, "proYear", "pro_monthly", "pro_yearly")));
// A lower plan always waits, also when the year costs more than the month (decided 16 Dec 2026).
test("Max monthly → Pro yearly waits for the paid date", async ({ page }) => void (await downgrade(page, "maxProYear", "pro_yearly")));
test("Pro → Max, yearly", async ({ page }) => void (await upgrade(page, "yearYear", "pro_yearly", "max_yearly")));

test("Max → Pro waits for the paid date; an upgrade in between wins and drops it", async ({ page }) => {
  await downgrade(page, "down", "pro_monthly");
  const after = await upgrade(page, "down", "max_monthly", "max_yearly");
  await advance(students.down.clock, (await frozen(students.down.clock)) + 40 * DAY);
  expect(await now(students.down)).toMatchObject({ plan: "max_yearly", end: after.end });
});

test("yearly → monthly waits for the paid date", async ({ page }) => void (await downgrade(page, "shorter", "pro_monthly")));

test("an upgrade after a cancel: charged once, and it renews again", async ({ page }) => {
  await stripe.subscriptions.update(students.cancelled.subscription, { cancel_at: (await now(students.cancelled)).end });
  await upgrade(page, "cancelled", "pro_monthly", "max_monthly");
});

for (const [name, token, what] of [["refused", "pm_card_chargeCustomerFail", "a refused card"], ["secure", "pm_card_authenticationRequired", "3-D Secure left unfinished"]] as const)
  test(`${what} changes neither the plan nor the date`, async ({ page }) => {
    const student = students[name];
    await card(student.customer, token);
    const before = await now(student);
    await choose(page, student, "max_monthly");
    await pay(page);
    await page.waitForTimeout(12_000);
    if (process.env.PAY_SHOTS) await page.screenshot({ path: `${process.env.PAY_SHOTS}/portal-${name}.png` });
    expect(await now(student)).toMatchObject({ plan: before.plan, start: before.start, end: before.end, status: "active" });
    console.log(`      ${what}: invoices ${(await invoices(student)).map((invoice) => `${invoice.status} ${zl(invoice.amount_due)}`).join(", ")}`);
    expect((await invoices(student)).filter((invoice) => invoice.amount_paid > 0)).toHaveLength(1);
    // Nothing is charged later either.
    await advance(student.clock, (await frozen(student.clock)) + 3 * DAY);
    expect(await now(student)).toMatchObject({ plan: before.plan, end: before.end });
    expect((await invoices(student)).filter((invoice) => invoice.amount_paid > 0)).toHaveLength(1);
  });
