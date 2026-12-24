import { existsSync, readFileSync } from "node:fs";
import type { APIRequestContext, Frame, Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";
import { lookShots } from "./shots";

/*
 * PAY7 (16 Dec 2026): a plan paid for in the onboarding always arrives, and says so. The sweep student only, on the
 * Stripe sandbox and examax-dev. Opt-in: PAY=1. "request:" tests use no browser; "pay:" tests pay on Stripe's page.
 */

const env = (() => {
  if (!existsSync(".env.development.local")) return null;
  const line = readFileSync(".env.development.local", "utf8").split("\n").find((candidate) => candidate.startsWith("STRIPE_SECRET_KEY="));
  const key = line?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  return key.startsWith("sk_test_") ? { key } : null;
})();
const BASE = "http://localhost:3000";

test.skip(!process.env.PAY || Boolean(process.env.E2E_BASE_URL) || !env || !sweepStudentEnv(), "opt-in (PAY=1): the Stripe sandbox and the sweep student on the local dev server");
test.describe.configure({ mode: "default" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const stripe = env ? new Stripe(env.key) : (null as unknown as Stripe);
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
/** Answers unlike the onboarding's defaults (matura, basic), so writing the defaults over them shows. */
const ANSWERS = { exam_kind: "e8", level: "basic", exam_date: "2027-05-11", pace: 5, confidence: 3 };
let sweepId = "";
let api: APIRequestContext;

async function sweepCustomers() {
  const [linked, byEmail] = await Promise.all([stripe.customers.search({ query: `metadata['supabase_user_id']:'${sweepId}'` }), stripe.customers.list({ email: sweepStudentEnv()!.email, limit: 20 })]);
  return [...new Set([...linked.data, ...byEmail.data].map((customer) => customer.id))];
}

/** Free, onboarding pending, no billing rows and no Stripe customer. By the sweep student's id only. */
async function reset() {
  for (const id of await sweepCustomers()) await stripe.customers.del(id).catch(() => undefined);
  const client = db();
  for (const table of ["subscriptions", "billing_customers", "user_topic_prefs"]) await client.from(table).delete().eq("user_id", sweepId);
  // The photo's file too, not only its path: a signed-up student's would stay behind.
  const { data: photos } = await client.storage.from("avatars").list(sweepId);
  if (photos?.length) await client.storage.from("avatars").remove(photos.map((photo) => `${sweepId}/${photo.name}`));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, avatar_path: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", appearance: "light" }).eq("user_id", sweepId);
}

/** An account whose onboarding is already saved: what "Zacznij za darmo" leaves behind. */
async function finished() {
  const { data, error } = await db().from("exam_profiles").insert({ user_id: sweepId, subjects: ["math", "polish", "english"], ...ANSWERS }).select("id").single();
  if (error) throw new Error(error.message);
  await db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: data.id }).eq("id", sweepId);
}

async function rows() {
  const client = db();
  const [plan, subscriptions, customers, exams, profile] = await Promise.all([
    client.from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle(),
    client.from("subscriptions").select("status, plan, period").eq("user_id", sweepId),
    client.from("billing_customers").select("stripe_customer_id").eq("user_id", sweepId),
    client.from("exam_profiles").select("exam_kind, level, exam_date, pace, confidence").eq("user_id", sweepId),
    client.from("profiles").select("onboarding_state, last_name, avatar_path").eq("id", sweepId).maybeSingle(),
  ]);
  return { plan: plan.data?.plan, subscriptions: subscriptions.data ?? [], customers: customers.data ?? [], exams: exams.data ?? [], onboarding: profile.data?.onboarding_state, lastName: profile.data?.last_name, photo: Boolean(profile.data?.avatar_path) };
}

test.beforeAll(async ({ playwright }) => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  expect(sweepId).toMatch(/^[0-9a-f-]{36}$/);
  const cookie = (name: string, value: string) => ({ name, value, domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const });
  api = await playwright.request.newContext({ baseURL: BASE, timeout: 120_000, storageState: { cookies: [cookie("examax-dev-student", "1"), cookie("examax-dev-as", "sweep")], origins: [] } });
});

