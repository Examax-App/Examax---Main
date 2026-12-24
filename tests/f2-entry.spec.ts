import { existsSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * F2 (6 Dec 2026): the entry path, dashboard side. The account's own address from the first paint (never the old demo
 * one), the onboarding's account control, an expired session inside the panel going to /login, the passkey popup in
 * place of the full-page step with one overlay at a time, Back after signing out, Free offered once, and the AI probe
 * only inside the panel as a plain answer. As the dev tool student (tests/fixtures.ts); its address is its reserved
 * test one.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");
test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "entry-path checks, once");
});

const KEY = "examax:dashboard:v1";
const DEMO = "ala.nowak";

/**
 * On a phone-sized viewport the dev tools' fixed bar (DevTools.tsx, z-[65]) covers the page's bottom controls and
 * intercepts their clicks. Test-only: it's hidden on every page load there; nothing in the product changes.
 */
async function hideDevToolsOnMobile(page: Page, isMobile: boolean) {
  if (!isMobile) return;
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const style = document.createElement("style");
      style.textContent = ".z-\\[65\\] { display: none !important; }";
      document.head.append(style);
    });
  });
}

const domHasDemo = (page: Page) => page.evaluate((demo) => document.documentElement.outerHTML.includes(demo), DEMO);

/** A new student through the onboarding to the reminders, the shortest way (the eighth-grade exam, the rest skipped), checking each step on the way. */
async function walkToReminders(page: Page, check?: () => Promise<void>) {
  await page.goto("/dashboard/onboarding");
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await check?.();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Jan");
  await page.getByLabel("Wiek").fill("14");
  await check?.();
  await page.getByRole("button", { name: "Dalej" }).click();
  await check?.();
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await page.getByRole("radio").first().click();
  await check?.();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("radio").first().click();
  await check?.();
  await page.getByRole("button", { name: "Dalej" }).click();
  await check?.();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await check?.();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await expect(page.getByRole("heading", { name: "Przypominać Ci o nauce?" })).toBeVisible();
  await check?.();
}

test.describe("the account's own address", () => {
  test("no demo address on any onboarding step, in the reminders card, the popup, the plan or Settings", async ({ page }) => {
    test.setTimeout(180_000);
    const check = async () => {
      expect(await domHasDemo(page), page.url()).toBe(false);
      // The line shows the account's real address (the dev student's reserved one here).
      await expect(page.getByText(/^Zalogowano jako/).first()).toContainText("@");
    };
    await walkToReminders(page, check);
    await page.getByRole("button", { name: "Może później" }).click();
    await expect(page.getByRole("dialog", { name: "Dodaj klucz dostępu" })).toBeVisible();
    await check();
    await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: "Może później" }).click();
    await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
    await check();
    await page.goto("/dashboard/settings");
    await expect(page.locator("main")).toBeVisible({ timeout: 60_000 });
    expect(await domHasDemo(page)).toBe(false);
  });

  test("a browser copy saved by an older build loses the demo address", async ({ page }) => {
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", profile: { firstName: "Ala", lastName: "Nowak", email: "ala.nowak@gmail.com" } }));
    }, KEY);
    await page.goto("/dashboard/settings");
    await expect(page.getByRole("heading", { name: "Ogólne" }).first()).toBeVisible({ timeout: 60_000 });
    expect(await domHasDemo(page)).toBe(false);
  });
});

test.describe("the onboarding's account control", () => {
  /** The full-page navigations the main frame makes from now on, by path. */
  function navigations(page: Page) {
    const seen: string[] = [];
    page.on("request", (request) => request.isNavigationRequest() && request.frame() === page.mainFrame() && seen.push(new URL(request.url()).pathname));
    return seen;
  }

  test("Wyloguj się: one navigation, to the landing page", async ({ page, isMobile }) => {
    test.setTimeout(120_000);
    await hideDevToolsOnMobile(page, isMobile);
    await page.goto("/dashboard/onboarding");
    await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
    const seen = navigations(page);
    await page.getByRole("button", { name: "Wyloguj się" }).first().click();
    await page.waitForURL((url) => url.pathname === "/", { timeout: 60_000 });
    expect(seen).toEqual(["/"]);
  });

  test("Zaloguj się na inne konto: signs out, then the login page, never back through the onboarding", async ({ page, isMobile }) => {
    test.setTimeout(120_000);
    await hideDevToolsOnMobile(page, isMobile);
    await page.goto("/dashboard/onboarding");
    await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
    const seen = navigations(page);
    await page.getByRole("button", { name: "Zaloguj się na inne konto" }).first().click();
    await page.waitForURL((url) => url.pathname === "/login", { timeout: 60_000 });
    await page.waitForLoadState("domcontentloaded");
    expect(seen.length).toBeLessThanOrEqual(2);
    expect(seen.some((path) => path.startsWith("/dashboard"))).toBe(false);
  });
});

