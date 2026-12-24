/*
 * Payments switched off never keep a student from cancelling (24 Dec 2026). Against a production build with a sandbox key
 * and WITHOUT STRIPE_CHECKOUT_ENABLED: buying and changing the plan refuse, Subskrypcja opens Stripe's cancel page and
 * nothing else, and the plan's end shows after it. An active plan, one with a downgrade scheduled, one past due.
 *   REHEARSAL_URL=http://localhost:3200 node --no-warnings --experimental-transform-types --import ./scripts/billing/alias-register.mjs scripts/build/cancel.mts [pictures' folder]
 */
import { readFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import Stripe from "stripe";
import { BASE, db, removeStudents, student } from "@/scripts/build/student";

const pictures = process.argv[2];
const key = /^STRIPE_SECRET_KEY="?([^"\n]+)/m.exec(readFileSync(".env.development.local", "utf8"))?.[1] ?? "";
if (!key.startsWith("sk_test_")) throw new Error("no sandbox key");
const stripe = new Stripe(key);
let failed = 0;
const check = (what: string, ok: boolean, seen?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || seen === undefined ? "" : ` ${JSON.stringify(seen).slice(0, 400)}`}`);
};
const price = async (plan: "pro" | "max") => (await stripe.prices.list({ lookup_keys: [`examax_${plan}_monthly`], active: true })).data[0].id;
const customers: string[] = [];
const clocks: string[] = [];
const browser = await chromium.launch();
const picture = (page: Page, name: string) => (pictures ? page.screenshot({ path: `${pictures}/cancel-${name}.png` }) : null);
const text = async (page: Page) => (await page.locator("body").innerText()).replace(/\s+/g, " ");

/** A student paying for a plan, their Stripe customer linked as the app links it. */
async function paying(plan: "pro" | "max", clock?: string) {
  const me = await student();
  const { data } = await db.from("exam_profiles").insert({ user_id: me.id, exam_kind: "e8", level: "basic", subjects: ["math"], exam_date: "2027-05-11", pace: 5, confidence: 3 }).select("id").single();
  await db.from("profiles").update({ onboarding_state: "done", first_name: "Próba", active_exam_profile_id: data!.id }).eq("id", me.id);
  await db.from("user_settings").upsert({ user_id: me.id, tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }, { onConflict: "user_id" });
  const customer = await stripe.customers.create({ email: me.email, metadata: { supabase_user_id: me.id }, ...(clock ? { test_clock: clock } : {}) });
  if (!clock) customers.push(customer.id);
  const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  const subscription = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: await price(plan) }], metadata: { supabase_user_id: me.id, plan, period: "monthly" } });
  const { error } = await db.from("billing_customers").insert({ user_id: me.id, stripe_customer_id: customer.id });
  if (error) throw new Error(error.message);
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, locale: "pl-PL" });
  context.setDefaultTimeout(30_000);
  await context.addCookies([...me.jar].map(([name, value]) => ({ name, value, url: BASE })));
  const page = await context.newPage();
  const post = async (path: string, body: object = {}) => {
    const answer = await page.request.post(`/api/stripe/${path}`, { headers: { origin: BASE }, data: body });
    return { status: answer.status(), body: (await answer.json().catch(() => null)) as Record<string, unknown> | null };
  };
  return { me, customer: customer.id, subscription: subscription.id, page, post };
}
const manage = (page: Page) => page.getByRole("button", { name: "Zarządzaj subskrypcją" });
async function toStripe(page: Page) {
  await page.goto("/dashboard/settings/billing");
  await manage(page).click();
  await page.waitForURL(/billing\.stripe\.com/);
  await page.getByRole("button", { name: /anuluj/i }).first().waitFor();
}
/** Stripe's page offers no other plan, nor does the portal's home behind the same link. */
async function noWayOut(what: string, page: Page) {
  const here = await text(page);
  check(`${what}: Stripe's page only cancels`, !/zaktualizuj subskrypcj|zmień plan|update subscription/i.test(here), here);
  const flow = page.url();
  const home = flow.replace(/\/(flow|subscriptions)\b.*$/, "");
  const other = await page.context().newPage();
  await other.goto(home);
  await other.waitForTimeout(4_000);
  const seen = await text(other);
  check(`${what}: the address without the flow shows no plan switch either`, !/zaktualizuj subskrypcj|zmień plan|update subscription|update plan/i.test(seen), { home: home.replace(/session\/.*/, "session/…"), seen });
  await other.close();
}
async function cancels(page: Page) {
  await page.getByRole("button", { name: /anuluj/i }).last().click();
  await page.waitForURL(`${BASE}/dashboard/settings/billing**`);
  await page.getByText(/Subskrypcja anulowana\. Plan (Pro|Max) działa do/).first().waitFor();
}

