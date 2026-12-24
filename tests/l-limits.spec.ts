import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * Brief L (9 Dec 2026, director's rule of 12 Dec): a practice question counts when it is delivered, and a practice
 * delivers a task only when the student reaches it: the first with the start, the next once the one before has an
 * answer, a jumped-to one when it is opened. "Powtórz błędy" is offered at the limit only when the server holds a
 * verified mistake, and a review of those never counts, so it runs past the limit.
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only) on the Free plan (100 questions a day).
 * Filling to the limit and the mistakes are rows written through examax-dev's service key (filters {"l_fill": true});
 * everything of the sweep student's practice is removed afterwards. L_SHOTS=<dir> saves the limit line, light and dark.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const DAILY = 100;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
let sweepId = "";
let mathId = "";
let examProfileId = "";
let practiceSession = "";
let filled: { sessionId: string; rows: Array<{ id: string; task_id: string }> } | null = null;

async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/** Everything the spec leaves: the sweep student's sessions (their tasks and attempts go with them), mastery, profile. */
async function reset() {
  const client = db();
  await must(client.from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("user_topic_mastery").delete().eq("user_id", sweepId).select("user_id"));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
}

/** The server's count of today's questions, as `practice_today` keeps it (counting sessions, delivered rows). */
async function deliveredIn(sessionId: string) {
  const rows = await must(db().from("session_tasks").select("id").eq("session_id", sessionId).not("delivered_at", "is", null));
  return (rows as unknown[]).length;
}

/** Every task delivered to the sweep student today, in counting sessions (all of this spec's are). */
async function deliveredToday() {
  const rows = await must(db().from("session_tasks").select("id, training_sessions!inner(user_id)").eq("training_sessions.user_id", sweepId).not("delivered_at", "is", null));
  return (rows as unknown[]).length;
}

/** Published, closed maths tasks the sweep student hasn't had today: the fill's rows. */
async function freshTasks(count: number) {
  const used = ((await must(db().from("session_tasks").select("task_id, training_sessions!inner(user_id)").eq("training_sessions.user_id", sweepId))) as Array<{ task_id: string }>).map((row) => row.task_id);
  const rows = (await must(db().from("tasks").select("id, papers!inner(status, subject_id)").eq("status", "published").eq("papers.status", "published").eq("papers.subject_id", mathId).eq("type", "closed_single").limit(count + used.length))) as Array<{ id: string }>;
  const ids = rows.map((row) => row.id).filter((id) => !used.includes(id)).slice(0, count);
  expect(ids).toHaveLength(count);
  return ids;
}

/** A counting practice of `count` delivered tasks, as if the student had gone through them today. */
async function fill(count: number) {
  const session = (await must(db().from("training_sessions").insert({ user_id: sweepId, exam_profile_id: examProfileId, kind: "practice", mode: "learning", subject_id: mathId, filters: { l_fill: true } }).select("id").single())) as { id: string };
  const ids = await freshTasks(count);
  const rows = (await must(db().from("session_tasks").insert(ids.map((taskId, index) => ({ session_id: session.id, task_id: taskId, position: index + 1, delivered_at: new Date().toISOString() }))).select("id, task_id"))) as Array<{ id: string; task_id: string }>;
  return { sessionId: session.id, rows };
}

/** Sidebar › Zadania dziś: "N z 100". */
const todayQuestions = (page: Page) => page.getByText("Zadania dziś").locator("xpath=../..").getByText(/\d+ z/);

/**
 * A builder with its bar's options set as far as Free allows, as a share link opens it: Zadania (one kind) turns blue.
 * Proporcje (70/30) and Zaplanuj are Pro: on Free the link's split is dropped and the schedule is locked.
 */
const WITH_OPTIONS = `/dashboard/training/new?t=${Buffer.from(JSON.stringify({ v: 1, s: "math", t: ["math.liczby.ulamki-zwykle-i-dziesietne", "math.liczby.potegi-i-pierwiastki"], d: "mixed", m: "learning", n: 10, p: { shares: [70, 30], order: "sequence" }, k: ["choice"] })).toString("base64url")}`;

