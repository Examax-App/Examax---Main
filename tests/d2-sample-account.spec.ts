import type { BrowserContext, Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";
import { devClient, devStudentEnv } from "@/scripts/cke/env";

/*
 * Brief D2 (9 Dec 2026): the sample account. From the dev panel's "Dane", one click opens the dashboard as one fixed
 * account on examax-dev (an ordinary one, 23 Dec 2026) with no sign-in, and one click closes it again; development and localhost only. Signed out here (no dev
 * cookie from the fixture), chromium. A real Main session under the sample is the director's browser check.
 * D2_SHOTS=<dir> saves the Dane menu on "/" and on /dashboard with the sample open (D2_THEME=dark for the dark set).
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard") || !devStudentEnv(), "the dev student on the local dev server");
test.use({ devStudent: false, viewport: { width: 1440, height: 900 } });

const KEY = "examax:dashboard:v1";
const SAMPLE = { id: "5a3b1e00-0000-4000-8000-000000000001", email: "sample-student@examax.test" };
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;

// These open the dashboard, so the sample's onboarding counts as finished meanwhile; afterwards it is as it was.
let before: { onboarding_state: string; active_exam_profile_id: string | null } | null = null;
let added: string | null = null;
test.beforeAll(async ({ playwright, baseURL }) => {
  // The first entry makes the account.
  const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: "examax-dev-student=1; examax-dev-as=sample", origin: new URL(baseURL!).origin } });
  const session = await request.get("/api/dashboard/session", { timeout: 60_000 });
  expect(await session.json()).toEqual({ userId: SAMPLE.id });
  await request.dispose();
  const { data, error } = await db().from("profiles").select("onboarding_state, active_exam_profile_id").eq("id", SAMPLE.id).single();
  if (error) throw new Error(error.message);
  before = data as typeof before;
  if (!before!.active_exam_profile_id) {
    const exam = await db().from("exam_profiles").insert({ user_id: SAMPLE.id, subjects: ["math", "polish", "english"], exam_kind: "e8", level: "basic", exam_date: "2027-05-11", pace: 5, confidence: 3 }).select("id").single();
    if (exam.error) throw new Error(exam.error.message);
    added = exam.data.id as string;
  }
  await db().from("profiles").update({ onboarding_state: "done", ...(added ? { active_exam_profile_id: added } : {}) }).eq("id", SAMPLE.id);
});
test.afterAll(async () => {
  if (before) await db().from("profiles").update(before).eq("id", SAMPLE.id);
  if (added) await db().from("exam_profiles").delete().eq("id", added);
});
const theme = process.env.D2_THEME === "dark" ? "dark" : "light";

test.beforeEach(async ({ browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  test.setTimeout(120_000);
});

/** The dev toolbar's "Dane" pill, opened. The toolbar mounts after the page; a hidden one is shown (⌥⇧D). */
async function openDane(page: Page) {
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  const shown = await pill.waitFor({ timeout: 15_000 }).then(() => true, () => false);
  if (!shown) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  return page.getByRole("dialog", { name: "Dane podglądu panelu" });
}

async function shot(page: Page, name: string) {
  if (!process.env.D2_SHOTS) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${process.env.D2_SHOTS}/${name}-${theme}.png` });
}

const devCookies = async (context: BrowserContext) => (await context.cookies()).filter((cookie) => cookie.name === "examax-dev-student" || cookie.name === "examax-dev-as");

/** Opens the sample from "/" and waits for its dashboard. */
async function openSample(page: Page) {
  await page.goto("/");
  const menu = await openDane(page);
  // Outside the dashboard, the sample account is its only row.
  await expect(menu.getByRole("button")).toHaveCount(1);
  await expect(menu.getByRole("button", { name: "Otwórz konto przykładowe" })).toBeVisible();
  if (theme === "dark") await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "dane-on-home");
  const document = page.waitForResponse((response) => new URL(response.url()).pathname === "/dashboard" && response.request().resourceType() === "document");
  await menu.getByRole("button", { name: "Otwórz konto przykładowe" }).click();
  expect((await document).status()).toBe(200);
  await page.waitForURL((url) => url.pathname === "/dashboard");
  await expect(page.getByRole("button", { name: "Twoje konto" })).toBeVisible({ timeout: 60_000 });
}

/** Closes it from Dane, inside the dashboard. */
async function closeSample(page: Page) {
  const menu = await openDane(page);
  await menu.getByRole("button", { name: "Zamknij konto przykładowe" }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
}

/** "/" again, the cookies gone, and a typed /dashboard is the site's 404. */
async function expectClosed(page: Page, context: BrowserContext) {
  expect(new URL(page.url()).pathname).toBe("/");
  expect(await devCookies(context)).toEqual([]);
  const response = await page.goto("/dashboard");
  expect(response?.status()).toBe(404);
}

test("opens from '/' as the sample account on its own rows, the sample history one click further, and closes back to a signed-out '/'", async ({ page, context }) => {
  await openSample(page);
  // Its reserved test address in the account menu, and no sample history yet.
  await page.getByRole("button", { name: "Twoje konto" }).click();
  await expect(page.getByText(SAMPLE.email, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  const sample = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length ?? 0, KEY);
  expect(await sample()).toBe(0);
  expect((await devCookies(context)).map((cookie) => [cookie.name, cookie.value, cookie.httpOnly])).toEqual(expect.arrayContaining([["examax-dev-student", "1", false], ["examax-dev-as", "sample", false]]));

  // Inside the dashboard: the close row on top, the line under the header, and the usual rows.
  const menu = await openDane(page);
  await expect(menu.getByText("Konto przykładowe", { exact: true })).toBeVisible();
  await expect(menu.getByRole("button").first()).toHaveText("Zamknij konto przykładowe");
  if (theme === "dark") await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "dark"));
  await shot(page, "dane-in-dashboard-sample");
  await menu.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await expect.poll(sample).toBeGreaterThan(0);

  await closeSample(page);
  await expectClosed(page, context);
});

test("another account's local copy is byte-identical after the sample opens and closes", async ({ page }) => {
  await page.goto("/");
  const owner = "00000000-0000-4000-8000-0000000000d2";
  const copy = JSON.stringify({ onboarding: "done", plan: "pro", profile: { firstName: "Właściciel", lastName: "" }, practices: [{ id: "pr_owner", title: "Moje" }] });
  await page.evaluate(({ key, owner, copy }) => {
    localStorage.setItem(`${key}:${owner}`, copy);
    localStorage.setItem("examax:dashboard:owner", owner);
  }, { key: KEY, owner, copy });

  await openSample(page);
  await closeSample(page);
  expect(await page.evaluate(({ key, owner }) => localStorage.getItem(`${key}:${owner}`), { key: KEY, owner })).toBe(copy);
  // The sample's own copy is gone, so no account adopts it later.
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
});

test("'Wyloguj się' while the sample is open closes it, with no error notice", async ({ page, context }) => {
  await openSample(page);
  await page.getByRole("button", { name: "Twoje konto" }).click();
  await page.getByRole("button", { name: "Wyloguj się" }).click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 30_000 });
  await expect(page.getByText("Narzędzie deweloperskie: konto testowe zostaje zalogowane.")).toHaveCount(0);
  await expectClosed(page, context);
});

test("the route: a cross-origin open is refused, and a host other than localhost is a 404", async ({ request, baseURL }) => {
  const foreign = await request.post("/api/dev/sample-account", { headers: { origin: "https://examax.test" } });
  expect(foreign.status()).toBe(403);
  expect(foreign.headers()["set-cookie"]).toBeUndefined();
  const elsewhere = await request.post("/api/dev/sample-account", { headers: { host: "examax.test", origin: "http://examax.test" } });
  expect(elsewhere.status()).toBe(404);
  // Same origin: opens (204) and closes (204).
  const origin = new URL(baseURL!).origin;
  expect((await request.post("/api/dev/sample-account", { headers: { origin } })).status()).toBe(204);
  expect((await request.delete("/api/dev/sample-account", { headers: { origin } })).status()).toBe(204);
});
