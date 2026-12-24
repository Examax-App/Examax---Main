import type { Page } from "@playwright/test";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";

/**
 * LEN (19 Dec 2026): every length the plan allows can be chosen. As the sweep student on examax-dev: Settings on each
 * plan, 60 saved and used on Max, and 60 saved with Free. Its plan, settings and sessions are put back at the end.
 */

const BASE = "http://localhost:3000";
const SHOTS = process.env.AI_SHOTS;
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let id = "";

async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
const setPlan = (plan: string) => must(db().from("user_plans").update({ plan }).eq("user_id", id).select("user_id"));
const saved = async () => ((await must(db().from("user_settings").select("practice_length").eq("user_id", id).single())) as { practice_length: number }).practice_length;
const setSaved = (practice_length: number) => must(db().from("user_settings").update({ practice_length }).eq("user_id", id).select("user_id"));
const clearSessions = () => must(db().from("training_sessions").delete().eq("user_id", id).select("id"));

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one browser");
test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the local dev server and the sweep student");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

let before = { plan: "free", length: 10 };
test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  id = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  before = { plan: ((await must(db().from("user_plans").select("plan").eq("user_id", id).single())) as { plan: string }).plan, length: await saved() };
  await clearSessions();
  await must(db().from("exam_profiles").delete().eq("user_id", id).select("id"));
  const profile = (await must(db().from("exam_profiles").insert({ user_id: id, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  await must(db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", id).select("id"));
  await must(db().from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", id).select("user_id"));
});
test.afterAll(async () => {
  if (!id) return;
  await clearSessions();
  await must(db().from("user_topic_mastery").delete().eq("user_id", id).select("user_id"));
  await setPlan(before.plan);
  await setSaved(before.length);
  await must(db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", id).select("id"));
  await must(db().from("exam_profiles").delete().eq("user_id", id).select("id"));
  await must(db().from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", id).select("user_id"));
});
test.beforeEach(async ({ page }) => {
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  await page.addInitScript(() => {
    const hide = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: ".z-\\[65\\], nextjs-portal { display: none !important; }" }));
    if (document.head) hide();
    else document.addEventListener("DOMContentLoaded", hide);
  });
});

const select = (page: Page) => page.locator("#pref-length");
const option = (page: Page, name: RegExp) => page.getByRole("option", { name });

const LOCKED: Record<string, Record<number, string>> = { free: { 30: "Pro", 40: "Pro", 60: "Max" }, pro: { 60: "Max" }, max: {} };
for (const plan of ["free", "pro", "max"]) {
  test(`Settings on ${plan}: all seven lengths, those above the plan name the one they need`, async ({ page }) => {
    await setPlan(plan);
    await setSaved(10);
    await page.goto("/dashboard/settings/learning");
    await expect(select(page)).toContainText("10 zadań", { timeout: 30_000 });
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
        await select(page).scrollIntoViewIfNeeded();
        await select(page).click();
        await expect(page.getByRole("option")).toHaveCount(7);
        for (const length of [5, 10, 15, 20, 30, 40, 60]) {
          const needs = LOCKED[plan][length];
          const row = option(page, new RegExp(`^${length} zadań`));
          if (needs) {
            await expect(row).toHaveAttribute("aria-disabled", "true");
            await expect(row).toHaveAccessibleName(new RegExp(needs));
          } else await expect(row).not.toHaveAttribute("aria-disabled", "true");
        }
        await page.waitForTimeout(350);
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/len-${plan}-${width}-${theme}.png` });
        await page.keyboard.press("Escape");
      }
    }
    if (plan === "free") {
      // By keyboard, as by mouse: a locked one leads to its plan and saves nothing.
      await page.setViewportSize({ width: 1440, height: 900 });
      await select(page).focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.waitForURL(/\/settings\/upgrade\?.*plan=max/);
      await page.waitForTimeout(1500);
      expect(await saved()).toBe(10);
    }
  });
}

test("Max: 60 is saved, the builder opens at 60, and a 60-question quiz starts and ends in its results", async ({ page }) => {
  test.setTimeout(120_000);
  await setPlan("max");
  await page.goto("/dashboard/settings/learning");
  await select(page).click({ timeout: 30_000 });
  await option(page, /^60 zadań/).click();
  await expect.poll(saved, { timeout: 15_000 }).toBe(60);
  await page.reload();
  await expect(select(page)).toContainText("60 zadań", { timeout: 30_000 });

  await page.goto("/dashboard/training/new");
  const slider = page.getByRole("slider", { name: "Liczba zadań" });
  await expect(slider).toBeVisible({ timeout: 60_000 });
  // "Mieszany" has enough tasks for 60; a single level may hold fewer, and then the builder shows that number.
  await page.getByRole("radio", { name: "Mieszany" }).or(page.getByRole("button", { name: "Mieszany" })).first().click();
  await expect(slider).toHaveAttribute("aria-valuenow", "60", { timeout: 30_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/len-builder.png` });
  // As a test, it can be handed in without an answer to the last task.
  await page.getByRole("radio", { name: "Test" }).or(page.getByRole("button", { name: "Test", exact: true })).first().click();
  const started = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Rozpocznij (trening|test)/ }).click();
  const answer = (await (await started).json()) as { sessionId: string; order: unknown[] };
  expect(answer.order).toHaveLength(60);
  const tasks = (await must(db().from("session_tasks").select("task_id").eq("session_id", answer.sessionId))) as Array<{ task_id: string }>;
  expect(new Set(tasks.map((task) => task.task_id)).size).toBe(60);
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/z 60/).first()).toBeVisible();
  // Handed in early: the results are out of all 60.
  await page.getByRole("button", { name: /Przejdź do pytania/ }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/len-quiz-map.png` });
  await page.getByRole("button", { name: "Pytanie 60", exact: true }).click();
  await expect(page.getByRole("region", { name: "Pytanie 60" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Zakończ test" }).click();
  await page.getByRole("button", { name: "Zakończ", exact: true }).click();
  await expect(page.locator("h2#result")).toHaveAttribute("aria-label", /z 60 dobrze/, { timeout: 30_000 });
});

test("the start popup offers every length up to 60 on Max, and fits at 390", async ({ page }) => {
  await setPlan("max");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/training/discover");
  await page.getByRole("button", { name: /^Podgląd: (?!.*diagnost)/ }).first().click({ timeout: 60_000 });
  const group = page.getByRole("dialog").getByRole("radiogroup", { name: "Liczba zadań" }).or(page.getByRole("dialog").getByRole("group", { name: "Liczba zadań" })).first();
  await expect(group).toContainText("60");
  await group.scrollIntoViewIfNeeded();
  const box = (await group.boundingBox())!;
  // Inside its box's padding, not only inside the screen.
  const row = (await group.locator("xpath=..").boundingBox())!;
  expect(box.x - row.x).toBeGreaterThanOrEqual(8);
  expect(row.x + row.width - (box.x + box.width)).toBeGreaterThanOrEqual(8);
  expect(await group.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await page.waitForTimeout(400);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/len-popup-390.png` });
});

