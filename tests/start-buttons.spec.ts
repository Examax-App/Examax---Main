import type { Locator, Page, Route } from "@playwright/test";
import { sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";
import { asSweep, db, sweep, sweepTutor } from "./sweepTutor";

/*
 * Every button that starts a training (24 Dec 2026): it loads in place, its page stays until question 1 is on the
 * screen, one start whatever is pressed; refused, it works again; a student who leaves meanwhile isn't pulled back.
 * As the sweep student, with one finished maths training of wrong answers.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const START = /\/api\/dashboard\/(questions|papers\/[^/]+\/start)$/;
const FAILED = "Nie udało się wczytać zadań. Spróbuj ponownie.";
const question = (page: Page) => page.getByRole("region", { name: "Pytanie 1" });
let finished = "";

async function must<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
}
/** Trainings started since the finished one. */
const started = async () => ((await must(db().from("training_sessions").select("id").eq("user_id", sweep.id).neq("id", finished))) as unknown[]).length;

test.beforeEach(async () => {
  const client = db();
  // Whatever an earlier spec's onboarding left.
  await must(client.from("user_settings").update({ difficulty: "mixed" }).eq("user_id", sweep.id).select("user_id"));
  await must(client.from("training_sessions").delete().eq("user_id", sweep.id).select("id"));
  const subject = ((await must(client.from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  const tasks = (await must(client.from("tasks").select("id, papers!inner(subject_id, status, source_kind, exams!inner(code))").eq("status", "published").eq("type", "closed_single").eq("papers.status", "published").eq("papers.source_kind", "exam").eq("papers.subject_id", subject).eq("papers.exams.code", "mp").order("id").limit(5))) as Array<{ id: string }>;
  const at = (minutes: number) => new Date(Date.now() - 86_400_000 + minutes * 60_000).toISOString();
  const session = (await must(client.from("training_sessions").insert({ user_id: sweep.id, subject_id: subject, exam_profile_id: sweep.profileId, kind: "practice", mode: "learning", status: "completed", title: "Seria", origin: "custom", filters: { topic_keys: [], difficulty: "mixed" }, started_at: at(0), finished_at: at(10) }).select("id").single())) as { id: string };
  finished = session.id;
  const placed = (await must(client.from("session_tasks").insert(tasks.map((task, n) => ({ session_id: session.id, task_id: task.id, position: n + 1, delivered_at: at(n), revealed_at: at(n + 1) }))).select("id, task_id"))) as Array<{ id: string; task_id: string }>;
  await must(client.from("attempts").insert(placed.map((row, n) => ({ user_id: sweep.id, task_id: row.task_id, session_id: session.id, session_task_id: row.id, try_number: 1, answer: { choice: "A" }, answer_raw: "A", status: "graded", correct: false, points: 0, time_ms: 30_000, created_at: at(n + 1) }))).select("id"));
});

/** Starts wait `ms` on their way to the bank. */
const slow = (page: Page, ms = 2500) =>
  page.route(START, async (route: Route) => {
    await new Promise((resolve) => setTimeout(resolve, ms));
    await route.continue();
  });

/** From now on, every 30 ms: whether the screen ever showed neither the page it was on (`marker` in it) nor question 1. */
const watch = (page: Page, marker: string) =>
  page.evaluate((text) => {
    const seen = { bare: 0, page: 0 };
    (window as unknown as { seen: typeof seen }).seen = seen;
    window.setInterval(() => {
      if (document.querySelector('[aria-label="Pytanie 1"]')) return;
      if (document.body.innerText.includes(text)) seen.page += 1;
      else seen.bare += 1;
    }, 30);
  }, marker);
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: { bare: number; page: number } }).seen);

async function open(page: Page, path: string) {
  await asSweep(page);
  // Run after run the payment check meets its own limit, and an answer nobody reads never counts as finished here.
  await page.route("**/api/stripe/sync", (route) => route.fulfill({ status: 429, body: "" }));
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** Presses twice and once more by keyboard: it loads at the same width, the page stays, then question 1; one training. */
async function starts(page: Page, button: Locator, marker: string) {
  await expect(button).toBeVisible({ timeout: 60_000 });
  await slow(page);
  await button.hover();
  const width = (await button.boundingBox())!.width;
  await watch(page, marker);
  await button.dblclick();
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expect(button.locator("svg.animate-spin")).toBeVisible();
  expect((await button.boundingBox())!.width).toBeCloseTo(width, 0);
  await button.press("Enter");
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  const { bare, page: stayed } = await seen(page);
  expect(stayed).toBeGreaterThan(30);
  expect(bare, "never a bare page or a skeleton").toBe(0);
  expect(await started()).toBe(1);
}

const main = (page: Page) => page.locator("main");
const PLACES: Array<{ name: string; path: string | (() => string); marker: string; button: (page: Page) => Locator | Promise<Locator> }> = [
  { name: "Start: the plan's own button", path: "/dashboard", marker: "Plan na dziś", button: (page) => main(page).getByRole("button", { name: "Zacznij", exact: true }).first() },
  { name: "Start: a row of the plan", path: "/dashboard", marker: "Plan na dziś", button: (page) => main(page).locator("li").getByRole("button", { name: /Do powtórki/ }) },
  { name: "Polecane: a row", path: "/dashboard/training/recommended", marker: "Polecane", button: (page) => main(page).locator("li").getByRole("button", { name: "Zacznij", exact: true }).first() },
  { name: "Do powtórki: the page's button", path: "/dashboard/training/review", marker: "Ostatnie błędy", button: (page) => main(page).getByRole("button", { name: "Powtórz błędy" }) },
  { name: "Do powtórki: a topic's row", path: "/dashboard/training/review", marker: "Ostatnie błędy", button: (page) => main(page).locator("tbody").getByRole("button", { name: "Powtórz", exact: true }).first() },
  { name: "a subject's next step", path: "/dashboard/subjects/polish", marker: "Następny krok", button: (page) => page.getByRole("region", { name: "Następny krok" }).getByRole("button", { name: "Zacznij" }) },
  { name: "a topic's popup in Roadmapa", path: "/dashboard/roadmap/chapters?subject=math", marker: "Roadmapa", button: async (page) => {
    await main(page).getByRole("button", { name: "Opcje: Procenty" }).click();
    await page.getByRole("menuitem", { name: "Ćwicz ten temat" }).click();
    const popup = page.getByRole("dialog");
    await popup.getByRole("radio", { name: /Trening/ }).click();
    return popup.getByRole("button", { name: /^Rozpocznij/ });
  } },
  { name: "the library's preview", path: "/dashboard/training", marker: "Rozpocznij trening", button: async (page) => {
    await main(page).getByRole("button", { name: "Podgląd: Wzory skróconego mnożenia" }).click();
    return page.getByRole("dialog").getByRole("button", { name: "Rozpocznij trening" });
  } },
  { name: "the report's next step", path: () => `/dashboard/training/${finished}`, marker: "Podsumowanie", button: (page) => main(page).getByRole("button", { name: /Powtórz błędne/ }) },
  { name: "practice detail: again from the start", path: () => `/dashboard/training/${finished}`, marker: "Podsumowanie", button: (page) => page.getByRole("button", { name: "Rozwiąż od nowa" }) },
  { name: "a paper as a training", path: "/dashboard/simulations", marker: "Rozwiąż jako trening", button: async (page) => {
    await main(page).getByRole("button", { name: /matematyka · poziom podstawowy/ }).first().click();
    return page.getByRole("dialog").getByRole("button", { name: "Rozwiąż jako trening" });
  } },
  { name: "the assistant panel's suggestion", path: "/dashboard/progress", marker: "W czym mogę dziś pomóc?", button: async (page) => {
    await page.getByRole("button", { name: /Korepetytor/ }).last().click();
    return page.locator("li", { has: page.locator("button") }).filter({ hasText: /Quiz|Trening|diagnostyczny/ }).getByRole("button").last();
  } },
];

for (const place of PLACES)
  test(`loads in place, then question 1: ${place.name}`, async ({ page }) => {
    test.setTimeout(150_000);
    await open(page, typeof place.path === "string" ? place.path : place.path());
    await starts(page, await place.button(page), place.marker);
  });

test("a topic with no task at the student's usual level starts at the mixed one", async ({ page }) => {
  test.setTimeout(150_000);
  // As the onboarding sets it for a student who isn't confident; basic Matura has no easy task on percentages.
  await must(db().from("user_settings").update({ difficulty: "easy" }).eq("user_id", sweep.id).select("user_id"));
  try {
    const asked: Array<{ difficulty: string; status: number }> = [];
    page.on("response", (response) => {
      if (START.test(new URL(response.url()).pathname)) asked.push({ difficulty: (response.request().postDataJSON() as { difficulty: string }).difficulty, status: response.status() });
    });
    await open(page, "/dashboard/roadmap/chapters?subject=math");
    const button = await PLACES.find((place) => place.name.includes("popup"))!.button(page);
    await expect(page.getByRole("dialog").getByText("Poziom: łatwy")).toBeVisible();
    await button.click();
    await expect(question(page)).toBeVisible({ timeout: 60_000 });
    expect(asked).toEqual([{ difficulty: "easy", status: 404 }, { difficulty: "mixed", status: 200 }]);
    await expect(page.getByText("Nie ma jeszcze zadań dla tych ustawień.")).toHaveCount(0);
    expect(await started()).toBe(1);
  } finally {
    await db().from("user_settings").update({ difficulty: "mixed" }).eq("user_id", sweep.id);
  }
});

test("a failed start: the message, the button again, and the next press starts one training", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, "/dashboard/training/review");
  const button = main(page).getByRole("button", { name: "Powtórz błędy" });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await page.route(START, (route) => route.fulfill({ status: 502, body: "" }));
  await button.click();
  await expect(page.getByText(FAILED)).toBeVisible({ timeout: 30_000 });
  await expect(button).not.toHaveAttribute("aria-busy", "true");
  await expect(button).toBeFocused();
  expect(await started()).toBe(0);
  await page.unroute(START);
  await button.press("Enter");
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  expect(await started()).toBe(1);
});