test.describe("an expired session inside the panel", () => {
  test("a sidebar click with no session goes to /login?next, not the site's 404", async ({ page, context, isMobile }) => {
    test.setTimeout(120_000);
    await hideDevToolsOnMobile(page, isMobile);
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done" }));
    }, KEY);
    await page.goto("/dashboard");
    // Below 1024px the sidebar is a drawer behind the header's menu button: opened first, as a student would.
    if (isMobile) await page.getByRole("button", { name: "Otwórz menu" }).click({ timeout: 60_000 });
    const roadmap = page.locator('nav[aria-label="Panel Examax"] a[href="/dashboard/roadmap"]').filter({ visible: true }).first();
    await expect(roadmap).toBeVisible({ timeout: 60_000 });
    await context.clearCookies();
    await roadmap.click();
    await page.waitForURL(/\/login\?next=%2Fdashboard/, { timeout: 60_000 });
    await expect(page.getByRole("heading", { name: "404" })).toHaveCount(0);
  });

  test("a typed dashboard address with no session stays the site's 404", async ({ page, context }) => {
    await context.clearCookies();
    const response = await page.goto("/dashboard/roadmap");
    expect(response?.status()).toBe(404);
  });
});

test.describe("one overlay at a time", () => {
  test("a fresh Start: the passkey popup first, the tour only after it closes", async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done" }));
    }, KEY);
    await page.goto("/dashboard");
    const popup = page.getByRole("dialog", { name: "Dodaj klucz dostępu" });
    await expect(popup).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('[aria-labelledby="tour-title"]')).toHaveCount(0);
    await popup.getByRole("button", { name: "Może później" }).click();
    await expect(popup).toBeHidden();
    await expect(page.locator('[aria-labelledby="tour-title"]')).toBeVisible();
    await expect(page.getByRole("dialog", { name: "Dodaj klucz dostępu" })).toHaveCount(0);
  });

  test("right after the onboarding: the tour alone (the popup was offered in the onboarding)", async ({ page }) => {
    test.setTimeout(180_000);
    await walkToReminders(page);
    await page.getByRole("button", { name: "Może później" }).click();
    await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: "Może później" }).click();
    await page.getByRole("button", { name: "Zacznij za darmo" }).click();
    await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
    await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
    await expect(page.locator('[aria-labelledby="tour-title"]')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("dialog", { name: "Dodaj klucz dostępu" })).toHaveCount(0);
  });
});

test.describe("Back after signing out", () => {
  test("no dashboard content comes back", async ({ page, context }) => {
    test.setTimeout(120_000);
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done" }));
    }, KEY);
    await page.goto("/dashboard");
    await expect(page.locator('nav[aria-label="Panel Examax"]')).toBeVisible({ timeout: 60_000 });
    // Signed out (the dev student's sign-out leaves its cookie, so the cookies go here), then away to the landing page.
    await context.clearCookies();
    await page.goto("/");
    await page.goBack();
    await page.waitForLoadState("domcontentloaded");
    await expect(page.locator('nav[aria-label="Panel Examax"]')).toHaveCount(0, { timeout: 30_000 });
    expect(new URL(page.url()).pathname === "/" || (await page.getByRole("heading", { name: "404" }).count()) > 0).toBe(true);
  });
});

