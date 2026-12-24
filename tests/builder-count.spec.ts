import type { Locator, Page } from "@playwright/test";
import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * Brief N-rest, part 2 (9 Dec 2026): Nowy trening's "Liczba zadań". The count runs from 1 to what the chosen level holds;
 * one task fixes it at 1, none fixes it at 0 and nothing starts. The bank's total is mocked (60 / 5 / 2 / 1 / 0) as the
 * dev student on Max (60 a practice), so the cap is the bank's, not the plan's. BC_SHOTS=<dir> saves the count row at 1
 * and 0 (BC_THEME=dark for the dark set).
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");
test.use({ viewport: { width: 1440, height: 900 } });

const theme = process.env.BC_THEME === "dark" ? "dark" : "light";
/** The bank's total per difficulty ("mixed" when the request names none, and for any level not listed). */
let totals: Record<string, number> = { mixed: 60 };

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  await page.addInitScript(() => {
    if (sessionStorage.getItem("bc:seeded")) return;
    sessionStorage.setItem("bc:seeded", "1");
    window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max", planKnown: true }));
  });
  await page.route("**/api/dashboard/topics/total**", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const total = totals[params.get("difficulty") ?? "mixed"] ?? totals.mixed;
    return route.fulfill({ json: params.get("by") === "kind" ? { kinds: {} } : { total } });
  });
});

const slider = (page: Page) => page.getByRole("slider", { name: "Liczba zadań" });
/** The CountSlider's track, and the line under it. */
const track = (page: Page) => slider(page).locator("xpath=ancestor::div[following-sibling::p][1]");
const line = (page: Page) => track(page).locator("xpath=following-sibling::p[1]");
const startButton = (page: Page) => page.getByRole("button", { name: /Rozpocznij trening/ });
const level = (page: Page, name: string) => page.getByRole("radiogroup", { name: "Poziom trudności" }).getByRole("radio", { name });

async function open(page: Page, total: number) {
  totals = { mixed: total };
  await page.goto("/dashboard/training/new");
  await expect(slider(page)).toBeVisible({ timeout: 60_000 });
  await expect(slider(page)).toHaveAttribute("aria-valuemax", String(total), { timeout: 30_000 });
}

async function expectRange(input: Locator, min: number, max: number) {
  await expect(input).toHaveAttribute("aria-valuemin", String(min));
  await expect(input).toHaveAttribute("aria-valuemax", String(max));
}

async function shot(page: Page, name: string) {
  if (!process.env.BC_SHOTS) return;
  if (theme === "dark") await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "dark"));
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(500);
  const box = (await track(page).locator("xpath=..").boundingBox())!;
  await page.screenshot({ path: `${process.env.BC_SHOTS}/${name}-${theme}.png`, clip: { x: box.x - 24, y: box.y - 24, width: box.width + 48, height: box.height + 48 } });
}

for (const total of [60, 5, 2]) {
  test(`${total} tasks: the count moves from 1 to ${total}`, async ({ page }) => {
    await open(page, total);
    const input = slider(page);
    await expectRange(input, 1, total);
    await expect(input).not.toHaveAttribute("aria-disabled", "true");
    await input.focus();
    await page.keyboard.press("Home");
    await expect(input).toHaveAttribute("aria-valuenow", "1");
    await page.keyboard.press("End");
    await expect(input).toHaveAttribute("aria-valuenow", String(total));
    // A drag to the far left lands on 1 again.
    const box = (await track(page).boundingBox())!;
    await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 1, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect(input).toHaveAttribute("aria-valuenow", "1");
    // 60 is Max's own cap, so the bank's number isn't said.
    if (total < 60) await expect(line(page)).toHaveText(new RegExp(`^Dostępne: ${total} · około`));
    else await expect(line(page)).toHaveText(/^około/);
    await expect(startButton(page)).toBeEnabled();
  });
}

test("1 task: the count sits at 1 and doesn't move; the practice still starts", async ({ page }) => {
  await open(page, 1);
  const input = slider(page);
  await expectRange(input, 1, 1);
  await expect(input).toHaveAttribute("aria-valuenow", "1");
  await expect(input).toHaveAttribute("aria-disabled", "true");
  await input.focus();
  for (const key of ["Home", "End", "ArrowLeft", "ArrowRight"]) await page.keyboard.press(key);
  const box = (await track(page).boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect(input).toHaveAttribute("aria-valuenow", "1");
  await expect(track(page)).toHaveCSS("cursor", "default");
  await expect(line(page)).toHaveText(/^Na tym poziomie jest tylko 1 zadanie\. · około/);
  await expect(startButton(page)).toBeEnabled();
  await shot(page, "count-row-1");
});

test("0 tasks: the count sits at 0 with no fill, and nothing starts (button, Enter, ⌘↵)", async ({ page }) => {
  await open(page, 0);
  const input = slider(page);
  await expectRange(input, 0, 0);
  await expect(input).toHaveAttribute("aria-valuenow", "0");
  await expect(input).toHaveAttribute("aria-disabled", "true");
  await expect(track(page).getByText("0", { exact: true })).toHaveCount(0);
  await expect(line(page)).toHaveText("Brak zadań na tym poziomie.");
  await expect(startButton(page)).toBeDisabled();
  // /dashboard/training/new opens the builder over /dashboard/training; a started practice would leave for its session.
  const before = page.url();
  await page.keyboard.press("ControlOrMeta+Enter");
  await input.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1000);
  expect(page.url()).toBe(before);
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await expect(input).toBeVisible();
  await shot(page, "count-row-0");
});

test("a level with fewer tasks clamps the count; a fuller level lets it move up again", async ({ page }) => {
  totals = { mixed: 60, easy: 2 };
  await page.goto("/dashboard/training/new");
  const input = slider(page);
  await expect(input).toBeVisible({ timeout: 60_000 });
  await level(page, "Mieszany").click();
  await expect(input).toHaveAttribute("aria-valuemax", "60", { timeout: 30_000 });
  await input.focus();
  await page.keyboard.press("End");
  await expect(input).toHaveAttribute("aria-valuenow", "60");

  await level(page, "Łatwy").click();
  await expect(input).toHaveAttribute("aria-valuemax", "2", { timeout: 30_000 });
  await expect(input).toHaveAttribute("aria-valuenow", "2");
  await expect(line(page)).toHaveText(/^Dostępne: 2 · około/);
  await input.focus();
  await page.keyboard.press("Home");
  await expect(input).toHaveAttribute("aria-valuenow", "1");

  await level(page, "Mieszany").click();
  await expect(input).toHaveAttribute("aria-valuemax", "60", { timeout: 30_000 });
  await expect(input).toHaveAttribute("aria-valuenow", "1");
  await expect(input).not.toHaveAttribute("aria-disabled", "true");
  await input.focus();
  await page.keyboard.press("End");
  await expect(input).toHaveAttribute("aria-valuenow", "60");
});