test.beforeEach(async ({ context, browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one browser pays");
  test.setTimeout(300_000);
  await reset();
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});

test.afterAll(async () => {
  await api?.dispose();
  if (sweepId) await reset();
});

/** Where the server sends a visit, whether as a 307 or, once streaming, inside the page. */
async function redirectOf(path: string) {
  const response = await api.get(path, { maxRedirects: 0 });
  const header = response.headers().location;
  if (header) return new URL(header, BASE).pathname;
  return /NEXT_REDIRECT;[a-z]+;([^;"\\]+);/.exec(await response.text())?.[1] ?? null;
}

test("request: an onboarding already saved still opens on a return from Stripe, and only then", async () => {
  await finished();
  expect(await redirectOf("/dashboard/onboarding")).toBe("/dashboard");
  expect(await redirectOf("/dashboard/onboarding?checkout=nonsense")).toBe("/dashboard");
  expect(await redirectOf("/dashboard/onboarding?checkout=cs_test_pay7")).toBeNull();
});

/* ── An account already stuck: paid in Stripe, nothing stored with us ────── */

const post = (path: string, data: object = {}) => api.post(`/api/stripe/${path}`, { headers: { origin: BASE }, data });

/** A paid Pro under the sweep student's e-mail, as Checkout leaves it: the id in the subscription's metadata only. */
async function paidInStripe(owner = sweepId) {
  const price = (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly"], active: true })).data[0].id;
  const customer = await stripe.customers.create({ email: sweepStudentEnv()!.email });
  const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await stripe.customers.update(customer.id, { invoice_settings: { default_payment_method: card.id } });
  await stripe.subscriptions.create({ customer: customer.id, items: [{ price }], metadata: { supabase_user_id: owner, plan: "pro", period: "monthly" } });
  return customer.id;
}

const DOORS: Record<string, (answer: { status: number; body: Record<string, unknown> }) => void> = {
  "sync": ({ status, body }) => expect([status, body.result]).toEqual([200, "synced"]),
  "create-checkout-session": ({ status, body }) => expect([status, body.owner]).toEqual([409, "user"]),
  "change-plan": ({ status, body }) => expect([status, body.status, (body.state as { current: object }).current]).toEqual([200, "state", { plan: "pro", period: "monthly" }]),
  "create-portal-session": ({ status, body }) => expect([status, String(body.url)]).toEqual([200, expect.stringContaining("billing.stripe.com")]),
  "current-plan": ({ status, body }) => expect([status, body.plan, body.status]).toEqual([200, "pro", "active"]),
  "invoices": ({ status, body }) => expect([status, (body.invoices as unknown[]).length]).toEqual([200, 1]),
};
const BODIES: Record<string, object> = { sync: { reason: "session" }, "create-checkout-session": { plan: "pro", period: "monthly" }, "create-portal-session": { flow: "payment" } };

for (const [path, check] of Object.entries(DOORS)) {
  test(`request: a stuck account is repaired by ${path}`, async () => {
    await finished();
    const customer = await paidInStripe();
    expect(await rows()).toMatchObject({ plan: "free", subscriptions: [], customers: [] });
    const response = await post(path, BODIES[path]);
    check({ status: response.status(), body: await response.json() });
    expect(await rows()).toMatchObject({ plan: "pro", subscriptions: [{ status: "active", plan: "pro", period: "monthly" }], customers: [{ stripe_customer_id: customer }], exams: [ANSWERS] });
    expect(((await stripe.customers.retrieve(customer)) as Stripe.Customer).metadata.supabase_user_id).toBe(sweepId);
  });
}

test("request: another user's subscription under the same e-mail is never linked, and says so", async () => {
  const customer = await paidInStripe("00000000-0000-4000-8000-000000000000");
  const checkout = await post("create-checkout-session", { plan: "pro", period: "monthly" });
  expect([checkout.status(), await checkout.json()]).toEqual([409, { error: "Na ten adres e-mail jest już aktywna subskrypcja. Napisz do nas: pomoc@examax.app.", owner: "unknown" }]);
  expect((await post("change-plan")).status()).toBe(404);
  expect((await post("create-portal-session")).status()).toBe(404);
  expect(await (await post("invoices")).json()).toEqual({ invoices: [] });
  expect((await (await post("sync", { reason: "return" })).json()).result).toBe("no-customer");
  expect(await rows()).toMatchObject({ plan: "free", subscriptions: [], customers: [] });
  expect(((await stripe.customers.retrieve(customer)) as Stripe.Customer).metadata.supabase_user_id).toBeUndefined();
});

test("request: a session Stripe doesn't have is refused, not left unknown", async () => {
  const sessionId = "cs_test_pay7doesnotexist";
  const confirm = await post("confirm-checkout", { sessionId });
  expect([confirm.status(), await confirm.json()]).toEqual([200, { status: "refused" }]);
  const status = await post("checkout-status", { sessionId });
  expect([status.status(), await status.json()]).toEqual([200, { confirmed: false }]);
});

test("request: the customer is ours before the payment, once, with every way to pay", async () => {
  const opened = await Promise.all([post("create-checkout-session", { plan: "pro", period: "monthly", from: "onboarding" }), post("create-checkout-session", { plan: "max", period: "yearly" })]);
  expect(opened.map((response) => response.status())).toEqual([200, 200]);
  const { customers } = await rows();
  expect(customers).toHaveLength(1);
  const id = customers[0].stripe_customer_id as string;
  expect((await stripe.customers.list({ email: sweepStudentEnv()!.email })).data.map((customer) => customer.id)).toEqual([id]);
  expect(await stripe.customers.retrieve(id)).toMatchObject({ preferred_locales: ["pl"], metadata: { supabase_user_id: sweepId } });
  const sessions = (await stripe.checkout.sessions.list({ customer: id })).data;
  expect(sessions).toHaveLength(2);
  for (const session of sessions) {
    expect(session.payment_method_types).toEqual(expect.arrayContaining(["card", "blik", "revolut_pay"]));
    expect(session.allow_promotion_codes).toBe(true);
    expect((await (await post("confirm-checkout", { sessionId: session.id })).json()).status).toBe("refused");
  }
});

/* ── In the browser ──────────────────────────────────────────────────────── */

async function toPlanStep(page: Page) {
  await page.goto("/dashboard/onboarding");
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Sweep");
  await fromProfile(page);
}
/** From the profile step, where a reload opens too (the surname, the age and the photo are never in the draft). */
async function fromProfile(page: Page, surname = "Nowak") {
  await page.getByLabel("Nazwisko").fill(surname);
  await page.getByLabel("Wiek").fill("14");
  await page.locator("input[type=file]").setInputFiles("public/web-app-manifest-192x192.png");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  for (let step = 0; step < 2; step++) {
    await page.getByRole("radio").first().click();
    await page.getByRole("button", { name: "Dalej" }).click();
  }
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Może później" }).click();
  await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: /Może później|Dalej/ }).first().click();
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
}

async function payWith(page: Page, card: string): Promise<Frame> {
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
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

const PLAN_LIMIT = { pro: 300, max: 600 } as const;
/** A picture once the screen has settled. */
async function shot(page: Page, name: string) {
  if (!process.env.PAY_SHOTS) return;
  await page.waitForTimeout(800);
  await lookShots(page, name, { fullPage: true });
}
/** The age has no column: it lives only in this browser's dashboard store (L4). */
const storedAge = (page: Page) => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("examax:dashboard:v1:")).map((key) => JSON.parse(localStorage.getItem(key)!)?.profile?.age));

/** Back from Stripe: the same loading screen with the payment first, the finish naming the plan, Start on that plan at once. */
async function arrives(page: Page, plan: "pro" | "max", period: "monthly" | "yearly", exams?: object[]) {
  const name = plan === "pro" ? "Pro" : "Max";
  await expect(page.getByText(`Płatność przyjęta: plan ${name}`)).toBeVisible({ timeout: 120_000 });
  await shot(page, `loading-${plan}`);
  await expect(page.getByText(`Płatność przyjęta. Masz plan ${name}.`)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(`${name}, ${period === "monthly" ? "miesięcznie" : "rocznie"}`)).toBeVisible();
  await shot(page, `finish-${plan}`);
  await page.getByRole("button", { name: "Przejdź do panelu" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  await expect(page.locator("body")).toContainText(new RegExp(`Zadania dziś\\s*\\d+\\s*z\\s*${PLAN_LIMIT[plan]}`), { timeout: 30_000 });
  expect(await storedAge(page)).toEqual([14]);
  await stored(plan, period, exams);
}
async function stored(plan: "pro" | "max", period: "monthly" | "yearly", exams?: object[]) {
  const after = await rows();
  expect(after).toMatchObject({ plan, onboarding: "done", lastName: "Nowak", photo: true, subscriptions: [{ status: "active", plan, period }] });
  expect(after.customers).toHaveLength(1);
  expect(after.exams).toHaveLength(1);
  if (exams) expect(after.exams).toEqual(exams);
  else expect(after.exams[0].exam_kind).toBe("e8");
}
const free = async (page: Page) => {
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await expect(page.getByRole("heading", { name: "Wszystko gotowe" })).toBeVisible({ timeout: 60_000 });
  await shot(page, "finish-free");
  return (await rows()).exams;
};
const pickPro = (page: Page) => page.getByRole("button", { name: "Wybierz Pro miesięcznie" }).click();
const paid = (page: Page) => expect.poll(async () => {
  const [session] = (await stripe.checkout.sessions.list({ customer: (await rows()).customers[0].stripe_customer_id as string, limit: 1 })).data;
  return session.payment_status;
}, { timeout: 90_000 }).toBe("paid").then(() => page);

test("pay: Free, the loading screen, Back, then Pro: the plan arrives and the answers stay", async ({ page }) => {
  await toPlanStep(page);
  const exams = await free(page);
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
  await pickPro(page);
  await payWith(page, "4242424242424242");
  await arrives(page, "pro", "monthly", exams);
});

test("pay: the summary's Zmień, then Pro", async ({ page }) => {
  await toPlanStep(page);
  const exams = await free(page);
  await page.getByRole("button", { name: "Zmień: Plan" }).click();
  await pickPro(page);
  await payWith(page, "4242424242424242");
  await arrives(page, "pro", "monthly", exams);
});

test("pay: Pro straight away, and a reload on the way back still confirms it", async ({ page }) => {
  await toPlanStep(page);
  await pickPro(page);
  await payWith(page, "4242424242424242");
  await page.waitForURL(/\/dashboard\/onboarding\?checkout=cs_test_/, { timeout: 90_000, waitUntil: "commit" });
  const address = page.url();
  await page.reload();
  await arrives(page, "pro", "monthly");
  // Opened again later: it says the same, and ends on Start.
  await page.goto(address);
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 90_000 });
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  await stored("pro", "monthly");
});

test("pay: a promotion code that makes the first payment 0 zł", async ({ page }) => {
  const coupon = await stripe.coupons.create({ percent_off: 100, duration: "once", name: "PAY7" });
  const code = `PAY7${Date.now()}`;
  await stripe.promotionCodes.create({ promotion: { type: "coupon", coupon: coupon.id }, code, max_redemptions: 1 });
  try {
    await toPlanStep(page);
    await pickPro(page);
    await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
    const add = page.getByRole("button", { name: /kod promocyjny/i });
    if (await add.isVisible().catch(() => false)) await add.click();
    await page.locator("#promotionCode").fill(code, { timeout: 60_000 });
    await page.locator("#promotionCode").press("Enter");
    await expect(page.getByText(/0,00/).first()).toBeVisible({ timeout: 30_000 });
    await payWith(page, "4242424242424242");
    await arrives(page, "pro", "monthly");
  } finally {
    await stripe.coupons.del(coupon.id);
  }
});

test("pay: Max yearly", async ({ page }) => {
  await toPlanStep(page);
  await page.getByRole("radio", { name: /Rocznie/ }).click();
  await page.getByRole("button", { name: "Wybierz Max rocznie" }).click();
  await payWith(page, "4242424242424242");
  await arrives(page, "max", "yearly");
});

test("pay: cancelled on Stripe after a Free finish: the plan step, nothing written", async ({ page }) => {
  await toPlanStep(page);
  const exams = await free(page);
  await page.goBack();
  await pickPro(page);
  await page.getByTestId("business-link").click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible({ timeout: 60_000 });
  expect(await rows()).toMatchObject({ plan: "free", subscriptions: [], exams });
});

test("pay: a declined card stays on Stripe's page", async ({ page }) => {
  await toPlanStep(page);
  await pickPro(page);
  const pay = await payWith(page, "4000000000000002");
  await expect(pay.getByText(/odrzucon/i).first()).toBeVisible({ timeout: 60_000 });
  const said = async (card: string) => console.log(`Stripe's page, ${card}:`, await pay.locator('[role=alert], .FieldError, [class*=Error]').allInnerTexts());
  await said("declined");
  await pay.locator("input[name=number]").fill("4000000000009995");
  await pay.locator("[data-testid=payment-form-submit-button]").click();
  await page.waitForTimeout(8_000);
  await said("insufficient funds");
  expect(await rows()).toMatchObject({ plan: "free", subscriptions: [] });
});

test("pay: the tab closed right after paying: the dashboard finds the plan", async ({ page, context }) => {
  await toPlanStep(page);
  const exams = await free(page);
  await page.goBack();
  await pickPro(page);
  await page.route("**/dashboard/onboarding?checkout=cs_test_*", (route) => route.abort());
  await payWith(page, "4242424242424242");
  await paid(page);
  await page.close();
  const later = await context.newPage();
  await later.goto("/dashboard");
  await expect(later.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*300/, { timeout: 60_000 });
  await stored("pro", "monthly", exams);
});

/* ── Paid means into the app (23 Dec 2026): the answers are on the account before Stripe opens ── */

const PAID_LINE = "Płatność przyjęta. Masz plan Pro.";
const sidebar = (page: Page) => page.getByRole("button", { name: "Twoje konto" });
/** Pays on Stripe's page and closes the window before the way back. */
async function paysAndCloses(page: Page) {
  await pickPro(page);
  await page.route("**/dashboard/onboarding?checkout=cs_test_*", (route) => route.abort());
  await payWith(page, "4242424242424242");
  expect(await rows()).toMatchObject({ onboarding: "pending", lastName: "Nowak", photo: true, exams: [{ exam_kind: "e8" }] });
  await paid(page);
  await page.close();
}
/** Opened again: the dashboard with its sidebar and the line, never a form. */
async function opensPaid(later: Page, path = "/dashboard") {
  await later.goto(path);
  await expect(later.getByText(PAID_LINE)).toBeVisible({ timeout: 60_000 });
  await expect(sidebar(later)).toBeVisible();
  await expect(later.getByRole("heading", { name: /Utwórz swój profil|Skonfigurujmy/ })).toHaveCount(0);
  expect(new URL(later.url()).pathname + new URL(later.url()).search).toBe("/dashboard");
  await expect(later.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*300/, { timeout: 30_000 });
  await stored("pro", "monthly");
}

test("rule: paid, the window closed, opened again in the same browser: the dashboard on Pro, every answer there", async ({ page, context }) => {
  await toPlanStep(page);
  await paysAndCloses(page);
  const later = await context.newPage();
  await opensPaid(later);
  expect(await storedAge(later)).toEqual([14]);
  await shot(later, "paid-opened-again");
  // Said once.
  await later.reload();
  await expect(sidebar(later)).toBeVisible({ timeout: 60_000 });
  await later.waitForTimeout(3_000);
  await expect(later.getByText(PAID_LINE)).toHaveCount(0);
});

test("rule: paid, the window closed, opened from a settings page in a browser that remembers nothing: the same", async ({ page, context }) => {
  await toPlanStep(page);
  await paysAndCloses(page);
  const later = await context.newPage();
  await later.goto("/robots.txt");
  await later.evaluate(() => localStorage.clear());
  await opensPaid(later, "/dashboard/settings/billing");
});

test("rule: started again with an old exam profile, paid, the window closed: one exam profile, today's answers", async ({ page, context }) => {
  await finished();
  await db().from("exam_profiles").update({ exam_kind: "matura", level: "extended", extended_subject: "math" }).eq("user_id", sweepId);
  await db().from("profiles").update({ onboarding_state: "pending" }).eq("id", sweepId);
  await db().from("user_settings").update({ tour_state: "done" }).eq("user_id", sweepId);
  await toPlanStep(page);
  await paysAndCloses(page);
  await opensPaid(await context.newPage());
  // As the finish leaves them: no draft, the tour due again, the passkey offer answered.
  const [profile, settings] = await Promise.all([
    db().from("profiles").select("onboarding_draft").eq("id", sweepId).single(),
    db().from("user_settings").select("tour_state, passkey_prompt_state").eq("user_id", sweepId).single(),
  ]);
  expect(profile.data?.onboarding_draft).toBeNull();
  expect(settings.data).toMatchObject({ tour_state: expect.stringMatching(/pending|running/), passkey_prompt_state: "done" });
});

test("rule: cancelled on Stripe, then Free: the plan step, still pending, nothing doubled", async ({ page }) => {
  await toPlanStep(page);
  await pickPro(page);
  await page.getByTestId("business-link").click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible({ timeout: 60_000 });
  const before = await rows();
  expect(before).toMatchObject({ plan: "free", onboarding: "pending", lastName: "Nowak", photo: true, subscriptions: [] });
  expect(before.exams).toHaveLength(1);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await toPanel(page).click({ timeout: 60_000 });
  await landsOnce(page, "free");
  expect(await rows()).toMatchObject({ plan: "free", onboarding: "done", lastName: "Nowak", photo: true, subscriptions: [], exams: before.exams });
  expect((await rows()).exams).toHaveLength(1);
});

test("rule: cancelled on Stripe, then paid: Pro, one of everything", async ({ page }) => {
  await toPlanStep(page);
  await pickPro(page);
  await page.getByTestId("business-link").click({ timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible({ timeout: 60_000 });
  await pickPro(page);
  await payWith(page, "4242424242424242");
  await arrives(page, "pro", "monthly");
});

test("rule: the answers' save fails before Checkout: the line, no Checkout; the second press opens it", async ({ page }) => {
  let failing = true;
  let checkouts = 0;
  page.on("request", (request) => void (request.url().endsWith("/api/stripe/create-checkout-session") && (checkouts += 1)));
  await page.route("**/api/dashboard/me", (route) => (failing && /"examProfile\.put"/.test(route.request().postData() ?? "") ? route.abort() : route.continue()));
  await toPlanStep(page);
  await pickPro(page);
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 20_000 });
  await shot(page, "save-failed-before-checkout");
  expect(checkouts).toBe(0);
  expect(await rows()).toMatchObject({ onboarding: "pending", exams: [], customers: [] });
  failing = false;
  await pickPro(page);
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  expect(await rows()).toMatchObject({ onboarding: "pending", lastName: "Nowak", exams: [{ exam_kind: "e8" }] });
});

test("rule: a photo still uploading is waited for; one that fails says so, and the next press sends it again", async ({ page }) => {
  let uploads = 0;
  await page.route("**/api/dashboard/me/avatar", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    uploads += 1;
    if (uploads === 1) return route.fulfill({ status: 502, json: {} });
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    await route.continue();
  });
  let photoAtCheckout: boolean | null = null;
  await page.route("**/api/stripe/create-checkout-session", async (route) => {
    photoAtCheckout = (await rows()).photo;
    await route.continue();
  });
  await toPlanStep(page);
  await pickPro(page);
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 20_000 });
  expect(photoAtCheckout).toBeNull();
  await pickPro(page);
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  expect(photoAtCheckout).toBe(true);
  expect(uploads).toBe(2);
});

