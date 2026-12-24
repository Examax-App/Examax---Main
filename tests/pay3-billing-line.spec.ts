import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * PAY3 items 5 and 6 (16 Dec 2026), on Subskrypcja:
 * 5. A failed subscription read (a 429, a 503) is tried again twice; still failing, a paid plan shows the error line with
 *    its button (23 Dec 2026): never a "Następna płatność" made up from this device's month, never silence.
 * 6. One page load costs one /api/stripe/current-plan call: the page's read and the sidebar's share it.
 * The plan itself is mocked (/me?parts=ai, as billing-plan-read.spec.ts does), and so are the subscription read and the
 * Stripe sync, so nothing here touches Stripe or a stored subscription. /dashboard only runs on the local dev server.
 */
test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const PLAN_READ = "**/api/dashboard/me?parts=ai";
const BILLING_READ = "**/api/stripe/current-plan";
const STRIPE_SYNC = "**/api/stripe/sync";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done" })));
  await page.route(PLAN_READ, (route) => route.fulfill({ json: { plan: "pro", ai: null } }));
  await page.route(STRIPE_SYNC, (route) => route.fulfill({ json: { result: "no-customer" } }));
});

const ERROR = "Nie udało się wczytać.";
const RENEWS = "Następna płatność: 15 stycznia 2027.";
const ACTIVE = { plan: "pro", status: "active", periodEnd: new Date(Date.UTC(2027, 0, 15, 12)).toISOString(), cancelAtPeriodEnd: false, next: null };
const planBlock = (page: import("@playwright/test").Page) => page.getByRole("region", { name: /^Plan / });

test("a subscription read that fails once: the date appears by itself", async ({ page }) => {
  let calls = 0;
  await page.route(BILLING_READ, (route) => (++calls === 1 ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: ACTIVE })));
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByText(RENEWS)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(ERROR)).toHaveCount(0);
  expect(calls).toBe(2);
});

for (const status of [503, 429])
  test(`a subscription read that keeps failing (${status}): the error line, no invented date, and the button brings it`, async ({ page }) => {
    let failing = true;
    let calls = 0;
    await page.route(BILLING_READ, (route) => {
      calls += 1;
      return failing ? route.fulfill({ status, json: {} }) : route.fulfill({ json: ACTIVE });
    });
    await page.goto("/dashboard/settings/billing");
    await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 30_000 });
    const line = planBlock(page).getByRole("alert").filter({ hasText: ERROR });
    await expect(line).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/Następna płatność/)).toHaveCount(0);
    // Tried again twice for each reader at most, never in a loop.
    await page.waitForTimeout(6_000);
    const settled = calls;
    await page.waitForTimeout(5_000);
    expect(calls).toBe(settled);
    failing = false;
    await line.getByRole("button", { name: "Spróbuj ponownie" }).click();
    await expect(page.getByText(RENEWS)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(ERROR)).toHaveCount(0);
  });

test("on Free a failed subscription read says nothing", async ({ page }) => {
  await page.route(PLAN_READ, (route) => route.fulfill({ json: { plan: "free", ai: null } }));
  await page.route(BILLING_READ, (route) => route.fulfill({ status: 503, json: {} }));
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByText("Bezpłatny, bez karty płatniczej.")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(6_000);
  await expect(planBlock(page).getByText(ERROR)).toHaveCount(0);
});

test("no subscription to tell of (signed out, or nothing in Stripe) is no error", async ({ page }) => {
  let calls = 0;
  await page.route(BILLING_READ, (route) => {
    calls += 1;
    return route.fulfill({ json: { plan: null } });
  });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(6_000);
  await expect(planBlock(page).getByText(ERROR)).toHaveCount(0);
  expect(calls).toBe(1);
});

test("a read that answers shows the real date; the page and the sidebar share one call", async ({ page }) => {
  const periodEnd = new Date(Date.UTC(2027, 0, 15, 12)).toISOString();
  let calls = 0;
  await page.route(BILLING_READ, (route) => {
    calls += 1;
    return route.fulfill({ json: { plan: "pro", status: "active", periodEnd, cancelAtPeriodEnd: false, next: null } });
  });
  await page.goto("/dashboard/settings/billing");
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Następna płatność: 15 stycznia 2027.")).toBeVisible();
  // Let any late reader start (the sidebar's panel, a focus), then count.
  await page.waitForTimeout(1_500);
  expect(calls).toBe(1);
});

test("Wznów reads the subscription again at once: the cancellation goes and the next payment shows", async ({ page }) => {
  let ending = true;
  let asked: unknown = null;
  await page.route(BILLING_READ, (route) => route.fulfill({ json: { ...ACTIVE, cancelAtPeriodEnd: ending } }));
  await page.route("**/api/stripe/change-plan", (route) => {
    asked = route.request().postDataJSON();
    ending = false;
    return route.fulfill({ json: { status: "done" } });
  });
  await page.goto("/dashboard/settings/billing");
  const block = planBlock(page);
  await expect(block.getByText("Subskrypcja anulowana. Plan Pro działa do 15 stycznia 2027, bez kolejnych opłat.")).toBeVisible({ timeout: 30_000 });
  await block.getByRole("button", { name: "Wznów" }).click();
  await expect(page.getByText(RENEWS)).toBeVisible({ timeout: 15_000 });
  await expect(block.getByText(/Subskrypcja anulowana/)).toHaveCount(0);
  expect(asked).toMatchObject({ target: "keep", confirm: { amount: 0 } });
});

/** The dashboard loaded once after the browser left for the portal `ago` ms before; the reasons Stripe was asked for. */
async function asksAfterPortal(page: import("@playwright/test").Page, ago: number) {
  const asked: string[] = [];
  await page.route(BILLING_READ, (route) => route.fulfill({ json: ACTIVE }));
  await page.route(STRIPE_SYNC, (route) => {
    asked.push((route.request().postDataJSON() as { reason: string }).reason);
    return route.fulfill({ json: { result: "synced", change: null } });
  });
  const load = async () => {
    await page.goto("/dashboard/settings/billing");
    await expect(page.getByText(RENEWS)).toBeVisible({ timeout: 30_000 });
  };
  await load();
  await page.evaluate((at) => localStorage.setItem("examax:portal-opened", JSON.stringify({ at, reads: [] })), Date.now() - ago);
  asked.length = 0;
  return { asked, load };
}

test("after the portal every page load asks Stripe, but never uses up the route's limit", async ({ page }) => {
  test.setTimeout(120_000);
  const { asked, load } = await asksAfterPortal(page, 60_000);
  for (let visit = 0; visit < 14; visit++) await load();
  expect(asked).toEqual(Array(12).fill("return"));
});

test("an hour after the portal the next page load asks once more, then no more", async ({ page }) => {
  const { asked, load } = await asksAfterPortal(page, 61 * 60_000);
  for (let visit = 0; visit < 3; visit++) await load();
  expect(asked).toEqual(["return"]);
});