test("while one starts, another start button and the N key do nothing", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, "/dashboard/training/review");
  const button = main(page).getByRole("button", { name: "Powtórz błędy" });
  const other = main(page).getByRole("button", { name: "Powtórz tematy" });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await slow(page);
  await button.click();
  await other.click();
  await expect(other).not.toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog", { name: "Nowy trening" })).toHaveCount(0);
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
  expect(await started()).toBe(1);
});

test("leaving by the menu while it loads: the student stays where they went, and can start there", async ({ page }) => {
  test.setTimeout(150_000);
  await open(page, "/dashboard/training/review");
  const button = main(page).getByRole("button", { name: "Powtórz błędy" });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  await slow(page, 4000);
  await button.click();
  await page.locator('a[href="/dashboard/roadmap"]').first().click();
  await expect(page).toHaveURL(/\/dashboard\/roadmap$/, { timeout: 30_000 });
  await expect.poll(started, { timeout: 30_000 }).toBe(1);
  await page.waitForTimeout(4000);
  await expect(page).toHaveURL(/\/dashboard\/roadmap$/);
  await expect(question(page)).toHaveCount(0);
  // Nothing is left loading: a start on the new page works.
  await page.unroute(START);
  await page.locator('a[href="/dashboard/training/recommended"], a[href="/dashboard/training"]').first().click();
  await page.goto("/dashboard/training/recommended");
  await main(page).locator("li").getByRole("button", { name: "Zacznij", exact: true }).first().click();
  await expect(question(page)).toBeVisible({ timeout: 60_000 });
});

