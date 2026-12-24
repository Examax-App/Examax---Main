import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * The MVP polish pass (docs/private/brief-2026-12-14-POL.md), the layout items with no spec of their own yet:
 *  9  the offline banner is one line at 390 ("Brak połączenia." there, the full line from sm up);
 *  21 at the end of the scroll, no control lies under the Korepetytor button, at 1440 × 900 and 390 × 844;
 *  22 Ulepsz plan: "Obecny plan" and "Przejdź na Max" are one height and one row;
 *  23 Subskrypcja: the three usage cards' icon, label and number line up at the top.
 *  17 Start's "Plan na dziś" at 390: the reason goes under the title (the option in the code).
 * On this browser's own copy; the plan read, the subscription read and the Stripe sync are mocked, so nothing is
 * written on examax-dev and Stripe isn't asked. Chromium only (geometry).
 */

test.skip(Boolean(process.env.E2E_BASE_URL), "/dashboard only runs on the local dev server");

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "geometry checked once");
  await page.addInitScript(() => {
    if (!localStorage.getItem("examax:dashboard:v1")) localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "pro", planKnown: true }));
  });
  await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ json: { plan: "pro", ai: null } }));
  await page.route("**/api/stripe/sync", (route) => route.fulfill({ json: { result: "no-customer" } }));
  await page.route("**/api/stripe/current-plan", (route) => route.fulfill({ json: { plan: "pro", status: "active", periodEnd: new Date(Date.now() + 20 * 86_400_000).toISOString(), cancelAtPeriodEnd: false, next: null } }));
});

const box = async (page: Page, locator: ReturnType<Page["locator"]>) => {
  const rect = await locator.boundingBox();
  expect(rect, "on screen").not.toBeNull();
  return rect!;
};

test("9. offline, the banner is one line at 390 and the full line at 1440", async ({ page, context }) => {
  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    await page.goto("/dashboard");
    await expect(page.getByRole("button", { name: "Otwórz Korepetytora AI" })).toBeVisible({ timeout: 60_000 });
    await context.setOffline(true);
    const line = page.getByText(size === PHONE ? "Brak połączenia." : "Jesteś offline. Zmiany zapiszą się, gdy wrócisz do sieci.", { exact: true });
    await expect(line).toBeVisible({ timeout: 10_000 });
    // One line of text-sm (leading-5): 20 px.
    expect((await box(page, line)).height).toBeLessThanOrEqual(21);
    await context.setOffline(false);
    await expect(line).toBeHidden({ timeout: 20_000 });
  }
});

const PAGES = ["/dashboard", "/dashboard/roadmap", "/dashboard/training", "/dashboard/simulations", "/dashboard/progress", "/dashboard/settings/billing", "/dashboard/settings/upgrade"];

for (const size of [DESKTOP, PHONE])
  test(`21. at the end of the scroll no control lies under the Korepetytor button (${size.width})`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize(size);
    // With the topic page the brief names (a maths topic every exam has).
    const pages = [...PAGES, `/dashboard/roadmap/topics/${encodeURIComponent("math.liczby.potegi-i-pierwiastki")}`];
    for (const path of pages) {
      await page.goto(path);
      const assistant = page.getByRole("button", { name: "Otwórz Korepetytora AI" });
      await expect(assistant).toBeVisible({ timeout: 60_000 });
      await expect(page.getByRole("status", { name: "Wczytywanie" })).toHaveCount(0, { timeout: 60_000 });
      await page.waitForTimeout(500);
      // The page's own scroller, wherever it is: every scrollable box to its end.
      // To the end, again until nothing moves: a list that is still loading grows the page after the first scroll.
      for (let settled = false, round = 0; !settled && round < 8; round++) {
        settled = await page.evaluate(() => {
          let moved = window.scrollY + window.innerHeight < document.documentElement.scrollHeight - 1;
          window.scrollTo(0, document.documentElement.scrollHeight);
          for (const element of document.querySelectorAll<HTMLElement>("*"))
            if (element.scrollHeight > element.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(element).overflowY)) {
              if (element.scrollTop + element.clientHeight < element.scrollHeight - 1) moved = true;
              element.scrollTop = element.scrollHeight;
            }
          return !moved;
        });
        await page.waitForTimeout(400);
      }
      const covered = await page.evaluate(() => {
        const button = document.querySelector<HTMLElement>('[aria-label="Otwórz Korepetytora AI"]')!;
        const b = button.getBoundingClientRect();
        const controls = document.querySelectorAll<HTMLElement>("main a[href], main button, main input, main select, main textarea, main [role=button], main [role=switch], main [role=tab]");
        return [...controls]
          .filter((control) => !button.contains(control) && control.checkVisibility())
          .filter((control) => {
            const r = control.getBoundingClientRect();
            return r.width > 0 && r.height > 0 && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top;
          })
          .map((control) => (control.getAttribute("aria-label") ?? control.textContent ?? control.tagName).trim().slice(0, 40));
      });
      expect(covered, path).toEqual([]);
    }
  });

test("22. Ulepsz plan: Obecny plan and Przejdź na Max are one height, on one row", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto("/dashboard/settings/upgrade");
  const current = page.getByRole("button", { name: "Obecny plan" });
  const upgrade = page.getByRole("button", { name: "Przejdź na Max" });
  await expect(upgrade).toBeVisible({ timeout: 60_000 });
  const [a, b] = [await box(page, current), await box(page, upgrade)];
  expect(a.height).toBe(b.height);
  expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(1);
});

test("23. Subskrypcja: the usage cards' icon, label and number line up at the top", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto("/dashboard/settings/billing");
  const cards = page.locator("main button[aria-pressed]");
  await expect(cards).toHaveCount(3, { timeout: 60_000 });
  const tops = await cards.evaluateAll((list) =>
    list.map((card) => [card.querySelector("svg"), card.children[1], card.children[2]].map((part) => Math.round(part!.getBoundingClientRect().top))),
  );
  for (const row of tops.slice(1)) expect(row).toEqual(tops[0]);
});

test("17. Start's Plan na dziś at 390: the reason sits under the title, which gets the row's width", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/dashboard");
  const row = page.locator("main li button").filter({ has: page.locator("[data-plan-meta]") }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  const title = row.locator("span.truncate").first();
  const meta = row.locator("[data-plan-meta]");
  const [t, m] = [await box(page, title), await box(page, meta)];
  expect(m.y).toBeGreaterThanOrEqual(t.y + t.height - 1);
  expect(await title.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});
