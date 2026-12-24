import type { BrowserContext, Page, Response } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * H1 (14 Dec 2026): the practice history follows the student to any browser (lib/dashboard/history.ts, my_history with
 * p_before, migration 20261214180000_history_paging).
 *
 *   1  A test practice (one right, one wrong, one open self-marked, one task never reached) and a handed-in sitting,
 *      then a fresh browser: Ostatnia praca lists both by title, the report has the same answers and score, the topic
 *      page the same counts; the task never reached reads "bez odpowiedzi" and its content never crosses the network.
 *      A reload in the first browser adds nothing twice, and the restore records nothing on examax-dev.
 *   2  Paging: 35 sessions → 20 restored, 35 once the list reaches its end.
 *   4  One open task in two restored sessions: self-marked in the older one's report, only the older attempt is marked.
 *   3  The read cost of the first history request for the dev student (reported as an annotation).
 *
 * As the sweep student (`examax-dev-as=sweep`), matura basic. Everything of the sweep student's is removed afterwards.
 * H1_SHOTS=<dir> saves Ostatnia praca and the topic page in the fresh browser, light and dark, 1440 and 390.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const BASE = "http://localhost:3000";
const TOPIC = "math.planimetria.pola-i-obwody-figur";
const PAPER = "matura-2025-05-mat-pp";
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
let sweepId = "";
let examProfileId = "";
let startedAt = "";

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

const isHistory = (response: Response) => {
  const url = new URL(response.url());
  return url.pathname === "/api/dashboard/me" && url.searchParams.get("parts") === "history" && response.request().method() === "GET";
};

/** The store as this browser keeps it (per account). */
const stored = (page: Page) => page.evaluate((user) => JSON.parse(localStorage.getItem(`examax:dashboard:v1:${user}`) ?? "{}"), sweepId) as Promise<{ practices: Array<{ id: string; bankSessionId?: string; title: string; topicIds: string[]; answers: Record<string, { value: string; correct: boolean; points: number; self?: boolean; pending?: boolean }> }>; simulations: Array<{ id: string; bankSessionId?: string }> }>;