/** L_SHOTS=<dir>: the builder's bottom bar at the limit, 1440 and 390, light and dark, default and with options set. */
async function shot(page: Page, name: string) {
  if (!process.env.L_SHOTS) return;
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    for (const [variant, url] of [["default", "/dashboard/training/new"], ["options", WITH_OPTIONS]] as const) {
      await page.goto(url);
      const line = page.getByRole("status").filter({ hasText: "Dzisiejszy limit" });
      await expect(line).toBeVisible({ timeout: 60_000 });
      await page.waitForTimeout(800);
      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
        await page.waitForTimeout(300);
        await line.locator("xpath=..").screenshot({ path: `${process.env.L_SHOTS}/${name}-${width}-${variant}-${theme}.png` });
      }
      await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard/training/new");
}

/** Picks the first option of the choice on screen and checks it; waits for the verdict. */
async function answerFirstOption(page: Page) {
  const options = page.getByRole("radiogroup", { name: "Odpowiedzi" });
  await expect(options).toBeVisible({ timeout: 30_000 });
  await options.getByRole("radio").first().click();
  await page.getByRole("button", { name: /^Sprawdź/ }).click();
  await expect(page.getByRole("button", { name: /Następne pytanie|Rozumiem, dalej|Zakończ trening/ })).toBeVisible({ timeout: 30_000 });
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  mathId = ((await must(db().from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  await reset();
  const plan = (await must(db().from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle())) as { plan: string } | null;
  expect(plan?.plan ?? "free").toBe("free");
  const client = db();
  const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  examProfileId = profile.id;
  await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
  await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId).select("user_id"));
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: "http://localhost:3000" }]);
  // The dev toolbar (fixed bottom-right, z-65) and Next's indicator are not the page: hidden from the start, so a
  // click never depends on whether the toolbar was left open.
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
});

test("start 10, answer 2, open the 3rd, leave: 3 questions today, 3 delivered", async ({ page }) => {
  // The builder's own start, asked for 10 single-choice maths tasks, so each can be answered with one click.
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], count: 10, mode: "learning" }) });
  });
  const started = page.waitForResponse((response) => response.url().includes("/api/dashboard/questions") && response.request().method() === "POST");
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const response = await (await started).json();
  practiceSession = response.sessionId;
  expect(response.order).toHaveLength(10);
  expect(response.tasks).toHaveLength(1);
  await page.waitForURL(/\/training\/session\//);

  // Opened: only the first is delivered.
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => deliveredIn(practiceSession)).toBe(1);

  for (const n of [1, 2]) {
    const next = page.waitForResponse((r) => r.url().includes(`/sessions/${practiceSession}/tasks?task=`));
    await answerFirstOption(page);
    // Answered: the next one is fetched now, and counts.
    await next;
    await expect.poll(() => deliveredIn(practiceSession)).toBe(n + 1);
    await page.getByRole("button", { name: /Następne pytanie|Rozumiem, dalej/ }).click();
    await expect(page.getByRole("region", { name: `Pytanie ${n + 1}` })).toBeVisible({ timeout: 30_000 });
  }

  // The 3rd is open, unanswered: nothing beyond it was fetched. Leave.
  await page.waitForTimeout(1500);
  expect(await deliveredIn(practiceSession)).toBe(3);
  await page.getByRole("button", { name: /Zapisz/ }).click();
  await page.waitForURL(/\/training\/history/);
  await expect(todayQuestions(page)).toHaveText(/^3 z/, { timeout: 30_000 });
  expect(await deliveredIn(practiceSession)).toBe(3);
});

