import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * The page walk's fixes (23 Dec 2026), as the sweep student with maths, Polish and English and one finished practice.
 *
 *   1  A new device whose read of the answers fails twice: Do powtórki shows its loading state, never "Nic do
 *      powtórki", and the mistakes once the third try brings them. Nothing is asked after that.
 *   2  Every try fails: one line with "Spróbuj ponownie", which brings them; so does coming back to the tab.
 *   3  A subject's page offers its own diagnostic until it is finished; Start keeps the profile's order. Polecane's card
 *      says the same quiz and length as the row beside it.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const BASE = "http://localhost:3000";
const ANSWERS = "**/api/dashboard/me?parts=answers";
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";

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
}

test.beforeAll(async () => {
  const client = db();
  const { data } = await client.auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  await reset();
  const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
  await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId).select("user_id"));

  const subject = ((await must(client.from("subjects").select("id").eq("code", "math").single())) as { id: string }).id;
  const tasks = (await must(client.from("tasks").select("id, papers!inner(subject_id, status, source_kind, exams!inner(code))").eq("status", "published").eq("papers.status", "published").eq("papers.source_kind", "exam").eq("papers.subject_id", subject).eq("papers.exams.code", "mp").order("id").limit(6))) as Array<{ id: string }>;
  const at = (minutes: number) => new Date(Date.now() - 86_400_000 + minutes * 60_000).toISOString();
  const session = (await must(client.from("training_sessions").insert({ user_id: sweepId, subject_id: subject, exam_profile_id: profile.id, kind: "practice", mode: "learning", status: "completed", title: "Seria", origin: "custom", filters: { topic_keys: [], difficulty: "mixed" }, started_at: at(0), finished_at: at(30) }).select("id").single())) as { id: string };
  const placed = (await must(client.from("session_tasks").insert(tasks.map((task, n) => ({ session_id: session.id, task_id: task.id, position: n + 1, delivered_at: at(n), revealed_at: at(n + 1) }))).select("id, task_id"))) as Array<{ id: string; task_id: string }>;
  await must(client.from("attempts").insert(placed.map((row, n) => ({ user_id: sweepId, task_id: row.task_id, session_id: session.id, session_task_id: row.id, try_number: 1, answer: { choice: "A" }, answer_raw: "A", status: "graded", correct: false, points: 0, time_ms: 30_000, created_at: at(n + 1) }))).select("id"));
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test.beforeEach(async ({ page }) => {
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});

/** The read fails `times` times, then goes through; how often it was asked. */
async function failing(page: Page, times: number) {
  const count = { asked: 0 };
  await page.route(ANSWERS, (route) => (++count.asked <= times ? route.fulfill({ status: 502, body: "" }) : route.continue()));
  return count;
}

const waiting = (page: Page) => page.locator("main").getByLabel("Wczytywanie", { exact: true });
const mistakes = (page: Page) => page.locator("main").getByText("Błędne odpowiedzi · 30 dni");
const line = (page: Page) => page.locator("main").getByText("Nie udało się wczytać.");

test("1: the read fails twice, then arrives: loading meanwhile, never the empty state", async ({ page }) => {
  test.setTimeout(120_000);
  const count = await failing(page, 2);
  await page.goto("/dashboard/training/review");
  await expect(waiting(page)).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => count.asked, { timeout: 15_000 }).toBe(2);
  await expect(page.getByText("Nic do powtórki")).toHaveCount(0);
  await expect(waiting(page)).toBeVisible();
  await expect(mistakes(page)).toBeVisible({ timeout: 30_000 });
  await expect(line(page)).toHaveCount(0);
  await page.waitForTimeout(3000);
  expect(count.asked).toBe(3);
});

test("2: every try fails: one line, and the button or the tab's return brings the answers", async ({ page }) => {
  test.setTimeout(240_000);
  const count = await failing(page, 5);
  await page.goto("/dashboard/progress/performance");
  await expect(waiting(page)).toBeVisible({ timeout: 60_000 });
  await expect(line(page)).toBeVisible({ timeout: 90_000 });
  expect(count.asked).toBe(4);
  await expect(page.getByText("Wyniki pojawią się po pierwszych zadaniach")).toHaveCount(0);
  // The fifth try fails too: the line stays.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => count.asked).toBe(5);
  await page.waitForTimeout(500);
  await expect(line(page)).toBeVisible();
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.getByText("Najpewniejsze tematy")).toBeVisible({ timeout: 30_000 });
  await expect(line(page)).toHaveCount(0);
  expect(count.asked).toBe(6);
});

test("3: each subject's page offers its own diagnostic; Polecane's card agrees with its row", async ({ page }) => {
  test.setTimeout(180_000);
  const next = page.getByRole("region", { name: "Następny krok" });
  for (const [subject, name] of [["math", "Matematyka"], ["polish", "Polski"], ["english", "Angielski"]] as const) {
    await page.goto(`/dashboard/subjects/${subject}`);
    await expect(next).toContainText(`Quiz diagnostyczny · ${name}`, { timeout: 60_000 });
  }
  await page.goto("/dashboard/training/recommended");
  const main = page.locator("main");
  await expect(main.getByRole("heading", { name: "Quiz diagnostyczny · Matematyka" })).toBeVisible({ timeout: 60_000 });
  await expect(main.getByText("12 zadań", { exact: true })).toHaveCount(2);

  // Maths' is finished: its page moves on, the others keep their own.
  const client = db();
  const [profile, subject] = await Promise.all([
    must(client.from("exam_profiles").select("id").eq("user_id", sweepId).single()) as Promise<{ id: string }>,
    must(client.from("subjects").select("id").eq("code", "math").single()) as Promise<{ id: string }>,
  ]);
  const now = new Date().toISOString();
  await must(client.from("training_sessions").insert({ user_id: sweepId, subject_id: subject.id, exam_profile_id: profile.id, kind: "practice", mode: "test", status: "completed", title: "Quiz diagnostyczny · Matematyka", origin: "diagnostic", filters: { topic_keys: [], difficulty: "mixed" }, started_at: now, finished_at: now }).select("id"));
  await page.goto("/dashboard/subjects/math");
  await expect(next).toBeVisible({ timeout: 60_000 });
  await expect(next).not.toContainText("Quiz diagnostyczny", { timeout: 30_000 });
  await page.goto("/dashboard/subjects/english");
  await expect(next).toContainText("Quiz diagnostyczny · Angielski", { timeout: 60_000 });
  await page.goto("/dashboard");
  await expect(main.getByText("Quiz diagnostyczny · Polski").first()).toBeVisible({ timeout: 60_000 });
});
