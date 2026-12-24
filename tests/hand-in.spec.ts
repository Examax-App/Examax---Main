import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, BASE, db, sweep, sweepTutor } from "./sweepTutor";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * An exam handed in here is handed in on the bank (23 Dec 2026). The task cache (examax:cke:v1) was written whole by every
 * tab, so a second tab wiped the exam's tasks, and the hand-in then said "Oddana" and "0 / 0 pkt" without sending anything.
 *
 *   1  The walk's steps, by a student with a finished training: a paper starts, Korepetytor AI opens in a second tab during the countdown, the exam is reloaded
 *      and handed in. Its row in training_sessions is completed and the report counts the paper's points.
 *   2  The cache emptied right before the hand-in: the same. Emptied again, the report reads its tasks back first.
 *   3  The bank refuses the hand-in: the existing line, the exam still open, and the next try goes through.
 *   5  An exam and a training answered in two tabs at once: both keep their tasks and answers.
 *   4  The answer to a hand-in lost on the way: the next try reads the results instead of failing for good.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const PAPER = "matura-2025-05-mat-pp";
const FINISH = "**/api/dashboard/sessions/*/finish";

/** The student's newest sitting on the bank. */
const sitting = async () => (await db().from("training_sessions").select("id, status").eq("user_id", sweep.id).eq("kind", "simulation").order("started_at", { ascending: false }).limit(1).maybeSingle()).data as { id: string; status: string } | null;

async function begin(page: Page) {
  await page.goto(`/dashboard/simulations?paper=${PAPER}`);
  const through = page.getByRole("button", { name: "Przejdź do arkusza" });
  await through.waitFor({ timeout: 60_000 });
  await through.dispatchEvent("click");
  const start = page.getByRole("button", { name: "Rozpocznij egzamin" }).first();
  await start.waitFor({ timeout: 60_000 });
  await start.dispatchEvent("click");
}

const opened = (page: Page) => expect(page.getByRole("button", { name: /^Oddaj/ }).first()).toBeVisible({ timeout: 60_000 });

async function handIn(page: Page) {
  await page.getByRole("button", { name: /^Oddaj/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
}

/** The report, with the paper's own points and never the empty sheet's words. */
async function reportCounts(page: Page) {
  await page.waitForURL(/\/attempt\/[^/]+\/report/, { timeout: 60_000 });
  const skip = page.getByRole("button", { name: "Pomiń" });
  if (await skip.waitFor({ timeout: 5000 }).then(() => true, () => false)) await skip.click().catch(() => {});
  await expect(page.getByRole("heading", { name: /^Wynik: \d+ z [1-9]\d* pkt$/ })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("bez straconych punktów")).toHaveCount(0);
}

const emptyCache = (page: Page) => page.evaluate(() => ["examax:cke:v1", "examax:cke:slots:v1"].forEach((key) => localStorage.removeItem(key)));

test.beforeEach(async () => {
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
});

/** One finished maths training on the bank, as an earlier day would have left it. */
async function finishedTraining(page: Page) {
  const headers = { origin: BASE };
  const started = (await (await page.request.post("/api/dashboard/questions", { headers, data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 1, mode: "learning", kinds: ["closed_single"] } })).json()) as { sessionId: string; tasks: Array<{ sessionTaskId: string }> };
  const answered = await page.request.post("/api/dashboard/attempts", { headers, data: { sessionTaskId: started.tasks[0].sessionTaskId, answer: { choice: "A" }, answerRaw: "A", timeMs: 1000 } });
  expect(answered.ok(), await answered.text()).toBe(true);
  expect((await page.request.post(`/api/dashboard/sessions/${started.sessionId}/finish`, { headers })).ok()).toBe(true);
}
const cached = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem("examax:cke:v1") ?? "[]") as unknown[]).length);

test("1: a second tab opened during the countdown doesn't cost the exam its tasks", async ({ page, context }) => {
  test.setTimeout(300_000);
  // A student with a past: its training is what the second tab writes back into the cache.
  await finishedTraining(page);
  await page.goto("/dashboard");
  await expect.poll(() => cached(page), { timeout: 60_000 }).toBeGreaterThan(0);
  const other = await context.newPage();
  await asSweep(other);
  let release = () => {};
  const examOpen = new Promise<void>((resolve) => (release = resolve));
  // The second tab's history comes after the exam's tasks, as on a slow line.
  let asked = 0;
  await other.route("**/api/dashboard/me?parts=history**", async (route) => {
    asked += 1;
    await examOpen;
    await route.continue();
  });
  await begin(page);
  await other.goto("/dashboard/tutor");
  await opened(page);
  await expect.poll(async () => (await sitting())?.status, { timeout: 30_000 }).toBe("in_progress");
  const before = await cached(page);
  expect(before).toBeGreaterThan(10);
  await expect.poll(() => asked, { timeout: 30_000 }).toBeGreaterThan(0);
  release();
  await other.waitForTimeout(5000);
  expect.soft(await cached(page), "the exam's tasks are still in the cache").toBeGreaterThanOrEqual(before);
  page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
  await page.reload();
  await opened(page);
  await handIn(page);
  await reportCounts(page);
  expect((await sitting())?.status).toBe("completed");
});