test("rule: a photo the server keeps refusing is said once, and the second press pays", async ({ page }) => {
  let uploads = 0;
  await page.route("**/api/dashboard/me/avatar", (route) => (route.request().method() === "POST" ? (uploads++, route.fulfill({ status: 422, json: {} })) : route.continue()));
  await toPlanStep(page);
  await pickPro(page);
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 20_000 });
  expect((await rows()).customers).toEqual([]);
  await pickPro(page);
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  expect(uploads).toBe(2);
  expect(await rows()).toMatchObject({ onboarding: "pending", lastName: "Nowak", photo: false, exams: [{ exam_kind: "e8" }] });
});

test("screen: the age starts at 13", async ({ page }) => {
  await page.goto("/dashboard/onboarding");
  await page.getByRole("button", { name: "Dalej" }).click({ timeout: 60_000 });
  await page.getByLabel("Imię").fill("Sweep");
  await page.getByLabel("Wiek").fill("12");
  await page.getByLabel("Wiek").blur();
  await expect(page.getByText("Wpisz prawidłowy wiek.")).toBeVisible();
  await page.getByLabel("Wiek").fill("13");
  await expect(page.getByText("Wpisz prawidłowy wiek.")).toHaveCount(0);
  await page.getByRole("button", { name: "Dalej" }).click();
  await expect(page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" })).toBeVisible();
});

test("rule: not paid and pending, every page opens the onboarding; no page is ever without its sidebar", async ({ context }) => {
  for (const path of ["/dashboard", "/dashboard/settings/billing", "/dashboard/settings/upgrade", "/dashboard/training", "/dashboard/tutor", "/dashboard/enter"]) {
    const page = await context.newPage();
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" }), path).toBeVisible({ timeout: 60_000 });
    expect(new URL(page.url()).pathname, path).toBe("/dashboard/onboarding");
    await expect(page.getByText(/Płatność/)).toHaveCount(0);
    await page.close();
  }
  await finished();
  await db().from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId);
  for (const path of ["/dashboard/settings/billing", "/dashboard/training", "/dashboard/tutor"]) {
    const page = await context.newPage();
    await page.goto(path);
    await expect(sidebar(page), path).toBeVisible({ timeout: 60_000 });
    expect(new URL(page.url()).pathname, path).toBe(path);
    await page.close();
  }
});

