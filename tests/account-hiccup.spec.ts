import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";
import { sweepTutor } from "./sweepTutor";

/*
 * "Nie udało się wczytać konta." only when the account really doesn't load (24 Dec 2026, the user): a short hiccup of the
 * first read is tried again behind the arrival screen; a refusal never is.
 */
sweepTutor();

const failure = (page: Page) => page.getByRole("heading", { name: "Nie udało się wczytać konta." });
const start = (page: Page) => page.getByRole("navigation").first();
const status = (code: number) => (route: Route) => route.fulfill({ status: code, contentType: "application/json", body: "{}" });
const lost = (route: Route) => route.abort("connectionreset");

/** The core read answered by `faults` in turn (the last one for good with `always`), then by the server. */
async function faulty(page: Page, faults: Array<(route: Route) => unknown>, always = false) {
  const seen = { reads: 0, broken: true };
  await page.route("**/api/dashboard/me?parts=core", (route) => {
    const fault = faults[always ? Math.min(seen.reads, faults.length - 1) : seen.reads];
    seen.reads++;
    return seen.broken && fault ? fault(route) : route.continue();
  });
  return seen;
}

for (const [name, faults] of [
  ["one 502", [status(502)]],
  ["a lost connection", [lost]],
  ["a 500, then a lost connection", [status(500), lost]],
] as const)
  test(`${name}: Start opens, no failure screen`, async ({ page }) => {
    const seen = await faulty(page, [...faults]);
    let shown = false;
    await page.exposeFunction("failed", () => (shown = true));
    await page.addInitScript(() => new MutationObserver(() => document.querySelector("[role=alert]") && (window as unknown as { failed(): void }).failed()).observe(document, { childList: true, subtree: true }));
    await page.goto("/dashboard");
    await expect(start(page)).toBeVisible({ timeout: 30_000 });
    expect(seen.reads).toBe(faults.length + 1);
    expect(shown).toBe(false);
  });

test("the server stays down: three reads, the screen, and its button once it works", async ({ page }) => {
  const seen = await faulty(page, [status(502)], true);
  await page.goto("/dashboard");
  await expect(failure(page)).toBeVisible({ timeout: 15_000 });
  expect(seen.reads).toBe(3);
  seen.broken = false;
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(start(page)).toBeVisible({ timeout: 30_000 });
});

test("no answer at all: the screen within about 20 s", async ({ page }) => {
  test.setTimeout(90_000);
  await faulty(page, [() => {}], true);
  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  const from = Date.now();
  await expect(failure(page)).toBeVisible({ timeout: 30_000 });
  expect(Date.now() - from).toBeGreaterThan(15_000);
  expect(Date.now() - from).toBeLessThan(23_000);
});

test("offline: the screen at once, and by itself back to Start with the connection", async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("back")) Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
  });
  const seen = await faulty(page, [lost], true);
  await page.goto("/dashboard");
  await expect(failure(page)).toBeVisible({ timeout: 10_000 });
  expect(seen.reads).toBe(1);
  seen.broken = false;
  await page.evaluate(() => {
    sessionStorage.setItem("back", "1");
    window.dispatchEvent(new Event("online"));
  });
  await expect(start(page)).toBeVisible({ timeout: 30_000 });
});

for (const code of [401, 403, 404])
  test(`a ${code} is never asked again`, async ({ page }) => {
    const seen = await faulty(page, [status(code)], true);
    await page.goto("/dashboard");
    await page.waitForTimeout(5_000);
    expect(seen.reads).toBe(1);
  });
