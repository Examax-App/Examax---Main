import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * Arrow-key navigation in the dashboard (2d, 2 Dec 2026; useArrowNavigation in components/dashboard/kit.tsx): ↑↓ inside
 * the rail, the panel and the page, ←→ between them; an item reached looks as under the pointer, with a ring; tab
 * order is untouched; fields and dialogs keep their own keys.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

test.beforeEach(async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || isMobile, "a desktop keyboard, once");
  await page.addInitScript(() => localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free" })));
});

const focused = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    return { area: active?.closest<HTMLElement>("[data-arrow-area]")?.dataset.arrowArea ?? null, label: active?.getAttribute("aria-label") ?? active?.textContent?.trim().slice(0, 40) ?? "", marked: active?.hasAttribute("data-arrow-focus") ?? false, tabindex: active?.getAttribute("tabindex") ?? null };
  });

test("↑↓ move along the rail, → goes on to the panel and then the page, ← comes back", async ({ page }) => {
  await page.goto("/dashboard/settings");
  const rail = page.locator('[data-arrow-area="rail"]');
  await rail.getByRole("link", { name: "Aktualności" }).focus();
  await page.keyboard.press("ArrowDown");
  expect(await focused(page)).toMatchObject({ area: "rail", label: "Pomoc", marked: true, tabindex: null });
  await page.keyboard.press("ArrowUp");
  expect(await focused(page)).toMatchObject({ area: "rail", label: "Aktualności", marked: true });

  await page.keyboard.press("ArrowRight");
  expect((await focused(page)).area).toBe("panel");
  const inPanel = (await focused(page)).label;
  await page.keyboard.press("ArrowDown");
  const next = await focused(page);
  expect(next.area).toBe("panel");
  expect(next.label).not.toBe(inPanel);

  await page.keyboard.press("ArrowRight");
  expect((await focused(page)).area).toBe("main");
  await page.keyboard.press("ArrowLeft");
  // Back out of the page's leftmost item into the panel.
  for (let step = 0; step < 4 && (await focused(page)).area === "main"; step++) await page.keyboard.press("ArrowLeft");
  expect((await focused(page)).area).toBe("panel");
});

test("an item the arrows reached looks as it does under the pointer, plus a ring; the pointer's own look is unchanged", async ({ page }) => {
  await page.goto("/dashboard/settings");
  const help = page.locator('[data-arrow-area="rail"]').getByRole("link", { name: "Pomoc" });
  await help.hover();
  await page.waitForTimeout(500);
  const hovered = await help.evaluate((element) => getComputedStyle(element).backgroundColor);
  await page.mouse.move(700, 450);
  await page.locator('[data-arrow-area="rail"]').getByRole("link", { name: "Aktualności" }).focus();
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(500);
  const style = await help.evaluate((element) => ({ background: getComputedStyle(element).backgroundColor, outline: getComputedStyle(element).outlineStyle }));
  expect(style.background).toBe(hovered);
  expect(style.outline).toBe("solid");
  // Focus by Tab (not the arrows) keeps today's look: no hover background.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  expect(await help.evaluate((element) => element.hasAttribute("data-arrow-focus"))).toBe(false);
});

test("a field keeps its arrows, and so does an open dialog", async ({ page }) => {
  await page.goto("/dashboard/settings");
  const field = page.locator('[data-arrow-area="main"] input[type="text"], [data-arrow-area="main"] input:not([type])').first();
  await field.focus();
  await page.keyboard.press("ArrowDown");
  await expect(field).toBeFocused();

  await page.locator('[data-arrow-area="rail"]').getByRole("link", { name: "Aktualności" }).focus();
  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const before = await focused(page);
  await page.keyboard.press("ArrowDown");
  expect(await focused(page)).toEqual(before);
});
