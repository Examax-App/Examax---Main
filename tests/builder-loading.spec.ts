import type { Page, Route } from "@playwright/test";
import { sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";
import { asSweep, db, sweep, sweepTutor } from "./sweepTutor";

/*
 * "Nowy trening" while a training starts (23 Dec 2026): the form stays with its button loading until question 1 is on the
 * screen. One start a click; a refused one leaves the form as it was; it can't be closed meanwhile. As the sweep student.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const QUESTIONS = "**/api/dashboard/questions";
const form = (page: Page) => page.getByRole("dialog", { name: "Nowy trening" });
const startButton = (page: Page) => form(page).locator("button[type=submit]");
const question = (page: Page) => page.getByRole("region", { name: "Pytanie 1" });
const sessions = async () => ((await db().from("training_sessions").select("id").eq("user_id", sweep.id)).data ?? []).length;
const templates = async (title: string) => ((await db().from("practice_templates").select("id").eq("user_id", sweep.id).eq("title", title)).data ?? []).length;

async function open(page: Page) {
  await asSweep(page);
  await page.goto("/dashboard/training/new");
  await expect(startButton(page)).toBeEnabled({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
}
const slow = (page: Page) =>
  page.route(QUESTIONS, async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });

/** Every 30 ms from now on: whether the page ever showed neither the form nor the question. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen = { bare: 0, form: 0 };
    (window as unknown as { seen: typeof seen }).seen = seen;
    window.setInterval(() => {
      if (document.querySelector("[data-builder-modal]")) seen.form += 1;
      else if (!document.querySelector('[aria-label="Pytanie 1"]')) seen.bare += 1;
    }, 30);
  });
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: { bare: number; form: number } }).seen);

test.beforeEach(async () => {
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
  await db().from("practice_templates").delete().eq("user_id", sweep.id);
});
test.afterAll(async () => {
  if (sweep.id) await db().from("practice_templates").delete().eq("user_id", sweep.id);
});

test("a slow start: the form and its loading button stay, then question 1; a double click makes one session", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  await slow(page);
  const width = (await startButton(page).boundingBox())!.width;
  await watch(page);
  await startButton(page).dblclick();
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(startButton(page)).toHaveAttribute("aria-busy", "true");
  expect((await startButton(page).boundingBox())!.width).toBeCloseTo(width, 0);
  // Its letters do nothing meanwhile: "z" is Zadania.
  await page.keyboard.press("z");
  await expect(page.locator("[data-builder-modal]")).toHaveCount(1);
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  await expect(form(page)).toHaveCount(0);
  const { bare, form: held } = await seen(page);
  expect(held).toBeGreaterThan(50);
  expect(bare, "never the bare page or a skeleton").toBe(0);
  expect(await sessions()).toBe(1);
});

test("a failed start keeps every setting; the next try works and saves the training once", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  const name = form(page).getByLabel("Nazwa", { exact: true });
  await name.fill("Ładowanie");
  await form(page).getByRole("switch", { name: "Zapisz jako własny" }).click();
  await page.route(QUESTIONS, (route) => route.fulfill({ status: 502, body: "" }));
  await startButton(page).click();
  await expect(page.getByText("Nie udało się wczytać zadań. Spróbuj ponownie.")).toBeVisible({ timeout: 30_000 });
  await expect(startButton(page)).toBeEnabled();
  await expect(name).toHaveValue("Ładowanie");
  await expect(form(page).getByRole("switch", { name: "Zapisz jako własny" })).toBeChecked();
  expect(await sessions()).toBe(0);
  expect(await templates("Ładowanie")).toBe(0);
  await page.unroute(QUESTIONS);
  await startButton(page).click();
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  await expect(form(page)).toHaveCount(0);
  await expect.poll(() => templates("Ładowanie"), { timeout: 20_000 }).toBe(1);
  expect(await sessions()).toBe(1);
});

test("closing while it loads: Esc, a click outside and X wait with the form, and the training opens", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  await slow(page);
  await startButton(page).click();
  await page.keyboard.press("Escape");
  await page.mouse.click(10, 10);
  await form(page).getByRole("button", { name: "Zamknij", includeHidden: true }).first().dispatchEvent("pointerdown");
  await page.waitForTimeout(500);
  await expect(form(page)).toBeVisible();
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  await expect(form(page)).toHaveCount(0);
  expect(await sessions()).toBe(1);
});

test("Rozpocznij quiz: the banner's own button loads, then question 1", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  await slow(page);
  const quiz = form(page).getByRole("button", { name: "Rozpocznij quiz" });
  const width = (await quiz.boundingBox())!.width;
  await watch(page);
  await quiz.dblclick();
  const busy = form(page).locator("button[aria-busy=true]");
  await expect(busy).toHaveCount(1);
  await expect(busy).toHaveText("Rozpocznij quiz");
  expect((await busy.boundingBox())!.width).toBeCloseTo(width, 0);
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  expect((await seen(page)).bare).toBe(0);
  expect(await sessions()).toBe(1);
});

test("no answer within the time limit: the form is back, and the next try opens the same session, counted once", async ({ page }) => {
  test.setTimeout(180_000);
  await open(page);
  let answers = 0;
  // The bank starts the session; its answer never reaches the browser.
  await page.route(QUESTIONS, async (route) => {
    await route.fetch();
    answers += 1;
  });
  await startButton(page).click();
  await expect(page.getByText("Nie udało się wczytać zadań. Spróbuj ponownie.")).toBeVisible({ timeout: 45_000 });
  await expect(startButton(page)).toBeEnabled();
  expect(answers).toBe(1);
  expect(await sessions()).toBe(1);
  await page.unroute(QUESTIONS);
  await startButton(page).click();
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  expect(await sessions()).toBe(1);
  const usage = await page.evaluate(async () => (await fetch("/api/dashboard/practice/usage")).json());
  expect(usage).toMatchObject({ quizzes: 1 });
});

test("a training the tutor proposed inside the form: its card loads, both windows stay, then question 1", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page);
  await page.getByRole("button", { name: "Więcej opcji" }).click();
  await page.getByText("Ułóż z Korepetytorem AI").click();
  const tutor = page.getByRole("dialog", { name: "Korepetytor AI" });
  await tutor.getByLabel("Twoje pytanie").fill("#approve Ułóż trening");
  await tutor.getByLabel("Twoje pytanie").press("Enter");
  const accept = tutor.getByRole("button", { name: "Rozpocznij trening" });
  await expect(accept).toBeEnabled({ timeout: 60_000 });
  await slow(page);
  await watch(page);
  await accept.dblclick();
  await expect(tutor.locator("button[aria-busy=true]")).toHaveText("Rozpocznij trening");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await expect(page.locator("[data-builder-modal]")).toHaveCount(2);
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("[data-builder-modal]")).toHaveCount(0);
  expect((await seen(page)).bare).toBe(0);
  expect(await sessions()).toBe(1);
});