test.describe("plan step and console", () => {
  test("Free is offered exactly once on the plan step", async ({ page }) => {
    test.setTimeout(180_000);
    await walkToReminders(page);
    await page.getByRole("button", { name: "Może później" }).click();
    await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: "Może później" }).click();
    await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
    await expect(page.locator("main").getByRole("button", { name: /za darmo/i }).or(page.locator("main").getByRole("link", { name: /za darmo/i }))).toHaveCount(1);
  });

  test("the AI probe: never outside the panel, and no error answer inside it", async ({ page }) => {
    test.setTimeout(120_000);
    const probes: Array<{ path: string; status: number }> = [];
    page.on("response", (response) => response.url().includes("/api/dashboard/tutor") && probes.push({ path: new URL(page.url()).pathname, status: response.status() }));
    await page.goto("/login");
    await page.goto("/this-does-not-exist");
    await page.waitForTimeout(1500);
    expect(probes).toEqual([]);
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done" }));
    }, KEY);
    await page.goto("/dashboard");
    await expect(page.locator('nav[aria-label="Panel Examax"]')).toBeVisible({ timeout: 60_000 });
    await expect.poll(() => probes.length).toBeGreaterThan(0);
    expect(probes.every((probe) => probe.status < 400)).toBe(true);
  });
});

test.describe("the passkey popup follows the server", () => {
  // The browser reads the server's copy here (a fresh browser, nothing local), as on a new device.
  test.use({ serverSync: true });

  /** The server's snapshot with the prompt's state set, and every write answered here: the dev student's rows stay as they are. */
  async function serverSays(page: Page, passkey: "pending" | "done" | "fails", writes: unknown[] = []) {
    await page.route((url) => url.pathname === "/api/dashboard/me" && url.searchParams.get("parts") === "core", async (route) => {
      if (passkey === "fails") return route.fulfill({ status: 500, json: { code: "NETWORK" } });
      // Playwright's own fetch doesn't carry the browser's Sec-Fetch-Site; the route checks it (F3).
      const response = await route.fetch({ headers: { ...route.request().headers(), "sec-fetch-site": "same-origin" } });
      const body = await response.json();
      body.profile = { ...body.profile, onboarding: "done" };
      body.settings = { ...body.settings, tour_state: "done", passkey_prompt_state: passkey };
      await route.fulfill({ status: response.status(), json: body });
    });
    await page.route((url) => url.pathname === "/api/dashboard/me" && !url.search, (route) => {
      if (route.request().method() !== "POST") return route.continue();
      writes.push(...((route.request().postDataJSON() as { ops: unknown[] }).ops ?? []));
      return route.fulfill({ json: { results: [] } });
    });
  }

  const popup = (page: Page) => page.getByRole("dialog", { name: "Dodaj klucz dostępu" });

  test("dismissed on the server: no popup on Start or Settings in a fresh browser", async ({ page }) => {
    test.setTimeout(120_000);
    await serverSays(page, "done");
    for (const path of ["/dashboard/settings", "/dashboard"]) {
      await page.goto(path);
      await expect(page.locator('nav[aria-label="Panel Examax"]')).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(1500);
      await expect(popup(page), path).toHaveCount(0);
    }
  });

  test("pending on the server: never over Settings; on Start, and dismissing it is written to the server", async ({ page }) => {
    test.setTimeout(120_000);
    const writes: unknown[] = [];
    await serverSays(page, "pending", writes);
    await page.goto("/dashboard/settings");
    await expect(page.locator('nav[aria-label="Panel Examax"]')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    await expect(popup(page)).toHaveCount(0);
    await page.goto("/dashboard");
    await expect(popup(page)).toBeVisible({ timeout: 60_000 });
    await popup(page).getByRole("button", { name: "Może później" }).click();
    await expect.poll(() => writes, { timeout: 15_000 }).toContainEqual({ op: "settings", patch: expect.objectContaining({ passkey_prompt_state: "done" }) });
  });

  test("the server's copy can't be read: no popup, since the browser doesn't know", async ({ page }) => {
    test.setTimeout(120_000);
    await serverSays(page, "fails");
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ onboarding: "done", tour: "done" }));
    }, KEY);
    await page.goto("/dashboard");
    await expect(page.locator('nav[aria-label="Panel Examax"]')).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    await expect(popup(page)).toHaveCount(0);
  });
});