test("rule: paid from Ulepsz plan with no exam profile: the onboarding with the line, one subscription", async ({ page }) => {
  const made = await post("create-checkout-session", { plan: "pro", period: "monthly" });
  expect(made.status()).toBe(200);
  await page.goto(((await made.json()) as { url: string }).url);
  await payWith(page, "4242424242424242");
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(PAID_LINE)).toBeVisible({ timeout: 60_000 });
  expect(await rows()).toMatchObject({ plan: "pro", onboarding: "pending", exams: [], subscriptions: [{ status: "active", plan: "pro", period: "monthly" }] });
});

test("screen: on Free an onboarding opened again says nothing about a payment", async ({ page }) => {
  await toPlanStep(page);
  // The draft goes up a beat after the last answer.
  await expect.poll(async () => ((await db().from("profiles").select("onboarding_draft").eq("id", sweepId).single()).data?.onboarding_draft as { step?: string } | null)?.step, { timeout: 15_000 }).toBe("plan");
  const synced = page.waitForResponse((response) => response.url().endsWith("/api/stripe/sync"), { timeout: 60_000 }).catch(() => null);
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Utwórz swój profil" })).toBeVisible({ timeout: 60_000 });
  await synced;
  await page.waitForTimeout(3_000);
  await expect(page.getByText(/Płatność/)).toHaveCount(0);
});

