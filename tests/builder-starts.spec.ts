import type { Page } from "@playwright/test";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";

/*
 * BUILDER (23 Dec 2026): what "Nowy trening" shows is what the training gets. Real starts on examax-dev as the sweep
 * student on Max: one paper, one year, shares, "Tylko nowe" and one kind of question. In each, the slider goes to the
 * most it offers, and the training must hold exactly that many tasks, each once, all of them within what was chosen.
 */

const BASE = "http://localhost:3000";
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let id = "";
let plan = "free";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one browser");
test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the local dev server and the sweep student");
test.describe.configure({ mode: "default" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

async function must<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}
const firstVisit = (state: "done" | "pending") => must(db().from("user_settings").update({ tour_state: state, passkey_prompt_state: state, ai_intro_state: state }).eq("user_id", id));
const clearSessions = async () => {
  for (const table of ["training_sessions", "user_topic_mastery"]) await must(db().from(table).delete().eq("user_id", id));
};
async function clear() {
  await clearSessions();
  await must(db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", id));
  await must(db().from("exam_profiles").delete().eq("user_id", id));
  await firstVisit("pending");
}
test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  id = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await clear();
  plan = (await must<{ plan: string }>(db().from("user_plans").select("plan").eq("user_id", id).single())).plan;
  const exam = await must<{ id: string }>(db().from("exam_profiles").insert({ user_id: id, exam_kind: "e8", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-11", pace: 5, confidence: 1 }).select("id").single());
  await must(db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: exam.id }).eq("id", id));
  await firstVisit("done");
  await must(db().from("user_plans").update({ plan: "max" }).eq("user_id", id));
});
test.afterAll(async () => {
  if (!id) return;
  await clear();
  await must(db().from("user_plans").update({ plan }).eq("user_id", id));
});
test.beforeEach(async ({ page }) => {
  test.setTimeout(150_000);
  await clearSessions();
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});

type Task = { id: string; type: string; number: string; papers: { slug: string; year: number }; task_topics: Array<{ topics: { key: string } }> };
type Filters = { papers?: string[]; years?: number[]; shares?: number[]; split_order?: string; solved?: string; topics?: string[]; topic_keys?: string[] };

const slider = (page: Page) => page.getByRole("slider", { name: "Liczba zadań" });
const dialog = (page: Page, title: string) => page.getByRole("dialog", { name: title });

async function open(page: Page) {
  await page.goto("/dashboard/training/new");
  await expect(slider(page)).toBeVisible({ timeout: 60_000 });
  await page.getByRole("radiogroup", { name: "Poziom trudności" }).getByRole("radio", { name: "Mieszany" }).click();
  await page.waitForLoadState("networkidle");
}

/** The most the builder offers now, chosen; then a real start. The training's tasks in order, and the filters it kept. */
async function startAtMost(page: Page) {
  // The count follows the choice: wait until it has stood still.
  let shown = -1;
  await expect
    .poll(
      async () => {
        const next = Number(await slider(page).getAttribute("aria-valuemax"));
        const still = next === shown;
        shown = next;
        return still;
      },
      { intervals: [1500], timeout: 30_000 },
    )
    .toBe(true);
  expect(shown).toBeGreaterThan(0);
  if (shown > 1) {
    await slider(page).focus();
    await page.keyboard.press("End");
  }
  await expect(slider(page)).toHaveAttribute("aria-valuenow", String(shown));
  const started = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click();
  const { sessionId } = (await (await started).json()) as { sessionId: string };
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 60_000 });
  const rows = await must<Array<{ task_id: string }>>(db().from("session_tasks").select("task_id").eq("session_id", sessionId).order("position"));
  const order = rows.map((row) => row.task_id);
  expect(new Set(order).size, "each task once").toBe(order.length);
  expect(order.length, "the training holds what the builder showed").toBe(shown);
  const tasks = await must<Task[]>(db().from("tasks").select("id, type, number, papers!inner(slug, year), task_topics(topics(key))").in("id", order));
  const { filters } = await must<{ filters: Filters }>(db().from("training_sessions").select("filters").eq("id", sessionId).single());
  return { sessionId, shown, filters, tasks: order.map((taskId) => tasks.find((task) => task.id === taskId)!) };
}

async function choosePaper(page: Page) {
  await page.getByRole("button", { name: "Zadania", exact: true }).click();
  const zadania = dialog(page, "Zadania");
  await zadania.getByRole("button", { name: "Dodaj arkusz" }).click();
  await page.getByRole("listbox", { name: "Arkusze CKE" }).getByRole("option").first().click();
  await page.keyboard.press("Escape");
  await zadania.getByRole("button", { name: /Zapisz zadania/ }).click();
  await expect(zadania).toHaveCount(0);
}

