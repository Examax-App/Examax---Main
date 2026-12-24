import { existsSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import Stripe from "stripe";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * The onboarding's answers always reach the account (23 Dec 2026): after the dev panel's sample history, with a second
 * tab whose copy says "done", and never "saved" while /api/dashboard/me answers 503. A paid pick never goes on without Checkout. Each one at the Free finish and
 * before a payment (Checkout is opened, nothing is paid; paying is pay7's). The sweep student only, on examax-dev and
 * the Stripe sandbox. Opt-in: PAY=1.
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

async function sweepCustomers() {
  const [linked, byEmail] = await Promise.all([stripe.customers.search({ query: `metadata['supabase_user_id']:'${sweepId}'` }), stripe.customers.list({ email: sweepStudentEnv()!.email, limit: 20 })]);
  return [...new Set([...linked.data, ...byEmail.data].map((customer) => customer.id))];
}

/** Free, onboarding pending, no billing rows and no Stripe customer. By the sweep student's id only. */
async function reset() {
  for (const id of await sweepCustomers()) await stripe.customers.del(id).catch(() => undefined);
  const client = db();
  for (const table of ["subscriptions", "billing_customers", "user_topic_prefs"]) await client.from(table).delete().eq("user_id", sweepId);
  const { data: photos } = await client.storage.from("avatars").list(sweepId);
  if (photos?.length) await client.storage.from("avatars").remove(photos.map((photo) => `${sweepId}/${photo.name}`));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, avatar_path: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", appearance: "light" }).eq("user_id", sweepId);
}

async function rows() {
  const client = db();
  const [plan, customers, exams, profile] = await Promise.all([
    client.from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle(),
    client.from("billing_customers").select("stripe_customer_id").eq("user_id", sweepId),
    client.from("exam_profiles").select("exam_kind").eq("user_id", sweepId),
    client.from("profiles").select("onboarding_state, first_name, last_name, avatar_path").eq("id", sweepId).maybeSingle(),
  ]);
  return { plan: plan.data?.plan, customers: customers.data ?? [], exams: exams.data ?? [], onboarding: profile.data?.onboarding_state, firstName: profile.data?.first_name, lastName: profile.data?.last_name, photo: Boolean(profile.data?.avatar_path) };
}
/** Everything answered in `toPlanStep`, once. */
const ANSWERED = { firstName: "Sweep", lastName: "Nowak", photo: true, exams: [{ exam_kind: "e8" }] };

test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  expect(sweepId).toMatch(/^[0-9a-f-]{36}$/);
});

test.beforeEach(async ({ context, browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one sweep student, one browser");
  test.setTimeout(300_000);
  await reset();
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

const SAVE_FAILED = "Nie udało się zapisać odpowiedzi. Spróbuj ponownie.";
const sidebar = (page: Page) => page.getByRole("button", { name: "Twoje konto" });
const planStep = (page: Page) => page.getByRole("heading", { name: "Wybierz swój plan" });
const toPanel = (page: Page) => page.getByRole("button", { name: "Przejdź do panelu" });
const pickPro = (page: Page) => page.getByRole("button", { name: "Wybierz Pro miesięcznie" }).click();

/** From the welcome to the plan step. */
async function toPlanStep(page: Page) {
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Sweep");
  await page.getByLabel("Nazwisko").fill("Nowak");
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
  await expect(planStep(page)).toBeVisible();
}

/* ── The two ways out of the plan step ───────────────────────────────────── */

/** Free, then the panel: Start with its sidebar, there after a reload too, and the account says "done". */
async function endsOnStart(page: Page) {
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await toPanel(page).click({ timeout: 60_000 });
  await staysOnStart(page);
}
async function staysOnStart(page: Page) {
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  expect(await rows()).toMatchObject({ plan: "free", onboarding: "done", ...ANSWERED });
  await expect(sidebar(page)).toBeVisible({ timeout: 60_000 });
  await page.reload();
  await expect(sidebar(page)).toBeVisible({ timeout: 60_000 });
  // Long enough for a late send back to the onboarding.
  await page.waitForTimeout(5_000);
  await expect(sidebar(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/dashboard");
}

/** Pro: Stripe opens only with every answer on the account, the onboarding still pending. */
async function opensCheckout(page: Page) {
  await pickPro(page);
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 60_000, waitUntil: "commit" });
  expect(await rows()).toMatchObject({ plan: "free", onboarding: "pending", ...ANSWERED });
}

const WAYS = [
  ["Free", endsOnStart],
  ["before a payment", opensCheckout],
] as const;

/* ── After the sample history (the user's own case) ──────────────────────── */

/** The "Dane" menu; the toolbar mounts after the page, and a hidden one is shown (⌥⇧D). */
async function openDane(page: Page) {
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  if (!(await pill.waitFor({ timeout: 15_000 }).then(() => true, () => false))) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  return page.getByRole("dialog", { name: "Dane podglądu panelu" });
}
/** The sync's switch and the copy no student owns, which the sample lives in. */
const preview = (page: Page) => page.evaluate(() => ({ off: localStorage.getItem("examax:dashboard:sync") === "off", sample: localStorage.getItem("examax:dashboard:v1") !== null }));

for (const [name, leaves] of WAYS)
  test(`sample history, then the onboarding, ${name}: the answers are on the account`, async ({ page }) => {
    // A finished account, as the sample can't be loaded over a pending one. Its old exam profile takes the new answers.
    const { data, error } = await db().from("exam_profiles").insert({ user_id: sweepId, subjects: ["math", "polish", "english"], exam_kind: "matura", level: "basic", exam_date: "2027-05-05", pace: 5, confidence: 3 }).select("id").single();
    if (error) throw new Error(error.message);
    await db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: data.id }).eq("id", sweepId);
    await db().from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId);
    await page.goto("/dashboard");
    await expect(sidebar(page)).toBeVisible({ timeout: 60_000 });
    await (await openDane(page)).getByRole("button", { name: "Wczytaj przykładową historię" }).click();
    await expect.poll(() => preview(page)).toEqual({ off: true, sample: true });

    const menu = await openDane(page);
    await menu.getByRole("button", { name: "Zacznij od nowa (onboarding)" }).click();
    await menu.getByRole("button", { name: "Na pewno? Kliknij ponownie" }).click();
    await page.waitForURL((url) => url.pathname === "/dashboard/onboarding", { timeout: 60_000 });
    // On the server's rows, and the sample is gone.
    await expect.poll(() => preview(page).catch(() => null), { timeout: 60_000 }).toEqual({ off: false, sample: false });
    await toPlanStep(page);
    await leaves(page);
  });

