import { existsSync, readFileSync } from "node:fs";
import type { APIRequestContext, Frame, Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * The dev panel's "Zacznij od nowa (onboarding)" (23 Dec 2026; lib/billing/reset.ts). The sweep student only, on
 * the Stripe sandbox and examax-dev. Opt-in: PAY=1. PAY_SHOTS=<dir> saves the menu, light and dark.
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
  for (const table of ["subscriptions", "billing_customers"]) await client.from(table).delete().eq("user_id", sweepId);
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await firstVisit("pending", "light");
}
/** The tour, the passkey offer and the AI's welcome: out of the menu's way, or due as for a new student. */
const firstVisit = async (state: "pending" | "done", appearance: "light" | "dark") => void (await db().from("user_settings").update({ tour_state: state, passkey_prompt_state: state, ai_intro_state: state, appearance }).eq("user_id", sweepId));

/** Pro, paid, with the onboarding saved. */
async function paidPro() {
  const { data, error } = await db().from("exam_profiles").insert({ user_id: sweepId, subjects: ["math", "polish", "english"], exam_kind: "e8", level: "basic", exam_date: "2027-05-11", pace: 5, confidence: 3 }).select("id").single();
  if (error) throw new Error(error.message);
  await db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: data.id }).eq("id", sweepId);
  await firstVisit("done", "light");
  const price = (await stripe.prices.list({ lookup_keys: ["examax_pro_monthly"], active: true })).data[0].id;
  const customer = await stripe.customers.create({ email: sweepStudentEnv()!.email, metadata: { supabase_user_id: sweepId } });
  const card = await stripe.paymentMethods.attach("pm_card_visa", { customer: customer.id });
  await stripe.subscriptions.create({ customer: customer.id, items: [{ price }], default_payment_method: card.id, metadata: { supabase_user_id: sweepId, plan: "pro", period: "monthly" } });
  expect((await api.post("/api/stripe/sync", { headers: { origin: BASE }, data: { reason: "return" } })).status()).toBe(200);
  expect(await rows()).toMatchObject({ plan: "pro", customers: [customer.id], onboarding: "done", exams: 1 });
  return { customer: customer.id, exam: data.id as string };
}

