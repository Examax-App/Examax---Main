import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { asSweep, db, sweep, sweepTutor } from "./sweepTutor";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * The same CKE task in two sessions at once (24 Dec 2026): each answer goes to its own session's row. The browser kept one
 * session per task, the newest, so a practice paused before an exam with the same task could never save it again (410),
 * and with both open the answer went into the other one.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const PAPER = "matura-2025-05-mat-pp";
const NOT_SAVED = "Nie udało się zapisać odpowiedzi";

test.beforeEach(async () => {
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
});

const newest = async (kind: "practice" | "simulation") => (await db().from("training_sessions").select("id, status").eq("user_id", sweep.id).eq("kind", kind).order("started_at", { ascending: false }).limit(1).single()).data as { id: string; status: string };
/** A session's rows in order: the task, and what was answered in this session. */
async function rows(session: string) {
  const { data, error } = await db().from("session_tasks").select("id, task_id, position, delivered_at, attempts(answer_raw)").eq("session_id", session).order("position");
  if (error) throw new Error(error.message);
  return (data as unknown as Array<{ id: string; task_id: string; delivered_at: string | null; attempts: Array<{ answer_raw: string }> }>).map((row) => ({ id: row.id, task: row.task_id, delivered: !!row.delivered_at, answers: row.attempts.map((attempt) => attempt.answer_raw) }));
}

/** A learning practice of the paper's own closed tasks; its address and the bank's session. */
async function practice(page: Page, count: number) {
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], papers: [PAPER], count, mode: "learning" }) });
  });
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  await page.waitForURL(/\/training\/session\//, { timeout: 60_000 });
  await expect(region(page, 1)).toBeVisible({ timeout: 60_000 });
  await page.unroute("**/api/dashboard/questions");
  return { url: page.url(), session: (await newest("practice")).id };
}
const region = (page: Page, n: number) => page.getByRole("region", { name: `Pytanie ${n}` });
/** Picks a row and checks it; the answer is saved, not refused. */
async function answer(page: Page, n: number, option: number) {
  await expect(region(page, n)).toBeVisible({ timeout: 60_000 });
  await region(page, n).getByRole("radio").nth(option).click();
  await page.getByRole("button", { name: /^Sprawdź/ }).click();
  await expect(page.getByRole("button", { name: /^Sprawdź/ })).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
}
const next = (page: Page) => page.getByRole("button", { name: /Następne|dalej/i }).first().click();

