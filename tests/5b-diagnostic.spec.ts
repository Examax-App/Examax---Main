import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * 5b Part B (14 Dec 2026): the diagnostic quiz, one per subject, recorded on the server.
 *
 *   1–3  Start heads its plan with the next subject's diagnostic, one row; the server picks one easy or medium official
 *        task per roadmap topic, closed where it can, and keeps the session with origin "diagnostic" and the profile.
 *   2    Finished, it stays done in a fresh browser: the row moves to the next subject.
 *   5    Its wrong topics go to the front of the roadmap, and a fresh browser reads the same order.
 *   7    1 wrong + 9 unanswered → "Powtórz błędne · 1".
 *   4    A test's open answer self-marked in the report → a user_topic_mastery row on examax-dev.
 *
 * As the sweep student (`examax-dev-as=sweep`), matura basic with maths and Polish. Everything of the sweep student's
 * is removed afterwards. D5B_SHOTS=<dir> saves Start (new account) and the finish screen, light and dark, 1440 and 390.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const BASE = "http://localhost:3000";
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
let sweepId = "";
let examProfileId = "";
let startedAt = "";
let diagnosticSession = "";

async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function reset() {
  const client = db();
  await must(client.from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("user_topic_mastery").delete().eq("user_id", sweepId).select("user_id"));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
  if (startedAt) await client.from("activity_events").delete().eq("user_id", sweepId).gte("created_at", startedAt);
}

async function prepare(page: Page) {
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  await page.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
}

/** A second browser, as on another device: the same cookies, nothing in its storage. */
async function freshPage(context: BrowserContext): Promise<{ page: Page; close: () => Promise<void> }> {
  const fresh = await context.browser()!.newContext({ viewport: { width: 1440, height: 900 } });
  await fresh.addCookies(await context.cookies());
  const page = await fresh.newPage();
  await prepare(page);
  return { page, close: () => fresh.close() };
}

/** The plan's rows on Start, in order. */
const planRows = (page: Page) => page.getByRole("list").filter({ has: page.getByText(/Na start|Następny w roadmapie/) }).first().getByRole("listitem");