try {
  const active = await paying("pro");
  for (const [path, body] of [["create-checkout-session", { plan: "max", period: "monthly" }], ["change-plan", {}]] as const) check(`payments off: ${path} is a 404`, (await active.post(path, body)).status === 404);
  const update = await active.post("create-portal-session", { flow: "update" });
  check("and the portal's plan switch is refused", update.status === 403 && !update.body?.url, update);
  await toStripe(active.page);
  await picture(active.page, "active-stripe");
  await noWayOut("an active plan", active.page);
  await cancels(active.page);
  const ended = await stripe.subscriptions.retrieve(active.subscription);
  check("an active plan: cancelled at the period's end", ended.status === "active" && (ended.cancel_at_period_end || !!ended.cancel_at), [ended.status, ended.cancel_at_period_end]);
  await active.page.waitForTimeout(1_500);
  check("the page says until when, and has no button left that does nothing", (await manage(active.page).count()) === 0 && (await active.page.getByRole("button", { name: "Wznów" }).count()) === 0);
  check("and the server has nothing to open", (await active.post("create-portal-session", { flow: "home" })).status === 404);
  const card = await active.post("create-portal-session", { flow: "payment" });
  check("the card can still be changed", card.status === 200 && String(card.body?.url).startsWith("https://billing.stripe.com/"), card.status);
  check("the invoices still show", ((await active.post("invoices")).body?.invoices as unknown[])?.length === 1);
  check("another's session can't be confirmed", (await active.post("confirm-checkout", { sessionId: "cs_test_doesnotexist" })).body?.status === "refused");
  await picture(active.page, "active-after");

  const down = await paying("max");
  const schedule = await stripe.subscriptionSchedules.create({ from_subscription: down.subscription });
  const [now] = schedule.phases;
  await stripe.subscriptionSchedules.update(schedule.id, {
    end_behavior: "release",
    phases: [
      { items: [{ price: await price("max") }], start_date: now.start_date, end_date: now.end_date },
      { items: [{ price: await price("pro") }], duration: { interval: "month", interval_count: 1 } },
    ],
  });
  try {
    await toStripe(down.page);
    await picture(down.page, "scheduled-stripe");
    await noWayOut("a downgrade scheduled", down.page);
    await cancels(down.page);
    const after = await stripe.subscriptions.retrieve(down.subscription);
    check("a downgrade scheduled: cancelled at the period's end", after.cancel_at_period_end || !!after.cancel_at, [after.status, after.schedule]);
  } catch (error) {
    check("a downgrade scheduled: the cancel page opens and cancels", false, [String((error as Error).message).slice(0, 200), await text(down.page).catch(() => "")]);
  }
  await picture(down.page, "scheduled-after");

  const clock = await stripe.testHelpers.testClocks.create({ frozen_time: Math.floor(Date.now() / 1000) });
  clocks.push(clock.id);
  const late = await paying("pro", clock.id);
  const bad = await stripe.paymentMethods.attach("pm_card_chargeCustomerFail", { customer: late.customer });
  await stripe.customers.update(late.customer, { invoice_settings: { default_payment_method: bad.id } });
  await stripe.testHelpers.testClocks.advance(clock.id, { frozen_time: clock.frozen_time + 32 * 86_400 });
  for (let tries = 0; tries < 60 && (await stripe.testHelpers.testClocks.retrieve(clock.id)).status !== "ready"; tries++) await new Promise((resolve) => setTimeout(resolve, 2_000));
  const status = (await stripe.subscriptions.retrieve(late.subscription)).status;
  check("a renewal failed", status === "past_due", status);
  const pay = await late.post("create-portal-session", { flow: "payment" });
  check("past due: the card's page opens", pay.status === 200, pay);
  await late.page.goto(String(pay.body?.url));
  await late.page.waitForTimeout(5_000);
  await picture(late.page, "late-card");
  check("and offers no plan", !/zaktualizuj subskrypcj|zmień plan|update subscription/i.test(await text(late.page)));
  await toStripe(late.page);
  await noWayOut("past due", late.page);
  await late.page.getByRole("button", { name: /anuluj/i }).last().click();
  await late.page.waitForURL(`${BASE}/dashboard/settings/billing**`);
  await late.page.waitForTimeout(4_000);
  const over = await stripe.subscriptions.retrieve(late.subscription);
  check("past due: cancelled", over.status === "canceled" || over.cancel_at_period_end || !!over.cancel_at, over.status);
  await picture(late.page, "late-after");
} catch (error) {
  failed++;
  console.log(`FAIL stopped: ${String((error as Error).message).split("\n").slice(0, 5).join(" | ")}`);
  for (const context of browser.contexts()) for (const page of context.pages()) console.log(`     ${page.url().replace(/session\/[^/]+/, "session/…")}: ${(await text(page).catch(() => "")).slice(0, 300)}`);
} finally {
  await browser.close();
  for (const id of customers) await stripe.customers.del(id).catch(() => {});
  for (const id of clocks) await stripe.testHelpers.testClocks.del(id).catch(() => {});
  await removeStudents();
}
console.log(failed ? `${failed} failed` : "All checks passed");
process.exit(failed ? 1 : 0);