async function sitExam(page: Page) {
  await page.goto(`/dashboard/simulations?paper=${PAPER}`);
  const through = page.getByRole("button", { name: "Przejdź do arkusza" });
  await through.waitFor({ timeout: 60_000 });
  await through.dispatchEvent("click");
  const start = page.getByRole("button", { name: "Rozpocznij egzamin" }).first();
  await start.waitFor({ timeout: 60_000 });
  await start.dispatchEvent("click");
  await expect(page.getByRole("button", { name: /^Oddaj/ }).first()).toBeVisible({ timeout: 60_000 });
  return (await newest("simulation")).id;
}
async function handIn(page: Page) {
  await page.getByRole("button", { name: /^Oddaj/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
  await page.waitForURL(/\/attempt\/[^/]+\/report/, { timeout: 60_000 });
  return result(page);
}
/** The exam's result as its report says it, and its task list. */
async function result(page: Page) {
  const skip = page.getByRole("button", { name: "Pomiń" });
  if (await skip.waitFor({ timeout: 5000 }).then(() => true, () => false)) await skip.click().catch(() => {});
  const heading = page.getByRole("heading", { name: /^Wynik: \d+ z [1-9]\d* pkt$/ });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  return { result: await heading.innerText(), tasks: await page.locator("section[aria-labelledby=tasks] li").allInnerTexts() };
}
/** Whether this browser holds a solution of the task for this session. */
const solved = (page: Page, session: string, task: string) =>
  page.evaluate(([key]) => !!(JSON.parse(localStorage.getItem("examax:cke:v1") ?? "[]") as Array<[string, { reveal?: unknown }]>).find(([id]) => id === key)?.[1].reveal, [`${session}:${task}`]);

test("a practice paused, an exam with its tasks handed in, the practice carried on to its result", async ({ page, browser }) => {
  test.setTimeout(400_000);
  page.on("dialog", (dialog) => void dialog.accept().catch(() => {}));
  const paused = await practice(page, 4);
  await answer(page, 1, 0);
  await expect.poll(async () => (await rows(paused.session))[0].answers).toEqual(["A"]);

  const exam = await sitExam(page);
  const shared = (await rows(paused.session)).map((row) => row.task);
  expect((await rows(exam)).map((row) => row.task)).toEqual(expect.arrayContaining(shared));
  await page.locator('[role=radiogroup][aria-label^="Zadanie"]').first().getByRole("radio").nth(1).click();
  await expect.poll(async () => (await rows(exam)).flatMap((row) => row.answers), { timeout: 30_000 }).toEqual(["B"]);
  const before = await handIn(page);
  const report = page.url();
  const examRows = await rows(exam);

  // The exam showed every solution; the practice still asks the tasks it hasn't reached.
  await page.goto(paused.url);
  await expect(page.getByRole("button", { name: /Pytanie \d+ z 4/ })).toBeVisible({ timeout: 60_000 });
  if (await region(page, 1).isVisible().catch(() => false)) await next(page);
  await expect(region(page, 2)).toBeVisible({ timeout: 60_000 });
  expect(await solved(page, exam, shared[1])).toBe(true);
  expect(await solved(page, paused.session, shared[1])).toBe(false);
  await answer(page, 2, 2);
  await expect.poll(async () => (await rows(paused.session))[1]).toMatchObject({ delivered: true, answers: ["C"] });

  // After a reload.
  await next(page);
  await page.reload();
  await answer(page, 3, 3);
  await expect.poll(async () => (await rows(paused.session))[2]).toMatchObject({ delivered: true, answers: ["D"] });

  // In a second browser, by the bank's own id, to the end.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies(await page.context().cookies());
  const second = await context.newPage();
  await asSweep(second);
  await second.goto(`/dashboard/training/session/${paused.session}`);
  await answer(second, 4, 0);
  await expect.poll(async () => (await rows(paused.session))[3]).toMatchObject({ delivered: true, answers: ["A"] });
  await second.getByRole("button", { name: /Zakończ|Zobacz wynik|Podsumowanie/ }).first().click();
  await expect.poll(async () => (await newest("practice")).status, { timeout: 30_000 }).toBe("completed");
  await context.close();

  // The exam: its rows untouched, its report the same.
  expect(await rows(exam)).toEqual(examRows);
  await page.goto(report);
  expect(await result(page)).toEqual(before);
});

test("two open practices with the same tasks: each answer lands in its own", async ({ page, context }) => {
  test.setTimeout(300_000);
  const first = await practice(page, 20);
  const second = await practice(page, 20);
  expect(second.session).not.toBe(first.session);
  const order = { first: (await rows(first.session)).map((row) => row.task), second: (await rows(second.session)).map((row) => row.task) };
  // Two tasks in both, neither the one each practice opened on.
  const [one, two] = order.first.slice(1).filter((task) => order.second.indexOf(task) > 0);
  expect(two).toBeTruthy();
  const given = async (session: string) => Object.fromEntries((await rows(session)).filter((row) => row.answers.length).map((row) => [row.task, row.answers]));
  const reach = async (tab: Page, tasks: string[], task: string, option: number) => {
    const n = tasks.indexOf(task) + 1;
    await tab.getByRole("button", { name: /^Pytanie \d+ z \d+/ }).click({ timeout: 60_000 });
    await tab.getByRole("button", { name: new RegExp(`^Pytanie ${n}(,|$)`) }).click();
    await answer(tab, n, option);
  };
  await reach(page, order.second, one, 1);
  await page.goto(first.url);
  await reach(page, order.first, one, 2);
  await reach(page, order.first, two, 3);
  await expect.poll(() => given(first.session)).toEqual({ [one]: ["C"], [two]: ["D"] });
  await expect.poll(() => given(second.session)).toEqual({ [one]: ["B"] });
  // The other one, opened in another tab after a reload, goes on where it was.
  const tab = await context.newPage();
  await asSweep(tab);
  await tab.goto(second.url);
  await reach(tab, order.second, two, 0);
  await expect.poll(() => given(second.session)).toEqual({ [one]: ["B"], [two]: ["A"] });
  expect(await given(first.session)).toEqual({ [one]: ["C"], [two]: ["D"] });
  // Handed in from its own screen: this one only.
  await tab.close();
  const jump = page.getByRole("button", { name: /^Pytanie \d+ z \d+/ });
  await jump.click();
  await page.getByRole("button", { name: "Pytanie 20", exact: true }).click();
  await answer(page, 20, 0);
  await page.getByRole("button", { name: /Zakończ|Zobacz wynik|Podsumowanie/ }).first().click();
  const sure = page.getByRole("dialog").getByRole("button", { name: /Zakończ|Oddaj/ });
  if (await sure.waitFor({ timeout: 4000 }).then(() => true, () => false)) await sure.click();
  await expect.poll(async () => (await db().from("training_sessions").select("id").eq("user_id", sweep.id).eq("status", "in_progress")).data, { timeout: 30_000 }).toEqual([{ id: second.session }]);
});

test("a practice handed in elsewhere: its result, not a retry", async ({ page }) => {
  test.setTimeout(200_000);
  const open = await practice(page, 3);
  await answer(page, 1, 0);
  await next(page);
  await expect(region(page, 2)).toBeVisible({ timeout: 60_000 });
  await page.request.post(`/api/dashboard/sessions/${open.session}/finish`, { headers: { origin: new URL(page.url()).origin } });
  await region(page, 2).getByRole("radio").first().click();
  await page.getByRole("button", { name: /^Sprawdź/ }).click();
  await expect(page.getByText("Ten trening jest już zakończony.")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Sprawdź/ })).toHaveCount(0);
  await expect(page.getByText(NOT_SAVED)).toHaveCount(0);
});