test("B: Free copies the link, and it opens for someone else with the same settings", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await open(page, "/dashboard/training/new");
  const form = page.getByRole("dialog", { name: "Nowy trening" });
  // The link carries the settings, not the name: the level and the count, both away from the form's own.
  const level = (dialog: Locator) => dialog.getByRole("radiogroup", { name: "Poziom trudności" }).getByRole("radio", { checked: true });
  const count = (dialog: Locator) => dialog.getByRole("slider", { name: "Liczba zadań" });
  await form.getByRole("radiogroup", { name: "Poziom trudności" }).getByRole("radio", { name: "Mieszany" }).click();
  await count(form).focus();
  await count(form).press("Home");
  for (let n = 0; n < 2; n += 1) await count(form).press("ArrowRight");
  const sent = { level: await level(form).innerText(), count: await count(form).getAttribute("aria-valuenow") };
  await form.getByRole("button", { name: "Udostępnij", exact: true }).click();
  const share = page.getByRole("dialog", { name: "Udostępnij" });
  await expect(share.getByText(/\bPro\b/)).toHaveCount(0);
  await share.getByRole("button", { name: "Kopiuj link" }).click();
  await expect(share.getByRole("button", { name: "Skopiowano" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(await share.getByLabel("Link do treningu").inputValue());
  // Someone else: a browser with nothing of the first one's, as the shared dev student.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: "http://localhost:3000" }]);
  const second = await context.newPage();
  await second.goto(link);
  const theirs = second.getByRole("dialog", { name: "Nowy trening" });
  await expect(level(theirs)).toHaveText(sent.level, { timeout: 60_000 });
  await expect(count(theirs)).toHaveAttribute("aria-valuenow", sent.count!);
  await context.close();
});
