import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * LOAD item 1 (21 Dec 2026): the numbers come from one read of every answer (my_answers), the history from pages of 20
 * without solutions, a session's solutions when its report opens (lib/dashboard/answers.ts, history.ts, solutions.ts).
 *
 *   1  60 sessions, 1,200 answers (over the API's 1,000-row limit): the read holds every one; a page has no solution.
 *   2  The same numbers on every page in a fresh browser (20 sessions loaded), in one that has loaded all 60, and in one
 *      whose answers read fails, so it counts all 60 itself, the way it was before.
 *   3  A report asks for its solutions once; opened before, it reads whole offline; never opened, one neutral line. An
 *      older session opens by its address in a fresh browser; one that doesn't exist says so.
 *
 * As the sweep student; everything of theirs is removed afterwards.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const BASE = "http://localhost:3000";
const SESSIONS = 60;
const EACH = 20;
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";
let sessions: Array<{ id: string; started_at: string; title: string | null; kind: string }> = [];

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
  await client.from("user_plans").update({ plan: "free", source: "default" }).eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
}

test.beforeAll(async () => {
  test.setTimeout(180_000);
  const client = db();
  const { data } = await client.auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  await reset();
  // Two sittings need more than the free plan's one.
  await must(client.from("user_plans").update({ plan: "max" }).eq("user_id", sweepId).select("user_id"));
  const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
  await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId).select("user_id"));

  const subject = ((await must(client.from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  const papers = (await must(client.from("papers").select("id, slug, exams!inner(code)").eq("exams.code", "mp").eq("subject_id", subject).eq("status", "published").eq("source_kind", "exam").order("slug").limit(2))) as Array<{ id: string }>;
  expect(papers).toHaveLength(2);
  const pool = (await must(client.from("tasks").select("id, max_points, papers!inner(subject_id, status, source_kind, exams!inner(code))").eq("status", "published").eq("papers.status", "published").eq("papers.source_kind", "exam").eq("papers.subject_id", subject).eq("papers.exams.code", "mp").order("id").limit(200))) as Array<{ id: string; max_points: number }>;
  const sheets = await Promise.all(papers.map(async (paper) => (await must(client.from("tasks").select("id, max_points").eq("paper_id", paper.id).eq("status", "published").order("id").limit(EACH))) as Array<{ id: string; max_points: number }>));

  // Newest first, 11 hours apart (28 days in all); two sittings among the older ones, a third profile-less practice.
  const now = Date.now();
  const at = (index: number, minutes = 0) => new Date(now - (index + 1) * 11 * 3_600_000 + minutes * 60_000).toISOString();
  const paperOf = (index: number) => (index === 30 ? 0 : index === 50 ? 1 : -1);
  sessions = (await must(
    client.from("training_sessions").insert(Array.from({ length: SESSIONS }, (_, index) => {
      const paper = paperOf(index);
      const common = { user_id: sweepId, subject_id: subject, status: "completed", started_at: at(index), finished_at: at(index, 30), exam_profile_id: index % 3 === 1 ? null : profile.id };
      return paper >= 0
        ? { ...common, kind: "simulation", mode: "exam", paper_id: papers[paper].id, deadline: at(index, 170), title: null, origin: "custom", filters: {} }
        : { ...common, kind: "practice", mode: "learning", paper_id: null, deadline: null, title: `Seria ${String(index + 1).padStart(2, "0")}`, origin: "custom", filters: { topic_keys: [], difficulty: "mixed" } };
    })).select("id, started_at, title, kind"),
  )) as typeof sessions;
  sessions.sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));

  for (let from = 0; from < SESSIONS; from += 10) {
    const rows = sessions.slice(from, from + 10).flatMap((session, offset) => {
      const index = from + offset;
      const paper = paperOf(index);
      const tasks = paper >= 0 ? sheets[paper] : Array.from({ length: EACH }, (_, n) => pool[(index * 7 + n) % pool.length]);
      return tasks.map((task, n) => ({ session, index, task, n }));
    });
    const placed = (await must(client.from("session_tasks").insert(rows.map(({ session, index, task, n }) => ({ session_id: session.id, task_id: task.id, position: n + 1, delivered_at: at(index, n), revealed_at: at(index, n + 1) }))).select("id, session_id, position"))) as Array<{ id: string; session_id: string; position: number }>;
    const idOf = new Map(placed.map((row) => [`${row.session_id}|${row.position}`, row.id]));
    const { error } = await client.from("attempts").insert(rows.map(({ session, index, task, n }) => {
      const right = (index + n) % 3 !== 0;
      return { user_id: sweepId, task_id: task.id, session_id: session.id, session_task_id: idOf.get(`${session.id}|${n + 1}`), try_number: 1, answer: { choice: "A" }, answer_raw: "A", status: "graded", correct: right, points: right ? task.max_points : 0, time_ms: 30_000 + n * 1000, created_at: at(index, n + 1) };
    }));
    if (error) throw error;
  }
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

/** A browser of its own, as on another device: the student's cookies, nothing in its storage. */
async function device(context: BrowserContext, { answers = true } = {}): Promise<{ page: Page; close: () => Promise<void> }> {
  const fresh = await context.browser()!.newContext({ viewport: { width: 1440, height: 900 }, locale: "pl-PL", timezoneId: "Europe/Warsaw", reducedMotion: "reduce" });
  await fresh.addCookies([...(await context.cookies()), { name: "examax-dev-as", value: "sweep", url: BASE }]);
  const page = await fresh.newPage();
  await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ json: { plan: "max", ai: null } }));
  if (!answers) await page.route("**/api/dashboard/me?parts=answers", (route) => route.fulfill({ status: 503, body: "{}" }));
  return { page, close: () => fresh.close() };
}