test("a topic with fewer tasks than 60 shows and starts with what it has", async ({ page }) => {
  await setPlan("max");
  await setSaved(60);
  const link = Buffer.from(JSON.stringify({ v: 1, s: "math", t: ["math.liczby.potegi-i-pierwiastki"], d: "hard", m: "learning", n: 60 })).toString("base64url");
  await page.goto(`/dashboard/training/new?t=${link}`);
  const slider = page.getByRole("slider", { name: "Liczba zadań" });
  await expect(slider).toBeVisible({ timeout: 60_000 });
  await expect.poll(async () => Number(await slider.getAttribute("aria-valuemax")), { timeout: 30_000 }).toBeLessThan(60);
  const shown = Number(await slider.getAttribute("aria-valuenow"));
  const started = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click();
  expect(((await (await started).json()) as { order: unknown[] }).order).toHaveLength(shown);
});

test("Max → Free with 60 saved: 20 is shown and started, and the saved 60 stays", async ({ page }) => {
  await clearSessions();
  await setPlan("free");
  await setSaved(60);
  await page.goto("/dashboard/settings/learning");
  await expect(select(page)).toContainText("20 zadań", { timeout: 30_000 });
  await page.goto("/dashboard/training/new");
  await expect(page.getByRole("slider", { name: "Liczba zadań" })).toHaveAttribute("aria-valuenow", "20", { timeout: 60_000 });
  const started = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click();
  const response = await started;
  expect(response.status()).toBe(200);
  expect(((await response.json()) as { order: unknown[] }).order).toHaveLength(20);
  expect(await saved()).toBe(60);
});

test("Max → Free with 60 saved: a topic started from Start is 20 tasks, not refused", async ({ page }) => {
  await clearSessions();
  await page.goto("/dashboard");
  const rows = page.getByText("Plan na dziś").first().locator("xpath=ancestor::*[.//button][1]").getByRole("button");
  await expect(rows.nth(1)).toBeVisible({ timeout: 60_000 });
  const started = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions") && response.request().method() === "POST");
  await rows.nth(1).click();
  const response = await started;
  expect(response.status()).toBe(200);
  expect(response.request().postDataJSON()).toMatchObject({ count: 20 });
});