test("a map jump fetches only the task it lands on, never its neighbours", async ({ page }) => {
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", kinds: ["closed_single"], count: 5, mode: "learning" }) });
  });
  const started = page.waitForResponse((response) => response.url().includes("/api/dashboard/questions") && response.request().method() === "POST");
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const sessionId = (await (await started).json()).sessionId as string;
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Przejdź do pytania/ }).click();
  await page.getByRole("button", { name: "Pytanie 4", exact: true }).click();
  await expect(page.getByRole("region", { name: "Pytanie 4" })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  // The 1st and the 4th; never the 2nd, 3rd or 5th.
  const positions = async () => ((await must(db().from("session_tasks").select("position").eq("session_id", sessionId).not("delivered_at", "is", null).order("position"))) as Array<{ position: number }>).map((row) => row.position);
  expect(await positions()).toEqual([1, 4]);

  // Answered, the 5th comes; the 4th and 5th answered, handed in with the 2nd and 3rd never reached. The score is out of the whole quiz (five
  // 1-point tasks): the unreached score 0 of their points, as before brief L, and show no content.
  await answerFirstOption(page);
  await expect.poll(positions).toEqual([1, 4, 5]);
  await page.getByRole("button", { name: /Następne pytanie|Rozumiem, dalej/ }).click();
  await expect(page.getByRole("region", { name: "Pytanie 5" })).toBeVisible({ timeout: 30_000 });
  await answerFirstOption(page);
  await page.getByRole("button", { name: /Zakończ trening/ }).click();
  await page.getByRole("button", { name: "Zakończ", exact: true }).click();
  await expect(page.locator("h2#result")).toHaveAttribute("aria-label", /^[0-2] z 5 dobrze, (0|20|40)% punktów$/, { timeout: 30_000 });
  const unreached = page.getByRole("link").filter({ hasText: /bez odpowiedzi/ });
  await expect(unreached).toHaveCount(2);
  for (const row of await unreached.all()) await expect(row).toContainText("0/1");
});

test("at the limit with no mistakes: the new line, and no link", async ({ page }) => {
  // No mistakes on the server: the attempts of the test above go.
  await must(db().from("attempts").delete().eq("user_id", sweepId).select("id"));
  filled = await fill(DAILY - (await deliveredToday()));
  const mistakesRead = page.waitForResponse((r) => r.url().includes("/api/dashboard/practice/mistakes"));
  await page.goto("/dashboard/training/new");
  const line = page.getByRole("status").filter({ hasText: "Dzisiejszy limit zadań wykorzystany. Odnowi się o 00:00." });
  await expect(line).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: /Rozpocznij trening/ })).toHaveCount(0);
  // The mistakes read settles before the line is judged.
  expect(await (await mistakesRead).json()).toEqual([]);
  await page.waitForTimeout(500);
  await expect(line.getByRole("link", { name: "Powtórz błędy" })).toHaveCount(0);
  await shot(page, "limit-line-no-link");
});

test("with verified mistakes: the link, and a review that starts and runs past the limit", async ({ page }) => {
  // Two verified mistakes (graded, wrong) on tasks the student went through today; the count stays at the limit.
  const { sessionId, rows } = filled!;
  await must(db().from("attempts").insert(rows.slice(0, 2).map((row) => ({ user_id: sweepId, task_id: row.task_id, session_id: sessionId, session_task_id: row.id, try_number: 1, answer: { choice: "Z" }, answer_raw: "Z", status: "graded", correct: false, points: 0, marked_by: "sql" }))).select("id"));

  await page.goto("/dashboard/training/new");
  const line = page.getByRole("status").filter({ hasText: "Dzisiejszy limit zadań wykorzystany. Odnowi się o 00:00." });
  await expect(line).toBeVisible({ timeout: 60_000 });
  const link = line.getByRole("link", { name: "Powtórz błędy" });
  await expect(link).toBeVisible({ timeout: 30_000 });
  await shot(page, "limit-line-with-link");

  await link.click();
  await page.waitForURL(/\/training\/review/);
  await page.getByRole("button", { name: "Powtórz błędy" }).click({ timeout: 60_000 });
  await page.waitForURL(/\/training\/session\//, { timeout: 30_000 });
  await expect(page.getByText("Dzisiejszy limit")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 30_000 });
  // It runs: the first is answered and the second arrives, past the day's limit.
  await answerFirstOption(page);
  await page.getByRole("button", { name: /Następne pytanie|Rozumiem, dalej/ }).click();
  await expect(page.getByRole("region", { name: "Pytanie 2" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Dzisiejszy limit")).toHaveCount(0);

  // The review delivered its tasks, and none of them counted: Zadania dziś is still the limit.
  await page.getByRole("button", { name: /Zapisz/ }).click();
  await page.waitForURL(/\/training\/history/);
  await expect(todayQuestions(page)).toHaveText(new RegExp(`^${DAILY} z`), { timeout: 30_000 });
  const review = (await must(db().from("training_sessions").select("id").eq("user_id", sweepId).eq("mode", "review"))) as Array<{ id: string }>;
  expect(review).toHaveLength(1);
  expect(await deliveredIn(review[0].id)).toBe(2);
});