test("pay: a confirmation that fails twice still arrives; one that never answers is not called unpaid", async ({ page }) => {
  await toPlanStep(page);
  await pickPro(page);
  let calls = 0;
  let fail = 3;
  await page.route("**/api/stripe/confirm-checkout", (route) => (++calls <= fail ? route.fulfill({ status: 500, json: { status: "unknown" } }) : route.fallback()));
  await payWith(page, "4242424242424242");
  await expect(page.getByRole("heading", { name: "Nie możemy jeszcze potwierdzić płatności" })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText("Sprawdzimy to ponownie.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Wróć do wyboru planu" })).toHaveCount(0);
  await shot(page, "unknown");
  calls = 0;
  fail = 2;
  await page.getByRole("button", { name: "Sprawdź ponownie" }).click();
  await arrives(page, "pro", "monthly");
  expect(calls).toBe(3);
});

test("pay: paid already but unreadable: the message can be tried again in place", async ({ page }) => {
  await toPlanStep(page);
  let plan = "free";
  await page.route("**/api/stripe/create-checkout-session", (route) => route.fulfill({ status: 409, json: { error: "Masz już aktywną subskrypcję.", owner: "user" } }));
  await page.route("**/api/stripe/sync", (route) => route.fulfill({ status: 500, json: {} }));
  await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ json: { plan, ai: null } }));
  await pickPro(page);
  const again = page.getByRole("button", { name: "Sprawdź ponownie" });
  await expect(page.getByText("Masz już aktywną subskrypcję.")).toBeVisible();
  await shot(page, "already-paid");
  // Still unreadable: the line and the button stay.
  await again.click();
  await expect(again).toBeEnabled();
  await expect(page.getByText("Masz już aktywną subskrypcję.")).toBeVisible();
  plan = "pro";
  await again.click();
  await expect(page.getByRole("heading", { name: /Przygotowujemy Twój panel|Wszystko gotowe/ })).toBeVisible({ timeout: 30_000 });
});

