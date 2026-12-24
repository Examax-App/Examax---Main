import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { lookShots } from "./shots";

/*
 * SWITCH (18 Dec 2026): Symulacje's exam switcher slides at once and is never drawn again; only what is below it loads.
 * The dev student, whose papers are read from the dev routes; nothing is written.
 */

test.skip(Boolean(process.env.E2E_BASE_URL), "/dashboard only runs on the local dev server");
test.use({ viewport: { width: 1440, height: 900 } });

const papers = /\/api\/dashboard\/papers\?/;
const group = (page: Page) => page.getByRole("radiogroup", { name: "Egzamin" });
const option = (page: Page, name: "Matura" | "Ósmoklasisty") => group(page).getByRole("radio", { name });
const loading = (page: Page) => page.getByRole("list", { name: "Wczytywanie arkuszy" });
const cards = (page: Page) => page.locator("main ul.grid > li h3");
const top = (page: Page) => page.locator("main").evaluate((main) => [...main.querySelectorAll('[role="radiogroup"], #desk, [role="tablist"]')].map((node) => Math.round(node.getBoundingClientRect().top)));
const mark = (page: Page) => group(page).evaluate((node) => void ((node as HTMLElement & { kept?: boolean }).kept = true));
const kept = (page: Page) => group(page).evaluate((node) => Boolean((node as HTMLElement & { kept?: boolean }).kept));

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "checked once");
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    if (!localStorage.getItem("examax:dashboard:v1")) localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done" }));
  });
});

/** Reads of one exam held until `release`; only the E8's, or every one. */
async function hold(page: Page, which: RegExp) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(papers, async (route) => {
    if (which.test(route.request().url())) await gate;
    await route.continue();
  });
  return () => release();
}

for (const cached of [false, true]) {
  test(`${cached ? "a first exam from the cache" : "a cold landing"}: the switcher stays, the skeleton is below it`, async ({ page }) => {
    const release = await hold(page, /exam=e8/);
    await page.goto("/dashboard/simulations");
    await option(page, "Matura").click({ timeout: 60_000 });
    await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
    if (cached) {
      // Away and back inside the app: the Matura's papers now come from the visit's cache.
      await page.getByRole("link", { name: "Trening", exact: true }).first().click();
      await page.waitForURL(/\/dashboard\/training/);
      await page.getByRole("link", { name: "Symulacje", exact: true }).first().click();
      await page.waitForURL(/\/dashboard\/simulations/);
      await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
    }
    await mark(page);
    const before = await top(page);
    await option(page, "Ósmoklasisty").click();
    await expect(option(page, "Ósmoklasisty")).toHaveAttribute("aria-checked", "true");
    await expect(loading(page)).toBeVisible();
    expect(await kept(page)).toBe(true);
    // Never the Matura's papers under the other choice.
    await expect(cards(page)).toHaveCount(0);
    expect(await top(page)).toEqual(before);
    if (!cached) await lookShots(page, "switch-loading");
    release();
    await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
    await expect(loading(page)).toHaveCount(0);
    expect(await kept(page)).toBe(true);
    expect(await top(page)).toEqual(before);
    if (!cached) await lookShots(page, "switch-ready");
  });
}

test("read ahead: the first switch is instant, and the other exam is read once", async ({ page }) => {
  const reads: string[] = [];
  page.on("request", (request) => papers.test(request.url()) && reads.push(new URL(request.url()).searchParams.get("exam")!));
  await page.goto("/dashboard/simulations");
  await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => reads.length, { timeout: 30_000 }).toBeGreaterThan(1);
  await page.waitForLoadState("networkidle");
  const other = (await option(page, "Matura").getAttribute("aria-checked")) === "true" ? "Ósmoklasisty" : "Matura";
  // Any skeleton at all would be caught here.
  await page.evaluate(() => {
    const seen = window as unknown as { skeletons: number };
    seen.skeletons = 0;
    new MutationObserver(() => (seen.skeletons += document.querySelectorAll('[aria-label="Wczytywanie arkuszy"]').length)).observe(document.body, { childList: true, subtree: true });
  });
  await option(page, other).click();
  await expect(cards(page).filter({ hasText: other === "Matura" ? "Matura" : /ósmoklasisty/i }).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { skeletons: number }).skeletons)).toBe(0);
  expect([...reads].sort()).toEqual(["e8", "matura"]);
});

test("five quick clicks end on the last choice", async ({ page }) => {
  const release = await hold(page, /exam=e8/);
  await page.goto("/dashboard/simulations");
  await option(page, "Matura").click({ timeout: 60_000 });
  await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
  await mark(page);
  for (const name of ["Ósmoklasisty", "Matura", "Ósmoklasisty", "Matura", "Ósmoklasisty"] as const) await option(page, name).click();
  release();
  await expect(option(page, "Ósmoklasisty")).toHaveAttribute("aria-checked", "true");
  await expect(cards(page).first()).toContainText(/ósmoklasisty/i, { timeout: 60_000 });
  expect(await kept(page)).toBe(true);
});

test("a failed read shows the line below, and the switcher still works", async ({ page }) => {
  await page.route(papers, (route) => (/exam=e8/.test(route.request().url()) ? route.fulfill({ status: 500, json: {} }) : route.continue()));
  await page.goto("/dashboard/simulations");
  await option(page, "Matura").click({ timeout: 60_000 }).catch(() => undefined);
  await expect(cards(page).first()).toBeVisible({ timeout: 60_000 });
  await option(page, "Ósmoklasisty").click();
  await expect(page.getByText("Nie udało się wczytać.")).toBeVisible({ timeout: 30_000 });
  await option(page, "Matura").click();
  await expect(cards(page).first()).toBeVisible();
});