async function shots(page: Page, name: string, fullPage = false) {
  const dir = process.env.D5B_SHOTS;
  if (!dir) return;
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${dir}/${name}-${width}-${theme}.png`, fullPage });
    }
  }
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** A share link that opens the builder in test mode (the route below sets what is picked). */
const TEST_BUILDER = `/dashboard/training/new?t=${Buffer.from(JSON.stringify({ v: 1, s: "math", t: ["math.liczby.potegi-i-pierwiastki"], d: "mixed", m: "test", n: 10 })).toString("base64url")}`;

async function startTest(page: Page, override: Record<string, unknown>) {
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", mode: "test", ...override }) });
  });
  const started = page.waitForResponse((response) => response.url().includes("/api/dashboard/questions") && response.request().method() === "POST");
  await page.goto(TEST_BUILDER);
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const response = await (await started).json();
  await page.waitForURL(/\/training\/session\//);
  await page.unroute("**/api/dashboard/questions");
  return response as { sessionId: string; order: Array<{ id: string }> };
}

/** The wrong option of a closed single-choice task: the first key that isn't CKE's. */
async function wrongIndex(taskId: string) {
  const [task, solution] = await Promise.all([
    must(db().from("tasks").select("choices").eq("id", taskId).single()) as Promise<{ choices: Array<{ key: string }> }>,
    must(db().from("task_solutions").select("answer").eq("task_id", taskId).single()) as Promise<{ answer: { choice?: string } }>,
  ]);
  return task.choices.findIndex((choice) => choice.key !== solution.answer.choice);
}

async function goToQuestion(page: Page, n: number) {
  await page.getByRole("button", { name: /Przejdź do pytania/ }).click();
  await page.getByRole("button", { name: `Pytanie ${n}`, exact: true }).click();
  await expect(page.getByRole("region", { name: `Pytanie ${n}` })).toBeVisible({ timeout: 30_000 });
}

/** On the last question: "Zakończ test", and confirm leaving the rest unanswered. */
async function finishTest(page: Page, total: number) {
  // Already there (the answered task is the last one): no jump, which would drop the picked option before it's saved.
  if (!(await page.getByRole("region", { name: `Pytanie ${total}` }).isVisible())) await goToQuestion(page, total);
  await page.getByRole("button", { name: "Zakończ test" }).click();
  const confirm = page.getByRole("button", { name: "Zakończ", exact: true });
  if (await confirm.waitFor({ timeout: 5000 }).then(() => true, () => false)) await confirm.click();
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  await reset();
  startedAt = new Date().toISOString();
  const client = db();
  const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  examProfileId = profile.id;
  await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
  await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId).select("user_id"));
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  await prepare(page);
});

test("1–3, 5: one diagnostic on top; the server's pick; wrong topics to the front; done and the order in a fresh browser", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.goto("/dashboard");
  const rows = planRows(page);
  await expect(rows.first()).toContainText("Quiz diagnostyczny · Matematyka", { timeout: 60_000 });
  await expect(page.getByText(/Quiz diagnostyczny ·/)).toHaveCount(1);
  await shots(page, "5b-start-new");

  const started = page.waitForResponse((response) => response.url().includes("/api/dashboard/questions") && response.request().method() === "POST");
  await rows.first().getByRole("button").first().click();
  const response = await (await started).json();
  diagnosticSession = response.sessionId;
  await page.waitForURL(/\/training\/session\//);

  // The server's pick: origin, profile, official easy/medium tasks, at most 12, closed first.
  const session = (await must(db().from("training_sessions").select("origin, exam_profile_id, mode").eq("id", diagnosticSession).single())) as { origin: string; exam_profile_id: string; mode: string };
  expect(session).toEqual({ origin: "diagnostic", exam_profile_id: examProfileId, mode: "test" });
  const tasks = (await must(db().from("session_tasks").select("position, task_id, tasks!inner(type, difficulty, papers!inner(source_kind))").eq("session_id", diagnosticSession).order("position"))) as unknown as Array<{ position: number; task_id: string; tasks: { type: string; difficulty: string; papers: { source_kind: string } } }>;
  expect(tasks.length).toBeGreaterThan(0);
  expect(tasks.length).toBeLessThanOrEqual(12);
  for (const row of tasks) {
    expect(["easy", "medium"]).toContain(row.tasks.difficulty);
    expect(row.tasks.papers.source_kind).toBe("exam");
  }

  // One wrong answer on a closed single-choice task past the first, preferably one tagged with two curriculum topics
  // (about 40% of the pool), so the reorder can be seen to move only the row's own topic. The rest left unanswered.
  const tags = (await must(db().from("task_topics").select("task_id, topics!inner(key)").in("task_id", tasks.map((row) => row.task_id)))) as unknown as Array<{ task_id: string; topics: { key: string } }>;
  const curriculumKeys = (taskId: string) => [...new Set(tags.filter((tag) => tag.task_id === taskId).map((tag) => tag.topics.key.split(".").slice(0, 3).join(".")))];
  const closed = [...tasks].reverse().filter((row) => row.tasks.type === "closed_single" && row.position > 1);
  const target = closed.find((row) => curriculumKeys(row.task_id).length > 1) ?? closed[0];
  expect(target, "a closed single-choice task past the first").toBeTruthy();
  const twoTopics = curriculumKeys(target.task_id).length > 1;
  if (!twoTopics) test.info().annotations.push({ type: "note", description: "no two-topic closed task in this pick: the one-topic check only" });
  await goToQuestion(page, target.position);
  const options = page.getByRole("radiogroup", { name: "Odpowiedzi" });
  const wrong = options.getByRole("radio").nth(await wrongIndex(target.task_id));
  await wrong.click();
  await expect(wrong).toBeChecked();
  if (target.position < tasks.length) {
    await page.getByRole("button", { name: "Dalej" }).click();
    // Saved: the map counts it.
    await expect(page.getByRole("button", { name: /odpowiedzi: 1\. Przejdź do pytania/ })).toBeVisible({ timeout: 30_000 });
  }
  await finishTest(page, tasks.length);

  // The finish: the roadmap now starts from the wrong topic.
  const heading = page.getByRole("heading", { level: 1, name: /^Roadmapa zaczyna od: / });
  await expect(heading).toBeVisible({ timeout: 60_000 });
  // The front is the wrong row's own topic, the one its label shows, never another of the task's tags.
  const wrongRow = page.getByRole("link").filter({ hasText: new RegExp(`^${target.position}\\. `) });
  const rowTopic = ((await wrongRow.locator("p").first().textContent()) ?? "").split(" · ")[0].trim();
  await expect(heading).toHaveText(`Roadmapa zaczyna od: ${rowTopic}`);
  await expect(page.getByText("Twoja roadmapa jest gotowa")).toHaveCount(0);
  await shots(page, "5b-finish", true);

  // The order reaches examax-dev (user_topic_prefs priorities).
  const front = async () => ((await must(db().from("user_topic_prefs").select("priority, topics!inner(key)").eq("exam_profile_id", examProfileId).eq("priority", 0))) as unknown as Array<{ topics: { key: string } }>)[0]?.topics.key ?? null;
  await expect.poll(front, { timeout: 30_000 }).not.toBeNull();
  const frontKey = (await front())!;
  // A two-topic task moved one topic: the front is one of its tags, and its other tags are not at the front.
  if (twoTopics) {
    const keys = curriculumKeys(target.task_id);
    expect(keys).toContain(frontKey);
    const others = keys.filter((key) => key !== frontKey);
    const othersAtFront = (await must(db().from("user_topic_prefs").select("priority, topics!inner(key)").eq("exam_profile_id", examProfileId).in("topics.key", others).eq("priority", 0))) as unknown[];
    expect(othersAtFront).toHaveLength(0);
  }
  await expect.poll(async () => (await must(db().from("training_sessions").select("status").eq("id", diagnosticSession).single()) as { status: string }).status, { timeout: 30_000 }).toBe("completed");

  // A fresh browser: maths is done (Polish is next), and the roadmap reads the same front.
  const other = await freshPage(context);
  try {
    await other.page.goto("/dashboard");
    await expect(planRows(other.page).first()).toContainText("Quiz diagnostyczny · Polski", { timeout: 60_000 });
    // In the plan; the finished quiz itself stands in Ostatnio.
    await expect(planRows(other.page).filter({ hasText: "Quiz diagnostyczny · Matematyka" })).toHaveCount(0);
    // The store as this browser keeps it (per account: examax:dashboard:v1:<user id>).
    const priority = () => other.page.evaluate(({ profile, key, user }) => JSON.parse(localStorage.getItem(`examax:dashboard:v1:${user}`) ?? "{}").topicPrefs?.[profile]?.[key]?.priority ?? null, { profile: examProfileId, key: frontKey, user: sweepId });
    await expect.poll(priority, { timeout: 30_000 }).toBe(0);
  } finally {
    await other.close();
  }
});

test("7: 1 wrong + 9 unanswered → Powtórz błędne · 1", async ({ page }) => {
  test.setTimeout(180_000);
  const { order } = await startTest(page, { kinds: ["closed_single"], count: 10 });
  expect(order).toHaveLength(10);
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 30_000 });
  // order[].id is the task's id (sessionOrder).
  await page.getByRole("radiogroup", { name: "Odpowiedzi" }).getByRole("radio").nth(await wrongIndex(order[0].id)).click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await finishTest(page, 10);
  await expect(page.getByRole("button", { name: "Powtórz błędne · 1" })).toBeVisible({ timeout: 60_000 });
});

test("4: an open answer self-marked in the test's report → a mastery row on examax-dev", async ({ page }) => {
  test.setTimeout(180_000);
  await must(db().from("user_topic_mastery").delete().eq("user_id", sweepId).select("user_id"));
  // One open maths task with a single answer field, so the answer is one typed value.
  const candidates = (await must(db().from("tasks").select("id, answer_spec, papers!inner(status, subjects!inner(code))").eq("type", "open_short").eq("status", "published").eq("papers.status", "published").eq("papers.subjects.code", "math").limit(200))) as unknown as Array<{ id: string; answer_spec: { blanks?: unknown[] } | null }>;
  const single = candidates.find((task) => (task.answer_spec?.blanks?.length ?? 0) === 1);
  expect(single, "an open maths task with one blank").toBeTruthy();
  await startTest(page, { taskIds: [single!.id], count: 1 });
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 30_000 });
  // Whatever the task asks for: every field it has (gaps, or the one answer box).
  const fields = page.getByRole("region", { name: "Pytanie 1" }).getByRole("textbox");
  await expect.poll(() => fields.count(), { timeout: 30_000 }).toBeGreaterThan(0);
  for (const field of await fields.all()) {
    await field.click();
    await page.keyboard.type("12");
  }
  const finished = page.waitForResponse((response) => /\/sessions\/[^/]+\/finish/.test(response.url()));
  await page.getByRole("button", { name: "Zakończ test" }).click();
  const confirm = page.getByRole("button", { name: "Zakończ", exact: true });
  if (await confirm.waitFor({ timeout: 5000 }).then(() => true, () => false)) await confirm.click();
  // The answer reached the server before the hand-in: it waits for its mark, it isn't "unanswered".
  expect(((await (await finished).json()) as { results: Array<{ status: string }> }).results[0].status).not.toBe("unanswered");

  // The report: the open answer waits "do oceny" (never ✗), then is marked against CKE's criteria, in full.
  const row = page.getByRole("button", { name: /do oceny/ });
  await expect(row).toBeVisible({ timeout: 60_000 });
  // Nothing graded yet: the hero counts what waits, never "0 / 0".
  await expect(page.getByRole("heading", { name: "Do oceny: 1" })).toBeVisible();
  await expect(page.getByText("/ 0 dobrze")).toHaveCount(0);
  await row.click();
  // Every row of CKE's criteria at its top mark (a task of several parts has one row each; the points count once all are picked).
  const panel = page.getByRole("region", { name: "Oceń się według zasad CKE" });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  for (let round = 0; round < 10; round++) {
    const open = panel.getByRole("radiogroup").filter({ hasNot: page.getByRole("radio", { checked: true }) });
    if (!(await open.count())) break;
    await open.first().getByRole("radio").last().click();
  }
  await expect(page.getByRole("button", { name: /do oceny/ })).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => ((await must(db().from("user_topic_mastery").select("topic_id").eq("user_id", sweepId))) as unknown[]).length, { timeout: 30_000 }).toBeGreaterThan(0);
});