test("screen: a photo saved before the answers never brings the onboarding's layout back", async ({ page }) => {
  // The answers' save is held, so the account is read again (after the photo) while it is still on its way.
  await page.route("**/api/dashboard/me", async (route) => {
    if (route.request().method() === "POST" && /"onboarding":"(done|skipped)"/.test(route.request().postData() ?? "")) await new Promise((resolve) => setTimeout(resolve, 2_500));
    await route.continue();
  });
  await toPlanStep(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  await expect(page.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*100/, { timeout: 20_000 });
  expect(await rows()).toMatchObject({ onboarding: "done", lastName: "Nowak", photo: true });
});

test("screen: the answers' save refused twice (500) while the photo uploads: the dashboard's layout stays, and it is saved", async ({ page }) => {
  let refused = 0;
  await page.route("**/api/dashboard/me", async (route) => {
    if (refused < 2 && route.request().method() === "POST" && /"onboarding":"(done|skipped)"/.test(route.request().postData() ?? "")) {
      refused += 1;
      return route.fulfill({ status: 500, json: {} });
    }
    await route.continue();
  });
  // The photo lands between the refusals' retries (after 1 and 2 s), so its read of the account comes while the answers still wait here.
  await page.route("**/api/dashboard/me/avatar", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await route.continue();
  });
  await toPlanStep(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  await expect(page.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*100/, { timeout: 20_000 });
  expect(refused).toBe(2);
  await expect.poll(async () => (await rows()).onboarding, { timeout: 20_000 }).toBe("done");
});

/* ── The save is slow, cut off or refused (22 Dec 2026): never into the panel before the account has the answers ── */

type Ops = Array<{ op: string; onboarding?: string }>;
const opsOf = (body: string | null) => (JSON.parse(body ?? "{}") as { ops?: Ops }).ops ?? [];
const finishes = (ops: Ops) => ops.some((op) => op.op === "profile" && op.onboarding === "done");
/** The request that finishes the onboarding, answered by `answer`; every other one goes through. */
const onFinishingSave = (page: Page, answer: (route: import("@playwright/test").Route, ops: Ops) => Promise<void>) =>
  page.route("**/api/dashboard/me", (route) => {
    const ops = route.request().method() === "POST" ? opsOf(route.request().postData()) : [];
    return finishes(ops) ? answer(route, ops) : route.continue();
  });
const toPanel = (page: Page) => page.getByRole("button", { name: "Przejdź do panelu" });
const SAVE_FAILED = "Nie udało się zapisać odpowiedzi. Spróbuj ponownie.";

/** On the dashboard, once: from the first arrival on, no visit to the onboarding, and the account says "done". */
async function landsOnce(page: Page, plan: keyof typeof PLAN_LIMIT | "free") {
  const requested: string[] = [];
  page.on("request", (request) => new URL(request.url()).pathname === "/dashboard/onboarding" && requested.push(request.url()));
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  expect((await rows()).onboarding).toBe("done");
  await expect(page.locator("body")).toContainText(new RegExp(`Zadania dziś\\s*\\d+\\s*z\\s*${plan === "free" ? 100 : PLAN_LIMIT[plan]}`), { timeout: 30_000 });
  await page.waitForTimeout(6_000);
  expect(requested).toEqual([]);
  expect(new URL(page.url()).pathname).toBe("/dashboard");
}

test("save: held for 12 s, Free: the panel opens once, after the save", async ({ page }) => {
  await onFinishingSave(page, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 12_000));
    await route.continue();
  });
  await toPlanStep(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await toPanel(page).click({ timeout: 60_000 });
  await landsOnce(page, "free");
});