async function rows() {
  const client = db();
  const [plan, subscriptions, customers, exams, profile] = await Promise.all([
    client.from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle(),
    client.from("subscriptions").select("status, plan, period").eq("user_id", sweepId),
    client.from("billing_customers").select("stripe_customer_id").eq("user_id", sweepId),
    client.from("exam_profiles").select("id").eq("user_id", sweepId),
    client.from("profiles").select("onboarding_state").eq("id", sweepId).maybeSingle(),
  ]);
  return { plan: plan.data?.plan, subscriptions: subscriptions.data, customers: customers.data?.map((row) => row.stripe_customer_id), exams: exams.data?.length, onboarding: profile.data?.onboarding_state };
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

const START = "Zacznij od nowa (onboarding)";
const SURE = "Na pewno? Kliknij ponownie";

/** The "Dane" menu; the toolbar mounts after the page, and a hidden one is shown (⌥⇧D). */
async function openDane(page: Page) {
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  if (!(await pill.waitFor({ timeout: 15_000 }).then(() => true, () => false))) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  return page.getByRole("dialog", { name: "Dane podglądu panelu" });
}
async function home(page: Page) {
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Twoje konto" })).toBeVisible({ timeout: 60_000 });
}

for (const look of ["light", "dark"] as const) {
  test(`menu: two presses, disabled while it works, one line when it fails (${look})`, async ({ page }) => {
    await paidPro();
    await firstVisit("done", look);
    const before = await rows();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    let asked = 0;
    await page.route("**/api/dev/reset-payments", async (route) => {
      asked += 1;
      await held;
      await route.fulfill({ status: 500 });
    });
    await home(page);
    if (look === "dark") await expect(page.locator('[data-dashboard-theme="dark"]').first()).toBeAttached();
    let menu = await openDane(page);
    const shot = async (name: string) => void (process.env.PAY_SHOTS && (await menu.screenshot({ path: `${process.env.PAY_SHOTS}/reset-${name}-${look}.png` })));
    const height = async (name: string) => (await menu.getByRole("button", { name }).boundingBox())!.height;
    await shot("idle");
    // The one way to start over: the rows it replaced are gone.
    await expect(menu.getByRole("button", { name: /onboarding|Wyczyść płatności/i })).toHaveCount(1);
    // On one line: as high as the row above it.
    expect.soft(await height(START)).toBe(await height("Uruchom przewodnik"));

    await menu.getByRole("button", { name: START }).click();
    await expect(menu.getByRole("button", { name: SURE })).toBeEnabled();
    expect(asked).toBe(0);
    await shot("sure");
    // Closed and opened again, it asks from the start.
    await page.keyboard.press("Escape");
    menu = await openDane(page);
    await menu.getByRole("button", { name: START }).click();
    await menu.getByRole("button", { name: SURE }).click();
    await expect(menu.getByRole("button", { name: "Zaczynam od nowa…" })).toBeDisabled();
    await shot("working");
    release();
    await expect(menu.getByRole("status").filter({ hasText: "Nie udało się zacząć od nowa" })).toBeVisible();
    await expect(menu.getByRole("button", { name: START })).toBeEnabled();
    await shot("failed");
    expect(asked).toBe(1);
    expect(new URL(page.url()).pathname).toBe("/dashboard");
    expect(await rows()).toEqual(before);
  });
}

test("menu: any answer that says it worked counts, a 200 as well as a 204: on to the onboarding", async ({ page }) => {
  await paidPro();
  await page.route("**/api/dev/reset-payments", (route) => route.fulfill({ status: 200 }));
  await home(page);
  const menu = await openDane(page);
  await menu.getByRole("button", { name: START }).click();
  const left = page.waitForRequest((request) => request.isNavigationRequest() && new URL(request.url()).pathname === "/dashboard/onboarding", { timeout: 60_000 });
  await menu.getByRole("button", { name: SURE }).click();
  await left;
});

test("limit: the student's own checkout limit starts afresh", async () => {
  await paidPro();
  const checkout = async () => (await api.post("/api/stripe/create-checkout-session", { headers: { origin: BASE }, data: { plan: "pro", period: "monthly" } })).status();
  let last = 0;
  for (let tries = 0; tries < 11 && last !== 429; tries++) last = await checkout();
  expect(last).toBe(429);
  expect((await api.post("/api/dev/reset-payments", { headers: { origin: BASE } })).status()).toBe(204);
  expect(await checkout()).toBe(200);
});

test("pay: paid Pro, wiped from the menu, then paid again in the onboarding: one subscription, one exam profile", async ({ page }) => {
  const first = await paidPro();
  await home(page);
  const menu = await openDane(page);
  await menu.getByRole("button", { name: START }).click();
  // Due again, as for a new student; this page has read them already.
  await firstVisit("pending", "light");
  const KEYS = ["examax:checkout-opened", "examax:portal-opened", "examax:plan-change-processing", "examax:onboarding-profile"];
  await page.evaluate((keys) => {
    for (const key of keys) for (const storage of [localStorage, sessionStorage]) storage.setItem(key, "1");
  }, KEYS);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("examax:stripe-synced")), { timeout: 30_000 }).toBe("1");
  // Its own key gone, the new page asks Stripe as in a new session.
  const synced = page.waitForRequest((request) => request.url().endsWith("/api/stripe/sync") && request.postData() === JSON.stringify({ reason: "session" }), { timeout: 60_000 });
  await menu.getByRole("button", { name: SURE }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard/onboarding", { timeout: 60_000 });
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await synced;
  expect(await page.evaluate((keys) => keys.filter((key) => localStorage.getItem(key) || sessionStorage.getItem(key)), KEYS)).toEqual([]);
  expect(await rows()).toEqual({ plan: "free", subscriptions: [], customers: [], exams: 1, onboarding: "pending" });
  expect(((await stripe.customers.retrieve(first.customer)) as { deleted?: boolean }).deleted).toBe(true);

  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Sweep");
  await fromProfile(page);
  await page.getByRole("button", { name: "Wybierz Pro miesięcznie" }).click();
  await payWith(page, "4242424242424242");
  await expect(page.getByText("Płatność przyjęta. Masz plan Pro.")).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: "Przejdź do panelu" }).click();
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  const after = await rows();
  expect(after).toMatchObject({ plan: "pro", subscriptions: [{ status: "active", plan: "pro", period: "monthly" }], exams: 1, onboarding: "done" });
  const [customer] = after.customers!;
  expect(after.customers).toHaveLength(1);
  expect((await stripe.subscriptions.list({ customer, status: "all" })).data).toHaveLength(1);
});

/** From the profile step to the plans, as a student goes. */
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