test("5: an exam and a training answered in two tabs at once keep their tasks and answers", async ({ page, context }) => {
  test.setTimeout(300_000);
  await begin(page);
  await opened(page);
  const training = await context.newPage();
  await asSweep(training);
  await training.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], count: 3, mode: "learning" }) });
  });
  await training.goto("/dashboard/training/new");
  await training.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const region = (n: number) => training.getByRole("region", { name: `Pytanie ${n}` });
  const examRow = (n: number) => page.locator('[role=radiogroup][aria-label^="Zadanie"]').nth(n);
  const saved = async (kind: "practice" | "simulation") => ((await db().from("attempts").select("id, training_sessions!inner(kind)").eq("user_id", sweep.id).eq("training_sessions.kind", kind)).data ?? []).length;
  for (const n of [1, 2]) {
    await expect(region(n)).toBeVisible({ timeout: 60_000 });
    await region(n).getByRole("radio").first().click();
    await examRow(n - 1).getByRole("radio").first().click();
    await training.getByRole("button", { name: /^Sprawdź/ }).click();
    await expect.poll(() => saved("practice"), { timeout: 30_000 }).toBe(n);
    await expect.poll(() => saved("simulation"), { timeout: 30_000 }).toBeGreaterThanOrEqual(n);
    if (n === 1) await training.getByRole("button", { name: /Następne|Dalej|dalej/ }).first().click();
  }
  page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
  training.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
  await Promise.all([page.reload(), training.reload()]);
  await opened(page);
  await expect(region(2)).toBeVisible({ timeout: 60_000 });
  await expect(region(2).getByRole("radio").first()).toBeChecked();
  for (const n of [0, 1]) await expect(examRow(n).getByRole("radio").first()).toBeChecked();
  await handIn(page);
  await reportCounts(page);
  expect((await sitting())?.status).toBe("completed");
  await training.reload();
  await expect(region(2)).toBeVisible({ timeout: 60_000 });
});

test("2: with the task cache emptied before the hand-in, and again before the report", async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await opened(page);
  await expect.poll(async () => (await sitting())?.status, { timeout: 30_000 }).toBe("in_progress");
  await page.waitForTimeout(1500);
  await emptyCache(page);
  page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
  // The reload must not bring the tasks back by itself: the hand-in has only the sitting's own session to go by.
  await page.route("**/api/dashboard/me?parts=sitting", (route) => route.fulfill({ status: 502, body: "" }));
  await page.reload();
  await opened(page);
  await handIn(page);
  await reportCounts(page);
  expect((await sitting())?.status).toBe("completed");
  await emptyCache(page);
  await page.reload();
  await reportCounts(page);
});

test("3: a refused hand-in is an error, and the exam stays open for the next try", async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await opened(page);
  await expect.poll(async () => (await sitting())?.status, { timeout: 30_000 }).toBe("in_progress");
  await page.route(FINISH, (route) => route.fulfill({ status: 502, body: "" }));
  await handIn(page);
  await expect(page.getByText("Nie udało się oddać arkusza. Spróbuj ponownie.")).toBeVisible({ timeout: 30_000 });
  expect(page.url()).not.toContain("/report");
  expect((await sitting())?.status).toBe("in_progress");
  await page.unroute(FINISH);
  await handIn(page);
  await reportCounts(page);
  expect((await sitting())?.status).toBe("completed");
});

test("4: handed in, but the answer was lost: the next try opens the report", async ({ page }) => {
  test.setTimeout(240_000);
  await begin(page);
  await opened(page);
  await expect.poll(async () => (await sitting())?.status, { timeout: 30_000 }).toBe("in_progress");
  await page.route(FINISH, async (route) => {
    await route.fetch();
    await route.fulfill({ status: 502, body: "" });
  });
  await handIn(page);
  await expect(page.getByText("Nie udało się oddać arkusza. Spróbuj ponownie.")).toBeVisible({ timeout: 30_000 });
  expect((await sitting())?.status).toBe("completed");
  await page.unroute(FINISH);
  await handIn(page);
  await reportCounts(page);
});