test("save: held for 12 s, back from a paid Checkout: Pro, and the panel opens once", async ({ page }) => {
  let held = 0;
  await onFinishingSave(page, async (route) => {
    held += 1;
    await new Promise((resolve) => setTimeout(resolve, 12_000));
    await route.continue();
  });
  await toPlanStep(page);
  await pickPro(page);
  await payWith(page, "4242424242424242");
  await expect(page.getByText("Płatność przyjęta. Masz plan Pro.")).toBeVisible({ timeout: 120_000 });
  await toPanel(page).click();
  await landsOnce(page, "pro");
  expect(held).toBeGreaterThan(0);
  await stored("pro", "monthly");
});

for (const [name, fail] of [
  ["cut off", (route) => route.abort()],
  ["refused", (route, ops) => route.fulfill({ json: { results: ops.map(() => ({ ok: false, code: "EX500", message: "failed" })) } })],
] as Array<[string, Parameters<typeof onFinishingSave>[1]]>)
  test(`save: ${name} on the first press: the line shows, the student stays, the second press works`, async ({ page }) => {
    let failing = true;
    await onFinishingSave(page, (route, ops) => (failing ? fail(route, ops) : route.continue()));
    await toPlanStep(page);
    await page.getByRole("button", { name: "Zacznij za darmo" }).click();
    await toPanel(page).click({ timeout: 60_000 });
    const line = page.getByRole("alert").filter({ hasText: SAVE_FAILED });
    await expect(line).toBeVisible({ timeout: 15_000 });
    await expect(toPanel(page)).toBeEnabled();
    expect(new URL(page.url()).pathname).toBe("/dashboard/onboarding");
    expect((await rows()).onboarding).toBe("pending");
    await shot(page, `save-${name.replace(" ", "-")}`);
    failing = false;
    await toPanel(page).click();
    await expect(line).toHaveCount(0);
    await landsOnce(page, "free");
    expect(await rows()).toMatchObject({ lastName: "Nowak", exams: [{ exam_kind: "e8" }] });
  });

