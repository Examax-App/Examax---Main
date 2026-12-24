import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * The MVP polish pass (docs/private/brief-2026-12-14-POL.md), the behavioural items: 1 (a keydown with no key), 4 (a message
 * sent before the AI probe answers), 9 (row-style Start buttons offline), 19 (a 429 on a background read) and 24 (the tour opens on Start only). On this browser's own copy
 * (the sync is off), so nothing is written on examax-dev; the AI route is mocked.
 */

test.skip(Boolean(process.env.E2E_BASE_URL), "/dashboard only runs on the local dev server");

const TUTOR = "**/api/dashboard/tutor";

/** A student past the onboarding, on Pro, with no answers yet. */
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem("examax:dashboard:v1")) localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "pro", planKnown: true }));
  });
});

test("1. a keydown with no key (a password autofill) does nothing and raises no error", async ({ page }) => {
  await page.goto("/dashboard/settings/security");
  await expect(page.getByRole("button", { name: "Otwórz Korepetytora AI" })).toBeVisible({ timeout: 60_000 });
  // As Chrome sends it: a plain Event named keydown. An uncaught error fails the test (fixtures.ts).
  await page.evaluate(() => document.dispatchEvent(new Event("keydown", { bubbles: true })));
  await page.waitForTimeout(300);
  await page.keyboard.press("Control+j");
  await expect(page.getByRole("button", { name: "Zamknij Korepetytora AI" }).first()).toBeVisible();
});

/** The AI route: its probe answers once `release` is called; a message streams one line. */
async function mockTutor(page: Page, available: boolean) {
  const messages: string[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(TUTOR, async (route) => {
    const body = route.request().postDataJSON() as { probe?: boolean; message?: string };
    if (body.probe) {
      await held;
      return route.fulfill({ json: { available } }).catch(() => {});
    }
    messages.push(body.message ?? "");
    return route.fulfill({ contentType: "application/x-ndjson", body: `${JSON.stringify({ t: "text", v: "Odpowiedź z trasy AI." })}\n${JSON.stringify({ t: "done", chatId: "00000000-0000-4000-8000-000000000001" })}\n` });
  });
  return { messages, release };
}

test("4. a question sent before the probe answers waits for it, then goes to the AI route", async ({ page }) => {
  const { messages, release } = await mockTutor(page, true);
  await page.goto("/dashboard/tutor");
  const box = page.getByLabel("Twoje pytanie");
  await box.fill("Jak policzyć deltę?");
  await box.press("Enter");
  await expect(page.getByRole("button", { name: "Wyślij" })).toBeDisabled();
  await expect(box).toHaveValue("Jak policzyć deltę?");
  expect(messages).toEqual([]);
  release();
  await expect(page.getByText("Odpowiedź z trasy AI.")).toBeVisible({ timeout: 15_000 });
  expect(messages).toEqual(["Jak policzyć deltę?"]);
});

test("4. with no answer from the probe, the question goes to the AI route after 3 s, never to the local tutor", async ({ page }) => {
  const { messages, release } = await mockTutor(page, true);
  await page.goto("/dashboard/tutor");
  const box = page.getByLabel("Twoje pytanie");
  await box.fill("Jak policzyć deltę?");
  await box.press("Enter");
  await expect(box).toHaveValue("", { timeout: 10_000 });
  await expect.poll(() => messages).toEqual(["Jak policzyć deltę?"]);
  release();
});

test("9. offline, the plan's rows look disabled and start nothing; online they work again", async ({ page, context }) => {
  await page.goto("/dashboard");
  const row = page.locator("main li button").filter({ hasText: "Quiz diagnostyczny" }).first();
  await expect(row).toBeVisible({ timeout: 60_000 });
  await expect(row).not.toHaveAttribute("aria-disabled", "true");
  await context.setOffline(true);
  await expect(row).toHaveAttribute("aria-disabled", "true", { timeout: 10_000 });
  await row.focus();
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  expect(new URL(page.url()).pathname).toBe("/dashboard");
  await context.setOffline(false);
  await expect(row).not.toHaveAttribute("aria-disabled", "true", { timeout: 20_000 });
});

test("19. a 429 on a background read keeps the loading screen and is asked again, never an error line", async ({ page }) => {
  let asked = 0;
  await page.route("**/api/dashboard/papers**", (route) => {
    asked += 1;
    return asked <= 2 ? route.fulfill({ status: 429, headers: { "retry-after": "2" }, json: { code: "EX429", message: "rate_limited" } }) : route.continue();
  });
  await page.goto("/dashboard/simulations");
  await expect.poll(() => asked, { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toHaveCount(0);
  await expect.poll(() => asked, { timeout: 20_000 }).toBeGreaterThan(2);
  await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toHaveCount(0);
});

test("24. the tour opens on Start only, also after the student has left Start", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "pending", passkeyPrompt: "done", plan: "pro", planKnown: true }));
  });
  const tour = page.locator("[role=dialog][aria-labelledby=tour-title]");
  await page.goto("/dashboard/roadmap");
  await expect(page.getByRole("button", { name: "Otwórz Korepetytora AI" })).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1000);
  await expect(tour).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(tour).toBeVisible({ timeout: 60_000 });
});
