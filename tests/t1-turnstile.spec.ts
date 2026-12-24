import { mkdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * T1 (14 Dec 2026): the Cloudflare check in the account dialogs looks like part of the app: dark in the dashboard's
 * dark theme, Cloudflare's normal 300 × 65 widget in the fields' frame, not a full-width white box.
 *
 * The interactive state is forced in the browser only: the render call gets Cloudflare's test site key that always asks
 * for a click (3x00000000000000000000FF), never an env file. The checkbox is never pressed, so no password changes.
 * T1_SHOTS=<dir> saves "Zmień hasło" with the checkbox, light and dark, 1440 and 390, plus the login page in light.
 */

const BASE = "http://localhost:3000";
const ACCOUNT = { email: "uczen@examax.test", pendingEmail: null, hasPassword: true, methods: ["email"], passkeys: [] };
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const INTERACTIVE_KEY = "3x00000000000000000000FF";

test.skip(Boolean(process.env.E2E_BASE_URL), "the local dev server");

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free", planKnown: true })));
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
});

/** Every Turnstile render in this page uses the always-interactive test key. */
async function forceInteractive(page: Page) {
  await page.addInitScript((key) => {
    // The script's load event, caught on the way down (before Turnstile.tsx's own onload renders the widget).
    document.addEventListener(
      "load",
      (event) => {
        const target = event.target as HTMLScriptElement;
        const api = (window as unknown as { turnstile?: { render: (container: HTMLElement, options: Record<string, unknown>) => string; __t1?: boolean } }).turnstile;
        if (target?.tagName !== "SCRIPT" || !target.src.includes("challenges.cloudflare.com") || !api || api.__t1) return;
        const render = api.render.bind(api);
        api.render = (container, options) => render(container, { ...options, sitekey: key });
        api.__t1 = true;
      },
      true,
    );
  }, INTERACTIVE_KEY);
}

const dir = () => {
  const path = process.env.T1_SHOTS;
  if (path) mkdirSync(path, { recursive: true });
  return path;
};

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`Zmień hasło: the interactive check, ${theme}, ${width}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await forceInteractive(page);
      // A real account as the page sees it (sec1-security-rows): an HttpOnly dev cookie and the account read answered.
      await page.context().clearCookies({ name: "examax-dev-student" });
      await page.context().addCookies([{ name: "examax-dev-student", value: "1", url: BASE, httpOnly: true }]);
      await page.route("**/api/dashboard/account", (route) => route.fulfill({ json: ACCOUNT, headers: { "Cache-Control": "no-store" } }));
      await page.goto("/dashboard/settings/security");
      const change = page.getByRole("button", { name: "Zmień hasło" });
      await expect(change).toBeEnabled({ timeout: 30_000 });
      // The theme before the dialog opens: the widget reads it when it is drawn.
      await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
      await change.click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Obecne hasło").fill("Stare-haslo-123!");
      await dialog.getByLabel("Nowe hasło").fill("Nowe-Haslo-T1-2026!");
      await dialog.getByRole("button", { name: "Zapisz hasło" }).click();
      // Cloudflare asks for the click: the framed 300 × 65 box takes its place in the form.
      // (Cloudflare's iframe sits in its closed shadow root, so the frame around it is what the test can see.)
      const frame = dialog.locator("div.h-\\[65px\\]");
      await expect(frame).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(3000);
      const box = await frame.boundingBox();
      expect(Math.round(box?.width ?? 0)).toBeLessThanOrEqual(300);
      expect(Math.round(box?.height ?? 0)).toBe(65);
      const path = dir();
      if (path) await dialog.screenshot({ path: `${path}/t1-change-password-${width}-${theme}.png` });
    });
  }
}

test.describe("signed out", () => {
  test.use({ devStudent: false });
  test("the login page's visible widget, light, as before", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login");
  const email = page.getByLabel(/e-mail/i).first();
  await email.fill("uczen@examax.test");
  await page.getByRole("button", { name: /Dalej|Kontynuuj/ }).first().click();
  await page.waitForTimeout(4000);
  const path = dir();
  if (path) await page.screenshot({ path: `${path}/t1-login-1440-light.png` });
});
});