test("one paper: all its tasks, and none from another", async ({ page }) => {
  await open(page);
  await choosePaper(page);
  const { tasks, filters } = await startAtMost(page);
  expect(filters.papers).toHaveLength(1);
  expect(new Set(tasks.map((task) => task.papers.slug))).toEqual(new Set(filters.papers));
});

test("one year: only that year's tasks", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Zadania", exact: true }).click();
  await dialog(page, "Zadania").getByRole("group", { name: "Lata egzaminów" }).getByRole("button", { name: "2024" }).click();
  await dialog(page, "Zadania").getByRole("button", { name: /Zapisz zadania/ }).click();
  const { tasks, filters } = await startAtMost(page);
  expect(filters.years).toEqual([2024]);
  expect(new Set(tasks.map((task) => task.papers.year))).toEqual(new Set([2024]));
});

test("one kind of question: only that kind", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Zadania", exact: true }).click();
  await dialog(page, "Zadania").getByRole("group", { name: "Typy zadań" }).getByRole("button", { name: "Otwarte" }).click();
  await dialog(page, "Zadania").getByRole("button", { name: /Zapisz zadania/ }).click();
  const { tasks } = await startAtMost(page);
  expect(new Set(tasks.map((task) => task.type))).toEqual(new Set(["open_long"]));
});

test("shares, topic after topic: the number shown, the first topic's tasks first", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Proporcje", exact: true }).click();
  const split = dialog(page, "Proporcje");
  for (let n = 0; n < 2; n++) {
    await split.getByRole("button", { name: "Dodaj temat", exact: true }).click();
    await page.getByRole("listbox", { name: "Dodaj temat" }).getByRole("option").first().click();
  }
  const edge = split.getByRole("slider", { name: "Granica tematów 1 i 2" });
  await edge.focus();
  for (let n = 0; n < 4; n++) await page.keyboard.press("ArrowRight");
  const first = Number(await edge.getAttribute("aria-valuenow"));
  expect(first).toBeGreaterThan(50);
  await split.getByLabel("Kolejność").click();
  await page.getByRole("option", { name: "Temat po temacie" }).click();
  await split.getByRole("button", { name: /Zapisz podział/ }).click();
  const { tasks, filters } = await startAtMost(page);
  expect(filters.shares).toEqual([first, 100 - first]);
  expect(filters.split_order).toBe("sequence");
  const keys = (filters.topic_keys ?? filters.topics)!;
  expect(keys).toHaveLength(2);
  const has = (task: Task, key: string) => task.task_topics.some(({ topics }) => topics.key === key || topics.key.startsWith(`${key}.`));
  expect(tasks.every((task) => keys.some((key) => has(task, key)))).toBe(true);
  // A task can belong to both topics; one that is only the second's never comes before one that is only the first's.
  const lastFirst = tasks.findLastIndex((task) => has(task, keys[0]) && !has(task, keys[1]));
  const firstSecond = tasks.findIndex((task) => has(task, keys[1]) && !has(task, keys[0]));
  if (lastFirst >= 0 && firstSecond >= 0) expect(lastFirst).toBeLessThan(firstSecond);
});

test("Tylko nowe: tasks answered before are gone from the number and from the training", async ({ page }) => {
  await open(page);
  await choosePaper(page);
  const before = await startAtMost(page);
  const placed = await must<Array<{ id: string; task_id: string }>>(db().from("session_tasks").select("id, task_id").eq("session_id", before.sessionId).order("position").limit(3));
  await must(db().from("attempts").insert(placed.map((entry) => ({ user_id: id, task_id: entry.task_id, session_id: before.sessionId, session_task_id: entry.id, try_number: 1, is_first: true, answer: { text: "x" }, answer_raw: "x", status: "graded", correct: false, points: 0, time_ms: 1000 }))));

  await open(page);
  if (!(await page.getByText(/^Dostępne: /).count())) await choosePaper(page);
  await page.locator("body").click({ position: { x: 5, y: 5 }, trial: true });
  await page.keyboard.press("v");
  const more = dialog(page, "Ustawienia zaawansowane");
  await more.getByLabel("Rozwiązane wcześniej").click();
  await page.getByRole("option", { name: "Tylko nowe" }).click();
  await more.getByRole("button", { name: /^Zapisz/ }).click();
  const after = await startAtMost(page);
  expect(after.filters.papers).toEqual(before.filters.papers);
  expect(after.filters.solved).toBe("new_only");
  expect(after.shown).toBe(before.shown - placed.length);
  const answered = new Set(placed.map((entry) => entry.task_id));
  expect(after.tasks.some((task) => answered.has(task.id))).toBe(false);
});