/* ── A second tab holding "done" ─────────────────────────────────────────── */

for (const [name, leaves] of WAYS)
  test(`a second tab holding "done", ${name}: the answers are on the account`, async ({ page, context }) => {
    await page.goto("/dashboard/onboarding");
    await toPlanStep(page);
    const second = await context.newPage();
    await second.goto("/robots.txt");
    // The storage event carries it into the first tab.
    const written = await second.evaluate((key) => {
      const copy = localStorage.getItem(key);
      if (!copy) return null;
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(copy), onboarding: "done" }));
      return JSON.parse(localStorage.getItem(key)!).onboarding as string;
    }, `examax:dashboard:v1:${sweepId}`);
    expect(written).toBe("done");
    await page.bringToFront();
    await page.waitForTimeout(500);
    expect((await rows()).onboarding).toBe("pending");
    await leaves(page);
  });

/* ── /api/dashboard/me answering 503 ─────────────────────────────────────── */

/** From the call on, every save is answered 503 until `mend`. `answered` counts them. */
async function savesFail(page: Page) {
  const state = { failing: true, answered: 0 };
  await page.route("**/api/dashboard/me", (route) => {
    if (!state.failing || route.request().method() !== "POST") return route.continue();
    state.answered += 1;
    return route.fulfill({ status: 503, json: {} });
  });
  return { answered: () => state.answered, mend: () => void (state.failing = false) };
}
/** Every address the page itself goes to from now on. */
function visits(page: Page) {
  const seen: string[] = [];
  page.on("framenavigated", (frame) => frame === page.mainFrame() && seen.push(new URL(frame.url()).pathname));
  return seen;
}

test("503 at the finish, Free: the save-failed line and no navigation; mended, the next press ends on Start", async ({ page }) => {
  await page.goto("/dashboard/onboarding");
  await toPlanStep(page);
  const saves = await savesFail(page);
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await expect(toPanel(page)).toBeVisible({ timeout: 60_000 });
  const seen = visits(page);
  const before = saves.answered();
  await toPanel(page).click();
  // A busy server is asked again for 30 s before the line.
  const line = page.getByRole("alert").filter({ hasText: SAVE_FAILED });
  await expect(line).toBeVisible({ timeout: 45_000 });
  expect(saves.answered()).toBeGreaterThan(before);
  await expect(toPanel(page)).toBeEnabled();
  await page.waitForTimeout(3_000);
  expect(seen).toEqual([]);
  expect(new URL(page.url()).pathname).toBe("/dashboard/onboarding");
  expect(await rows()).toMatchObject({ onboarding: "pending", exams: [] });
  saves.mend();
  await toPanel(page).click();
  await staysOnStart(page);
});

test("Checkout can't be opened (404): the line, still on the plan step, Free still works and the summary says Free", async ({ page }) => {
  await page.route("**/api/stripe/create-checkout-session", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/dashboard/onboarding");
  await toPlanStep(page);
  const seen = visits(page);
  await pickPro(page);
  await expect(page.getByText("Nie udało się otworzyć płatności. Spróbuj ponownie.")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3_000);
  expect(seen).toEqual([]);
  await expect(planStep(page)).toBeVisible();
  expect(await rows()).toMatchObject({ plan: "free", onboarding: "pending" });
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await expect(toPanel(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Pro, miesięcznie/)).toHaveCount(0);
  await toPanel(page).click();
  await staysOnStart(page);
});

test("503 before a payment: the save-failed line, no Checkout; mended, the next press opens it", async ({ page }) => {
  let checkouts = 0;
  page.on("request", (request) => void (request.url().endsWith("/api/stripe/create-checkout-session") && (checkouts += 1)));
  await page.goto("/dashboard/onboarding");
  await toPlanStep(page);
  const saves = await savesFail(page);
  const seen = visits(page);
  await pickPro(page);
  await expect(page.getByText(SAVE_FAILED)).toBeVisible({ timeout: 30_000 });
  expect(saves.answered()).toBeGreaterThan(0);
  await page.waitForTimeout(3_000);
  expect(checkouts).toBe(0);
  expect(seen).toEqual([]);
  await expect(planStep(page)).toBeVisible();
  expect(await rows()).toMatchObject({ onboarding: "pending", exams: [], customers: [] });
  saves.mend();
  await opensCheckout(page);
  expect(checkouts).toBe(1);
});