test("save: a setting refused beside the answers holds nobody up", async ({ page }) => {
  let refused = 0;
  await onFinishingSave(page, async (route, ops) => {
    const kept = ops.filter((op) => op.op !== "settings");
    refused += ops.length - kept.length;
    const response = await route.fetch({ postData: JSON.stringify({ ops: kept }) });
    const { results } = (await response.json()) as { results: object[] };
    await route.fulfill({ json: { results: ops.map((op) => (op.op === "settings" ? { ok: false, code: "EX500", message: "failed" } : results.shift())) } });
  });
  await toPlanStep(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await toPanel(page).click({ timeout: 60_000 });
  await landsOnce(page, "free");
  expect(refused).toBeGreaterThan(0);
});

test("save: cut off, then the page is reloaded: finished once, with one exam profile", async ({ page }) => {
  let failing = true;
  await onFinishingSave(page, (route) => (failing ? route.abort() : route.continue()));
  await toPlanStep(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await toPanel(page).click({ timeout: 60_000 });
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 15_000 });
  expect(await rows()).toMatchObject({ onboarding: "pending", exams: [] });
  failing = false;
  await page.reload();
  // The waiting answers go up as the page opens, while it still shows the onboarding.
  await expect(page.getByLabel("Wiek")).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => (await rows()).onboarding, { timeout: 30_000 }).toBe("done");
  expect((await rows()).exams).toHaveLength(1);
  await fromProfile(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await toPanel(page).click({ timeout: 60_000 });
  await landsOnce(page, "free");
  expect((await rows()).exams).toHaveLength(1);
  expect((await rows()).exams).toMatchObject([{ exam_kind: "e8" }]);
});

// The connection back on the open page reads the account again, so the saved surname then differs from the empty field.
for (const [name, reconnects, clears] of [
  ["left empty: it stays", false, false],
  ["left empty after the connection came back: it stays", true, false],
  ["typed again and cleared by the student: it goes", true, true],
] as const)
  test(`save: the surname saved by a cut-off save, the page reloaded, ${name}`, async ({ page, context }) => {
    let failing = true;
    await onFinishingSave(page, (route) => (failing ? route.abort() : route.continue()));
    await toPlanStep(page);
    await page.getByRole("button", { name: "Zacznij za darmo" }).click();
    await toPanel(page).click({ timeout: 60_000 });
    await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 15_000 });
    failing = false;
    await page.reload();
    await expect.poll(async () => (await rows()).lastName, { timeout: 30_000 }).toBe("Nowak");
    await expect(page.getByLabel("Nazwisko")).toHaveValue("");
    if (reconnects) {
      const read = page.waitForResponse(async (response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET" && (await response.text()).includes('"lastName":"Nowak"'), { timeout: 30_000 });
      await context.setOffline(true);
      await page.waitForTimeout(500);
      await context.setOffline(false);
      await read;
      await page.waitForTimeout(1_000);
    }
    if (clears) await page.getByLabel("Nazwisko").fill("Nowak");
    await fromProfile(page, "");
    await page.getByRole("button", { name: "Zacznij za darmo" }).click();
    await toPanel(page).click({ timeout: 60_000 });
    await landsOnce(page, "free");
    expect((await rows()).lastName).toBe(clears ? null : "Nowak");
  });

test("save: offline on the press: the line at once, and back online the press works", async ({ page, context }) => {
  let failing = true;
  await onFinishingSave(page, (route) => (failing ? route.abort() : route.continue()));
  await toPlanStep(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await expect(toPanel(page)).toBeVisible({ timeout: 60_000 });
  await context.setOffline(true);
  await toPanel(page).click();
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 2_000 });
  failing = false;
  await context.setOffline(false);
  await toPanel(page).click();
  await landsOnce(page, "free");
});

test("save: cut off on the unconfirmed payment's screen: the student stays, the second press works", async ({ page }) => {
  let failing = true;
  await onFinishingSave(page, (route) => (failing ? route.abort() : route.continue()));
  await page.route("**/api/stripe/confirm-checkout", (route) => route.fulfill({ status: 500, json: { status: "unknown" } }));
  await toPlanStep(page);
  await pickPro(page);
  await payWith(page, "4242424242424242");
  await expect(page.getByRole("heading", { name: "Nie możemy jeszcze potwierdzić płatności" })).toBeVisible({ timeout: 120_000 });
  await toPanel(page).click();
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 15_000 });
  failing = false;
  await toPanel(page).click();
  await landsOnce(page, "pro");
});