const held = (page: Page) => page.evaluate((user) => {
  const state = JSON.parse(localStorage.getItem(`examax:dashboard:v1:${user}`) ?? "{}");
  return { count: (state.practices?.length ?? 0) + (state.simulations?.length ?? 0), answersAt: state.answersAt as string | undefined };
}, sweepId);

/** Ostatnia praca to its very end: every page of the history in this browser. */
async function loadAll(page: Page) {
  await page.goto("/dashboard/recent");
  await expect.poll(async () => (await held(page)).count, { timeout: 60_000 }).toBeGreaterThanOrEqual(20);
  for (let turn = 0; turn < 12 && (await held(page)).count < SESSIONS; turn++) {
    const { count } = await held(page);
    const next = page.getByRole("button", { name: /Następna|Dalej/ }).last();
    if ((await next.count()) && (await next.isEnabled())) await next.click({ timeout: 10_000 });
    // One page so far: no pager, the end of the list reads the next one.
    else await page.locator("main a[href^='/dashboard/training/']").last().scrollIntoViewIfNeeded({ timeout: 10_000 });
    await page.mouse.wheel(0, 4000);
    // This page's rows first: a click before they come skips them.
    await expect.poll(async () => (await held(page)).count, { timeout: 15_000 }).toBeGreaterThan(count);
  }
  expect((await held(page)).count).toBe(SESSIONS);
}

const PLACES = ["/dashboard", "/dashboard/progress", "/dashboard/progress/performance", "/dashboard/progress/activity", "/dashboard/roadmap", "/dashboard/roadmap/chapters", "/dashboard/subjects/math", "/dashboard/simulations", "/dashboard/simulations/history", "/dashboard/settings/billing"];

/** What a page says, once it has stopped changing. */
async function reads(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle").catch(() => {});
  let last = "";
  await expect.poll(async () => {
    // Without the answers a page waits for the quiet retries (about 40 s), then says so above what it counted itself.
    const text = (await page.locator("main").first().innerText()).replace(/\s+/g, " ").replace("Nie udało się wczytać. Spróbuj ponownie ", "").trim();
    const still = text === last && text.length > 80;
    last = text;
    return still;
  }, { timeout: 90_000, intervals: [1500] }).toBe(true);
  return last;
}

test("1: every answer comes, past the API's 1,000 rows; a page of the history has no solution", async ({ request }) => {
  const headers = { origin: BASE, cookie: "examax-dev-student=1; examax-dev-as=sweep" };
  const started = Date.now();
  const response = await request.get("/api/dashboard/me?parts=answers", { headers });
  const took = Date.now() - started;
  const text = await response.text();
  const { answers } = JSON.parse(text) as { answers: { answers: unknown[]; sessions: unknown[] } };
  expect(answers.sessions).toHaveLength(SESSIONS);
  expect(answers.answers).toHaveLength(SESSIONS * EACH);
  expect(text.length).toBeLessThan(100 * 1024);
  const page = await (await request.get("/api/dashboard/me?parts=history", { headers })).text();
  const history = JSON.parse(page) as { sessions: Array<{ tasks: Array<{ reveal: unknown }> }> };
  expect(history.sessions).toHaveLength(20);
  expect(history.sessions.flatMap((session) => session.tasks).every((task) => task.reveal === null)).toBe(true);
  const full = await (await request.get("/api/dashboard/me", { headers })).text();
  console.log(`answers ${took} ms ${(text.length / 1024).toFixed(1)} KB; page ${(page.length / 1024).toFixed(1)} KB; old full read ${(full.length / 1024).toFixed(1)} KB`);
});

test("2: the same numbers in a fresh browser, in one with all 60 loaded, and counted the old way", async ({ context }) => {
  test.setTimeout(720_000);
  const said: Record<string, Record<string, string>> = {};
  for (const [name, options] of [["fresh", {}], ["all", {}], ["old way", { answers: false }]] as const) {
    const { page, close } = await device(context, options);
    try {
      if (name === "fresh") {
        await page.goto("/dashboard");
        await expect.poll(async () => (await held(page)).answersAt ?? "", { timeout: 60_000 }).not.toBe("");
      } else await loadAll(page);
      said[name] = {};
      for (const path of PLACES) said[name][path] = await reads(page, path);
      if (name === "fresh") expect((await held(page)).count, "only a page is loaded").toBeLessThan(SESSIONS);
      expect(!!(await held(page)).answersAt).toBe(name !== "old way");
    } finally {
      await close();
    }
  }
  for (const path of PLACES) {
    expect.soft(said.fresh[path], `${path}: fresh = all loaded`).toBe(said.all[path]);
    expect.soft(said.fresh[path], `${path}: fresh = the old way`).toBe(said["old way"][path]);
  }
});