async function shots(page: Page, name: string) {
  const dir = process.env.H1_SHOTS;
  if (!dir) return;
  for (const [width, height] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${dir}/${name}-${width}-${theme}.png` });
    }
  }
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
  await page.setViewportSize({ width: 1440, height: 900 });
}

/** The builder in test mode, its pick replaced by these tasks. */
async function startTest(page: Page, taskIds: string[]) {
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "math", topicKeys: [], difficulty: "mixed", mode: "test", taskIds, count: taskIds.length }) });
  });
  const started = page.waitForResponse((response) => response.url().includes("/api/dashboard/questions") && response.request().method() === "POST");
  const link = Buffer.from(JSON.stringify({ v: 1, s: "math", t: [TOPIC], d: "mixed", m: "test", n: taskIds.length })).toString("base64url");
  await page.goto(`/dashboard/training/new?t=${link}`);
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const response = (await (await started).json()) as { sessionId: string; order: Array<{ id: string }> };
  await page.waitForURL(/\/training\/session\//);
  await page.unroute("**/api/dashboard/questions");
  return response;
}

async function goToQuestion(page: Page, n: number) {
  if (await page.getByRole("region", { name: `Pytanie ${n}` }).isVisible()) return;
  await page.getByRole("button", { name: /Przejdź do pytania/ }).click();
  await page.getByRole("button", { name: `Pytanie ${n}`, exact: true }).click();
  await expect(page.getByRole("region", { name: `Pytanie ${n}` })).toBeVisible({ timeout: 30_000 });
}

/** CKE's key for a closed single-choice task, and the index of its right and of a wrong option. */
async function options(taskId: string) {
  const [task, solution] = await Promise.all([
    must(db().from("tasks").select("choices").eq("id", taskId).single()) as Promise<{ choices: Array<{ key: string }> }>,
    must(db().from("task_solutions").select("answer").eq("task_id", taskId).single()) as Promise<{ answer: { choice?: string } }>,
  ]);
  return { right: task.choices.findIndex((choice) => choice.key === solution.answer.choice), wrong: task.choices.findIndex((choice) => choice.key !== solution.answer.choice) };
}

/** Published official tasks of one type whose primary topic sits under TOPIC. */
async function tasksOf(type: string, limit: number) {
  const rows = (await must(
    db().from("tasks").select("id, answer_spec, task_topics!inner(is_primary, topics!inner(key)), papers!inner(status, source_kind, subjects!inner(code))").eq("type", type).eq("status", "published").eq("papers.status", "published").eq("papers.source_kind", "exam").eq("papers.subjects.code", "math").eq("task_topics.is_primary", true).like("task_topics.topics.key", `${TOPIC}%`).limit(100),
  )) as unknown as Array<{ id: string; answer_spec: { blanks?: unknown[] } | null }>;
  return type === "open_short" ? rows.filter((row) => (row.answer_spec?.blanks?.length ?? 0) === 1).slice(0, limit) : rows.slice(0, limit);
}

/** What the restore must never touch: the student's deliveries and attempts on examax-dev. */
async function footprint() {
  const sessions = ((await must(db().from("training_sessions").select("id").eq("user_id", sweepId))) as Array<{ id: string }>).map((row) => row.id);
  if (!sessions.length) return { delivered: 0, attempts: 0 };
  const delivered = ((await must(db().from("session_tasks").select("id").in("session_id", sessions).not("delivered_at", "is", null))) as unknown[]).length;
  const attempts = ((await must(db().from("attempts").select("id").in("session_id", sessions))) as unknown[]).length;
  return { delivered, attempts };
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

test("1: a practice and a sitting come back in a fresh browser, as they were, and nothing is recorded by the restore", async ({ page, context }) => {
  test.setTimeout(420_000);
  const closed = await tasksOf("closed_single", 4);
  const open = await tasksOf("open_short", 1);
  expect(closed, "four closed tasks under the topic").toHaveLength(4);
  expect(open, "one open task with one blank under the topic").toHaveLength(1);

  // ── The practice, five tasks: the first shown and left, the second never reached, then one right, one wrong and the
  // open one. An answer fetches the next task (delivering it), so the one never reached is the one after an unanswered one.
  const { sessionId, order } = await startTest(page, [...closed.map((task) => task.id), open[0].id]);
  expect(order).toHaveLength(5);
  const ids = order.map((row) => row.id);
  expect(ids.indexOf(open[0].id) + 1, "the open task among the last three").toBeGreaterThanOrEqual(3);
  const skipId = ids[1];
  let right = true;
  for (const position of [3, 4, 5]) {
    await goToQuestion(page, position);
    const region = page.getByRole("region", { name: `Pytanie ${position}` });
    if (ids[position - 1] === open[0].id) {
      const fields = region.getByRole("textbox");
      await expect.poll(() => fields.count(), { timeout: 30_000 }).toBeGreaterThan(0);
      for (const field of await fields.all()) {
        await field.click();
        await page.keyboard.type("12");
      }
    } else {
      const { right: good, wrong } = await options(ids[position - 1]);
      await region.getByRole("radiogroup", { name: "Odpowiedzi" }).getByRole("radio").nth(right ? good : wrong).click();
      right = false;
    }
    // Test mode keeps an answer on "Dalej" (the last one on "Zakończ test").
    if (position < 5) {
      const saved = page.waitForResponse((response) => response.url().includes("/api/dashboard/attempts") && response.request().method() === "POST", { timeout: 15_000 });
      await page.getByRole("button", { name: "Dalej" }).click();
      await saved;
    }
  }
  const finished = page.waitForResponse((response) => /\/sessions\/[^/]+\/finish/.test(response.url()));
  await page.getByRole("button", { name: "Zakończ test" }).click();
  const confirm = page.getByRole("button", { name: "Zakończ", exact: true });
  if (await confirm.waitFor({ timeout: 5000 }).then(() => true, () => false)) await confirm.click();
  await finished;
  // The task never reached was never delivered.
  expect(((await must(db().from("session_tasks").select("delivered_at").eq("session_id", sessionId).eq("task_id", skipId).single())) as { delivered_at: string | null }).delivered_at).toBeNull();
  expect(((await must(db().from("attempts").select("id").eq("session_id", sessionId))) as unknown[]).length).toBe(3);

  // The open answer marked against CKE's criteria, at its top mark.
  const pendingRow = page.getByRole("button", { name: /do oceny/ });
  await expect(pendingRow).toBeVisible({ timeout: 60_000 });
  await pendingRow.click();
  const panel = page.getByRole("region", { name: "Oceń się według zasad CKE" });
  await expect(panel).toBeVisible({ timeout: 30_000 });
  for (let round = 0; round < 10; round++) {
    const unpicked = panel.getByRole("radiogroup").filter({ hasNot: page.getByRole("radio", { checked: true }) });
    if (!(await unpicked.count())) break;
    await unpicked.first().getByRole("radio").last().click();
  }
  await expect(page.getByRole("button", { name: /do oceny/ })).toHaveCount(0, { timeout: 30_000 });
  await expect.poll(async () => ((await must(db().from("attempts").select("marked_by").eq("session_id", sessionId).eq("marked_by", "self"))) as unknown[]).length, { timeout: 30_000 }).toBe(1);

  // ── The sitting: one answer typed, handed in.
  await page.goto(`/dashboard/simulations?paper=${PAPER}`);
  await page.getByRole("button", { name: "Przejdź do arkusza" }).dispatchEvent("click");
  await page.getByRole("button", { name: "Rozpocznij egzamin" }).first().dispatchEvent("click");
  const sheetField = page.locator("textarea").first();
  await sheetField.waitFor({ timeout: 60_000 });
  await sheetField.fill("12");
  await page.waitForResponse((response) => response.url().includes("/api/dashboard/attempts") && response.request().method() === "POST", { timeout: 15_000 });
  await page.getByRole("button", { name: /^Oddaj/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
  await page.waitForURL(/\/report/, { timeout: 60_000 });
  const sitting = ((await must(db().from("training_sessions").select("id, status, exam_profile_id").eq("user_id", sweepId).eq("kind", "simulation"))) as Array<{ id: string; status: string; exam_profile_id: string | null }>)[0];
  expect(sitting.status).not.toBe("in_progress");
  // Saved with the student's exam profile: a refused one starts the sitting without it (startForProfile), unnoticed otherwise.
  expect(examProfileId, "the sweep student's exam profile").toBeTruthy();
  expect(sitting.exam_profile_id).toBe(examProfileId);

  // What the first browser shows: the practice's title, answers, report rows and the topic's counts.
  const here = await stored(page);
  const practice = here.practices.find((entry) => entry.bankSessionId === sessionId)!;
  expect(practice, "the practice knows its bank session").toBeTruthy();
  await page.goto(`/dashboard/training/${practice.id}`);
  // The report: its score heading and its task rows.
  const score = page.getByRole("heading", { level: 2, name: /dobrze/ });
  await expect(score).toBeVisible({ timeout: 30_000 });
  // Its digits roll in: the heading's name says the score ("2 z 5 dobrze, 40% punktów").
  const scoreName = (await score.getAttribute("aria-label")) ?? "";
  expect(scoreName).toMatch(/z 5 dobrze/);
  const answersList = page.getByRole("heading", { level: 2, name: "Zadania" }).locator("xpath=following::ul[1]");
  await page.waitForTimeout(1500);
  const reportRows = (await answersList.innerText()).trim();
  const topicId = practice.topicIds[0];
  await page.goto(`/dashboard/roadmap/topics/${topicId}`);
  const strip = page.getByText("Poprawność", { exact: true }).locator("xpath=ancestor::*[.//*[text()='Odpowiedzi']][1]");
  await expect(strip).toBeVisible({ timeout: 30_000 });
  // Its figures may roll in: read once they are still.
  await page.waitForTimeout(1500);
  const topicCounts = (await strip.innerText()).trim();

  const before = await footprint();

  // ── A fresh browser.
  const other = await freshPage(context);
  try {
    const history = other.page.waitForResponse(isHistory, { timeout: 60_000 });
    await other.page.goto("/dashboard/recent");
    const body = (await (await history).json()) as { sessions: Array<{ id: string; tasks: Array<{ taskId: string; reveal: unknown; attempt: unknown }> }>; tasks: Record<string, unknown> };
    // The task never reached: a slot (its id and place), no content, no solution, no attempt.
    expect(body.tasks[skipId]).toBeUndefined();
    const slot = body.sessions.find((session) => session.id === sessionId)!.tasks.find((row) => row.taskId === skipId)!;
    expect(slot.reveal).toBeNull();
    expect(slot.attempt).toBeNull();

    // Ostatnia praca: both, by title.
    const practiceLink = other.page.locator(`a[href="/dashboard/training/${sessionId}"]`);
    await expect(practiceLink).toHaveCount(1, { timeout: 30_000 });
    await expect(practiceLink).toContainText(practice.title);
    await expect(other.page.locator(`a[href="/dashboard/simulations/attempt/${sitting.id}/report"]`)).toContainText("Matura 2025 · maj · matematyka");
    await shots(other.page, "h1-recent");

    // The same answers, score and report rows.
    // The store is written to this browser's storage a beat after the restore.
    await expect.poll(async () => (await stored(other.page)).practices?.some((entry) => entry.id === sessionId) ?? false, { timeout: 15_000 }).toBe(true);
    const there = await stored(other.page);
    const restored = there.practices.find((entry) => entry.id === sessionId)!;
    expect(restored.title).toBe(practice.title);
    const pick = (answers: typeof practice.answers) => Object.fromEntries(Object.entries(answers).map(([id, answer]) => [id, { value: answer.value, correct: answer.correct, points: answer.points, self: !!answer.self, pending: !!answer.pending }]));
    expect(pick(restored.answers)).toEqual(pick(practice.answers));
    expect(restored.answers[skipId]).toBeUndefined();
    expect(there.simulations.filter((entry) => entry.id === sitting.id || entry.bankSessionId === sitting.id)).toHaveLength(1);
    await other.page.goto(`/dashboard/training/${sessionId}`);
    await expect(other.page.getByRole("heading", { level: 2, name: /dobrze/ })).toHaveAccessibleName(scoreName, { timeout: 30_000 });
    const otherList = other.page.getByRole("heading", { level: 2, name: "Zadania" }).locator("xpath=following::ul[1]");
    await expect.poll(async () => (await otherList.innerText()).trim(), { timeout: 10_000 }).toBe(reportRows);
    await expect(otherList.getByText("bez odpowiedzi", { exact: true })).toHaveCount(1);

    // The topic page: the same counts.
    await other.page.goto(`/dashboard/roadmap/topics/${topicId}`);
    const otherStrip = other.page.getByText("Poprawność", { exact: true }).locator("xpath=ancestor::*[.//*[text()='Odpowiedzi']][1]");
    await expect(otherStrip).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await otherStrip.innerText()).trim(), { timeout: 10_000 }).toBe(topicCounts);
    await shots(other.page, "h1-topic");
  } finally {
    await other.close();
  }

  // Nothing recorded by the restore: no delivery, no attempt.
  expect(await footprint()).toEqual(before);

  // A reload in the first browser: the restore merges, nothing twice.
  const again = page.waitForResponse(isHistory, { timeout: 60_000 });
  await page.goto("/dashboard/recent");
  await again;
  await expect.poll(async () => (await stored(page)).practices.filter((entry) => entry.id === sessionId || entry.bankSessionId === sessionId).length).toBe(1);
  expect((await stored(page)).simulations.filter((entry) => entry.id === sitting.id || entry.bankSessionId === sitting.id)).toHaveLength(1);
  // One finished entry for it (its "started" entry links to the session, as it did before the restore).
  await expect(page.locator(`a[href="/dashboard/training/${practice.id}"]`)).toHaveCount(1);
  if (practice.id !== sessionId) await expect(page.locator(`a[href="/dashboard/training/${sessionId}"]`)).toHaveCount(0);
});

test("2: paging: 35 sessions, the newest 20 first, the rest on the next page", async ({ context }) => {
  test.setTimeout(180_000);
  await must(db().from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  const [task] = await tasksOf("closed_single", 1);
  const subject = ((await must(db().from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  const now = Date.now();
  const rows = Array.from({ length: 35 }, (_, index) => {
    const at = new Date(now - (index + 1) * 3_600_000).toISOString();
    return { user_id: sweepId, kind: "practice", mode: "learning", subject_id: subject, status: "completed", started_at: at, finished_at: at, title: `Seria ${String(index + 1).padStart(2, "0")}`, origin: "custom", filters: { topic_keys: [TOPIC], difficulty: "mixed" } };
  });
  // What other specs left in the list (saved profiles) is newer than these and would fill its first page.
  await must(db().from("activity_events").delete().eq("user_id", sweepId).select("id"));
  const sessions = (await must(db().from("training_sessions").insert(rows).select("id"))) as Array<{ id: string }>;
  await must(db().from("session_tasks").insert(sessions.map((session) => ({ session_id: session.id, task_id: task.id, position: 1, delivered_at: new Date(now).toISOString() }))).select("id"));
  try {
    const other = await freshPage(context);
    try {
      const first = other.page.waitForResponse(isHistory, { timeout: 60_000 });
      await other.page.goto("/dashboard/recent");
      expect(((await (await first).json()) as { sessions: unknown[] }).sessions).toHaveLength(20);
      const card = other.page.getByRole("button", { name: /Treningi · 30 dni/ });
      // The count is the server's from the start, whatever is loaded.
      await expect(card).toContainText("35", { timeout: 30_000 });
      await expect(other.page.getByText("Seria 01")).toBeVisible();
      // The list has its own pages (my_activity), whatever sessions this browser holds.
      const summary = other.page.getByText(/^Wyświetlasz /);
      await expect(summary).toHaveText("Wyświetlasz 1–20 z 35");
      await expect(other.page.getByText("Seria 21")).toHaveCount(0);
      await other.page.getByRole("button", { name: "Następna" }).click();
      await expect(summary).toHaveText("Wyświetlasz 21–35 z 35", { timeout: 30_000 });
      await expect(other.page.getByText("Seria 35")).toBeVisible();
      await expect(other.page.getByText("Seria 20")).toHaveCount(0);
      // The history's own next page, as the lists without a server read it.
      const page = async (query: string) => (await other.page.evaluate(async (path) => (await fetch(path)).json(), `/api/dashboard/me?parts=history${query}`)) as { sessions: Array<{ id: string }>; next: string | null };
      const newest = await page("");
      const older = await page(`&before=${encodeURIComponent(newest.next!)}`);
      expect(older.sessions).toHaveLength(15);
      expect(older.next).toBeNull();
      expect(new Set([...newest.sessions, ...older.sessions].map((session) => session.id)).size).toBe(35);
      await expect(card).toContainText("35", { timeout: 30_000 });
    } finally {
      await other.close();
    }
  } finally {
    await must(db().from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  }
});

test("4: a task in two sessions, self-marked in the older one: only that session's attempt is marked", async ({ context }) => {
  test.setTimeout(180_000);
  await must(db().from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  const [task] = await tasksOf("open_short", 1);
  const subject = ((await must(db().from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  const now = Date.now();
  const at = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
  const sessions = (await must(
    db().from("training_sessions").insert([2, 1].map((hours) => ({ user_id: sweepId, kind: "practice", mode: "test", subject_id: subject, status: "completed", started_at: at(hours), finished_at: at(hours), title: hours === 2 ? "Starszy" : "Nowszy", origin: "custom", filters: { topic_keys: [TOPIC], difficulty: "mixed" } }))).select("id, title"),
  )) as Array<{ id: string; title: string }>;
  const older = sessions.find((session) => session.title === "Starszy")!.id;
  const newer = sessions.find((session) => session.title === "Nowszy")!.id;
  const rows = (await must(db().from("session_tasks").insert(sessions.map((session) => ({ session_id: session.id, task_id: task.id, position: 1, delivered_at: at(2), revealed_at: at(2) }))).select("id, session_id"))) as Array<{ id: string; session_id: string }>;
  await must(db().from("attempts").insert(rows.map((row) => ({ user_id: sweepId, task_id: task.id, session_id: row.session_id, session_task_id: row.id, try_number: 1, is_first: row.session_id === older, answer: { text: "12" }, answer_raw: "12", status: "awaiting_marking", time_ms: 1000 }))).select("id"));
  const markedBy = async (sessionId: string) => ((await must(db().from("attempts").select("marked_by").eq("session_id", sessionId).single())) as { marked_by: string | null }).marked_by;
  try {
    const other = await freshPage(context);
    try {
      const history = other.page.waitForResponse(isHistory, { timeout: 60_000 });
      await other.page.goto("/dashboard/recent");
      await history;
      await expect(other.page.locator(`a[href="/dashboard/training/${older}"]`)).toContainText("Starszy", { timeout: 30_000 });
      await other.page.goto(`/dashboard/training/session/${older}`);
      const pendingRow = other.page.getByRole("button", { name: /do oceny/ });
      await expect(pendingRow).toBeVisible({ timeout: 60_000 });
      await pendingRow.click();
      const panel = other.page.getByRole("region", { name: "Oceń się według zasad CKE" });
      await expect(panel).toBeVisible({ timeout: 30_000 });
      for (let round = 0; round < 10; round++) {
        const unpicked = panel.getByRole("radiogroup").filter({ hasNot: other.page.getByRole("radio", { checked: true }) });
        if (!(await unpicked.count())) break;
        await unpicked.first().getByRole("radio").last().click();
      }
      await expect.poll(() => markedBy(older), { timeout: 30_000 }).toBe("self");
      expect(await markedBy(newer)).toBeNull();
    } finally {
      await other.close();
    }
  } finally {
    await must(db().from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  }
});

test("3: the read cost of the first history page for the dev student", async ({ request }) => {
  const started = Date.now();
  const response = await request.get("/api/dashboard/me?parts=history", { headers: { origin: BASE } });
  const elapsed = Date.now() - started;
  expect(response.ok()).toBe(true);
  const text = await response.text();
  const body = JSON.parse(text) as { sessions: unknown[]; tasks: Record<string, unknown> };
  test.info().annotations.push({ type: "read cost", description: `${elapsed} ms, ${(text.length / 1024).toFixed(1)} KB, ${body.sessions.length} sessions, ${Object.keys(body.tasks).length} tasks` });
});
