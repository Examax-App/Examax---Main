import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * SEC1 (13 Dec 2026): Settings › Bezpieczeństwo shows its local preview (the inline current/new/repeat password form)
 * to the dev tool student only. A real account sees its rows disabled while /api/dashboard/account loads, and one line
 * if that read fails, never the preview.
 *
 * A real session, as the page sees it: the dev cookie is HttpOnly here, so the server still serves the dashboard but
 * the page can't read the cookie, exactly as for a signed-in account; the account route is answered by the test.
 * SEC1_SHOTS=<dir> saves the loading and failed states, light and dark, at 1440.
 */

const BASE = "http://localhost:3000";
const PATH = "/dashboard/settings/security";
const ACCOUNT = { email: "uczen@examax.test", pendingEmail: null, hasPassword: true, methods: ["email"], passkeys: [] };
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;

test.use({ viewport: { width: 1440, height: 900 } });
test.skip(Boolean(process.env.E2E_BASE_URL), "the local dev server");

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  // A student past the onboarding, so Settings opens (as a2-link does).
  await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free", planKnown: true })));
  // Records whether an inline current-password field ever existed on the page, however briefly.
  await page.addInitScript((css) => {
    const w = window as unknown as { __sawCurrentPassword?: boolean };
    w.__sawCurrentPassword = false;
    const look = () => {
      if (document.querySelector('input[autocomplete="current-password"]')) w.__sawCurrentPassword = true;
    };
    new MutationObserver(look).observe(document, { childList: true, subtree: true, attributes: true });
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
});

/** The dev cookie, unreadable by the page: what a real signed-in account looks like from the browser. */
async function asRealSession(page: Page) {
  await page.context().clearCookies({ name: "examax-dev-student" });
  await page.context().addCookies([{ name: "examax-dev-student", value: "1", url: BASE, httpOnly: true }]);
}

const sawPreview = (page: Page) => page.evaluate(() => (window as unknown as { __sawCurrentPassword?: boolean }).__sawCurrentPassword === true);

async function shots(page: Page, name: string) {
  const dir = process.env.SEC1_SHOTS;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/sec1-${name}-1440-${theme}.png` });
  }
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
}

test("a real account while its data loads: disabled rows, never the preview form", async ({ page }) => {
  await asRealSession(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/dashboard/account", async (route) => {
    await Promise.race([held, new Promise((resolve) => setTimeout(resolve, 3000))]);
    await route.fulfill({ json: ACCOUNT, headers: { "Cache-Control": "no-store" } });
  });
  await page.goto(PATH);
  const change = page.getByRole("button", { name: "Zmień hasło" });
  await expect(change).toBeVisible({ timeout: 30_000 });
  await expect(change).toBeDisabled();
  for (const name of ["Zmień", "Dodaj klucz", "Usuń konto"]) await expect(page.getByRole("button", { name, exact: true }).first()).toBeDisabled();
  await expect(page.locator('input[autocomplete="current-password"]')).toHaveCount(0);
  await shots(page, "loading");
  release();

  // The account arrives: the real rows, enabled; still no inline form.
  await expect(page.getByText(ACCOUNT.email).first()).toBeVisible({ timeout: 10_000 });
  await expect(change).toBeEnabled();
  await page.waitForTimeout(500);
  expect(await sawPreview(page)).toBe(false);
});

test("a real account whose read fails: one line, buttons disabled, never the preview form", async ({ page }) => {
  await asRealSession(page);
  await page.route("**/api/dashboard/account", (route) => route.fulfill({ status: 500, body: "" }));
  await page.goto(PATH);
  await expect(page.getByText("Nie udało się wczytać danych konta. Odśwież stronę.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: "Zmień hasło" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Usuń konto" })).toBeDisabled();
  await page.waitForTimeout(1000);
  expect(await sawPreview(page)).toBe(false);
  await shots(page, "failed");
});

test("the dev tool student still sees its preview", async ({ page }) => {
  await page.goto(PATH);
  const change = page.getByRole("button", { name: "Zmień hasło" });
  await expect(change).toBeEnabled({ timeout: 30_000 });
  await change.click();
  await expect(page.locator('input[autocomplete="current-password"]')).toBeVisible();
});