test("3: solutions come when a report opens, once, and stay for offline", async ({ context }) => {
  test.setTimeout(300_000);
  const { page, close } = await device(context);
  const asked: string[] = [];
  page.on("request", (request) => {
    const match = /\/sessions\/([^/]+)\/solutions/.exec(request.url());
    if (match) asked.push(match[1]);
  });
  const LINE = "Rozwiązania wczytają się po powrocie połączenia.";
  try {
    await page.goto("/dashboard/recent");
    await expect.poll(async () => (await held(page)).count, { timeout: 60_000 }).toBeGreaterThanOrEqual(20);
    expect(asked).toEqual([]);
    const [first, second] = sessions;
    await page.goto(`/dashboard/training/${first.id}`);
    await expect.poll(() => asked).toEqual([first.id]);
    await expect(page.getByRole("heading", { level: 2, name: "Zadania" })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    // Opened again: they are here already.
    await page.reload();
    await expect(page.getByRole("heading", { level: 2, name: "Zadania" })).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(1500);
    expect(asked).toEqual([first.id]);

    // An older one, not among the loaded, by its address; then one that isn't there.
    const old = sessions[45];
    await page.goto(`/dashboard/training/${old.id}`);
    await expect(page.getByRole("heading", { level: 2, name: "Zadania" })).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => asked).toEqual([first.id, old.id]);
    await page.goto("/dashboard/training/00000000-0000-4000-8000-000000000000");
    await expect(page.getByText(/Nie ma takiego/)).toBeVisible({ timeout: 30_000 });

    // The read refused as offline: the one never opened says one line, the one opened before says nothing.
    await page.route("**/api/dashboard/sessions/*/solutions", (route) => route.abort("internetdisconnected"));
    await page.goto(`/dashboard/training/${second.id}`);
    await expect(page.getByRole("heading", { level: 2, name: "Zadania" })).toBeVisible({ timeout: 30_000 });
    await page.context().setOffline(true);
    await expect(page.getByText(LINE)).toHaveCount(1, { timeout: 30_000 });
    await page.context().setOffline(false);
    await page.unroute("**/api/dashboard/sessions/*/solutions");
    await expect(page.getByText(LINE)).toHaveCount(0, { timeout: 30_000 });
  } finally {
    await close();
  }
});

test("4: Ostatnia praca turns one page at a time, never past the last", async ({ context }) => {
  test.setTimeout(180_000);
  const { page, close } = await device(context);
  const offsets: number[] = [];
  let total = 0;
  await page.route("**/api/dashboard/me?parts=activity**", async (route) => {
    offsets.push(Number(new URL(route.request().url()).searchParams.get("offset")));
    // Held back, not re-sent: the server refuses a request that doesn't come from the page itself.
    await new Promise((done) => setTimeout(done, 700));
    await route.continue().catch(() => undefined);
  });
  page.on("response", async (response) => {
    if (response.url().includes("parts=activity") && response.ok()) total = ((await response.json().catch(() => ({ total }))) as { total: number }).total;
  });
  try {
    await page.goto("/dashboard/recent");
    const next = page.getByRole("button", { name: "Następna" });
    const footer = page.getByText(/Wyświetlasz/);
    await expect(footer).toContainText("Wyświetlasz 1–20 z", { timeout: 60_000 });
    await expect(next).toBeEnabled({ timeout: 15_000 });
    const pages = Math.ceil(total / 20);
    expect(pages).toBeGreaterThanOrEqual(3);
    for (let at = 1; at < pages; at++) {
      // Three quick clicks: one page, and the numbers belong to the rows until it comes.
      await next.evaluate((button: HTMLButtonElement) => { button.click(); });
      await page.waitForTimeout(100);
      await next.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
      await expect(footer).toContainText(`Wyświetlasz ${(at - 1) * 20 + 1}–${at * 20} z`);
      await expect(footer).toContainText(`Wyświetlasz ${at * 20 + 1}–`, { timeout: 15_000 });
    }
    // The refresh after a change (1.5 s) re-reads this page, not the one it was planned on.
    await page.waitForTimeout(3000);
    await expect(footer).toContainText(`Wyświetlasz ${(pages - 1) * 20 + 1}–`);
    await expect(next).toBeDisabled();
    await next.evaluate((button: HTMLButtonElement) => button.click());
    await page.waitForTimeout(1000);
    expect(Math.max(...offsets)).toBe((pages - 1) * 20);
    expect(Math.max(...offsets)).toBeLessThan(total);
  } finally {
    await close();
  }
});
