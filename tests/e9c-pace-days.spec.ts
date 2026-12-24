import type { Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * E9c (9 Dec 2026): Tempo nauki sets the reminder days of the active profile (3 → Pn/Śr/Pt, 5 → Pn–Pt, 7 → every
 * day), unless the student picked their own: then a new pace leaves them alone. Both survive a reload.
 *
 * On this browser's own copy (the fixtures' default: no server sync), as the dev student. E9C_SHOTS=<dir> saves the
 * screenshots (E9C_THEME=dark for the dark set).
 */

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeEach(async ({ page }) => {
  // A finished onboarding in this browser, seeded once per test (a reload keeps what the test changed).
  await page.addInitScript(() => {
    if (sessionStorage.getItem("e9c:seeded")) return;
    sessionStorage.setItem("e9c:seeded", "1");
    window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "max", planKnown: true }));
  });
});

const DAYS = ["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"];
const theme = process.env.E9C_THEME === "dark" ? "dark" : "light";

async function shot(page: Page, name: string) {
  if (!process.env.E9C_SHOTS) return;
  mkdirSync(process.env.E9C_SHOTS, { recursive: true });
  if (theme === "dark") await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "dark"));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${process.env.E9C_SHOTS}/${name}-${theme}.png` });
}

async function reminderDays(page: Page) {
  await page.goto("/dashboard/settings/notifications");
  const group = page.getByRole("group", { name: "Dni przypomnień" });
  const email = page.getByRole("switch", { name: "Przypomnienia o nauce: e-mail" });
  await expect(email).toBeVisible({ timeout: 60_000 });
  // The days show while reminders are on.
  if ((await email.getAttribute("aria-checked")) !== "true") await email.click();
  await expect(group).toBeVisible();
  const on: string[] = [];
  for (const day of DAYS) if ((await group.getByRole("button", { name: day, exact: true }).getAttribute("aria-pressed")) === "true") on.push(day);
  return on;
}

async function setPace(page: Page, label: string) {
  await page.goto("/dashboard/settings/exam");
  await page.getByRole("button", { name: "Edytuj profil" }).click();
  await page.getByRole("button", { name: "Tempo nauki" }).last().click();
  await page.getByRole("option", { name: label, exact: true }).click();
  await page.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.waitForTimeout(400);
}

test("Tempo nauki sets the reminder days until the student picks their own", async ({ page }) => {
  expect(await reminderDays(page)).toEqual(["Pn", "Wt", "Śr", "Cz", "Pt"]);

  await setPace(page, "3 dni w tygodniu");
  expect(await reminderDays(page)).toEqual(["Pn", "Śr", "Pt"]);
  await shot(page, "pace-3-days");

  await setPace(page, "Codziennie");
  expect(await reminderDays(page)).toEqual(DAYS);

  // The student's own set: Pn, Śr and So only.
  await setPace(page, "3 dni w tygodniu");
  await reminderDays(page);
  await page.getByRole("group", { name: "Dni przypomnień" }).getByRole("button", { name: "Pt", exact: true }).click();
  await page.getByRole("group", { name: "Dni przypomnień" }).getByRole("button", { name: "So", exact: true }).click();
  // The store saves 120ms after a change; the next full navigation must not cut it off.
  await page.waitForTimeout(400);
  expect(await reminderDays(page)).toEqual(["Pn", "Śr", "So"]);

  await setPace(page, "5 dni w tygodniu");
  expect(await reminderDays(page)).toEqual(["Pn", "Śr", "So"]);
  await shot(page, "own-days-kept");

  await page.reload();
  expect(await reminderDays(page)).toEqual(["Pn", "Śr", "So"]);
  await page.goto("/dashboard/settings/exam");
  await page.getByRole("button", { name: "Edytuj profil" }).click();
  await expect(page.getByRole("button", { name: "Tempo nauki" }).last()).toHaveText("5 dni w tygodniu");
});
