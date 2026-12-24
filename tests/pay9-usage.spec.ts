import { existsSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * PAY9 (18 Dec 2026). 1. The sidebar's "Arkusze" follow the plan: when the server's plan replaces another one, they are
 * read again after it, once, and an older read still under way never puts the old limit back. 2. The initials' circle
 * is readable in the dark dashboard (4.5:1). The plan and usage reads are mocked. /dashboard only runs on the local dev
 * server.
 */
test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const PLAN_READ = "**/api/dashboard/me?parts=ai";
const USAGE_READ = "**/api/dashboard/simulations/usage";
const usageOf = (plan: string) => ({ used: 0, limit: ({ free: 1, pro: 4, max: null } as Record<string, number | null>)[plan] });

async function open(page: Page, { from, to, oldReadFinishes }: { from: string; to: string; oldReadFinishes: "before the plan" | "after the plan" }) {
  await page.addInitScript((plan) => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan, planKnown: true })), from);
  await page.route("**/api/stripe/**", (route) => route.fulfill({ json: { result: "no-customer" } }));
  let calls = 0;
  let firstAnswered = () => {};
  let planRead = () => {};
  const first = new Promise<void>((resolve) => (firstAnswered = resolve));
  const plan = new Promise<void>((resolve) => (planRead = resolve));
  await page.route(USAGE_READ, async (route) => {
    calls += 1;
    if (calls > 1) return route.fulfill({ json: usageOf(to) });
    if (oldReadFinishes === "after the plan") {
      await plan;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    await route.fulfill({ json: usageOf(from) });
    firstAnswered();
  });
  await page.route(PLAN_READ, async (route) => {
    if (oldReadFinishes === "before the plan") await first;
    await route.fulfill({ json: { plan: to, ai: null } });
    planRead();
  });
  await page.goto("/dashboard/settings/billing");
  await first;
  // Any late reader starts, and the old answer lands.
  await page.waitForTimeout(1_500);
  return { calls: () => calls, row: page.locator("span.truncate").filter({ hasText: /^Arkusze$/ }).locator("xpath=ancestor::div[1]") };
}

for (const oldReadFinishes of ["before the plan", "after the plan"] as const) {
  for (const [from, to, shown] of [["pro", "max", "bez limitu"], ["max", "pro", "0 z 4"], ["pro", "free", "0 z 1"]] as const) {
    test(`${from} → ${to}, the old read finishing ${oldReadFinishes}: the new limit without a reload, one extra read`, async ({ page }) => {
      const { calls, row } = await open(page, { from, to, oldReadFinishes });
      await expect(row).toContainText(shown);
      expect(calls()).toBe(2);
    });
  }
}

test("the same plan again: Arkusze are read once", async ({ page }) => {
  const { calls, row } = await open(page, { from: "pro", to: "pro", oldReadFinishes: "before the plan" });
  await expect(row).toContainText("0 z 4");
  expect(calls()).toBe(1);
});

for (const appearance of ["light", "dark"] as const) {
  test(`the initials are readable, ${appearance}`, async ({ page }) => {
    // "Anna" falls on the green tint (Avatar.tsx: first letter + length).
    await page.addInitScript((appearance) => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "pro", planKnown: true, profile: { firstName: "Anna", lastName: "" }, settings: { appearance } })), appearance);
    await page.goto("/dashboard");
    const initials = page.locator("span.rounded-full.bg-soft-mint").filter({ hasText: /^A$/ }).first();
    await expect(initials).toBeVisible({ timeout: 30_000 });
    const ratio = await initials.evaluate((node) => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const layers: string[] = [];
      for (let at: Element | null = node; at; at = at.parentElement) layers.unshift(getComputedStyle(at).backgroundColor);
      const paint = (colours: string[]) => {
        canvas.clearRect(0, 0, 1, 1);
        for (const colour of colours) {
          canvas.fillStyle = colour;
          canvas.fillRect(0, 0, 1, 1);
        }
        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const light = (rgb: number[]) => {
        const [r, g, b] = rgb.map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [high, low] = [light(paint([...layers, getComputedStyle(node).color])), light(paint(layers))].sort((a, b) => b - a);
      return (high + 0.05) / (low + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
  });
}
