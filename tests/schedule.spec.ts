import type { BrowserContext, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * SCHEDULE (23 Dec 2026): "Zaplanuj" keeps a training with a day, an hour and "Powtarzaj" on the server
 * (practice_templates.planned_at, planned_repeat), and Trening › Zaplanowane starts, moves and removes it on any device.
 * Nothing starts by itself. The times: tests/planned.spec.ts; the reminder: `pnpm notify:mock`; the rules in the
 * database: supabase/tests/database/planned_trainings.test.sql. The sweep student on examax-dev, put back afterwards.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 }, timezoneId: "Europe/Warsaw" });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const FULL = "Masz już 50 zapisanych treningów. Usuń jeden, aby zaplanować nowy.";
const PLANNED = "/dashboard/training/scheduled";
let id = "";
let examProfileId = "";
let math = "";
let plan = "free";

async function must<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}
async function clear() {
  for (const table of ["practice_templates", "training_sessions", "user_topic_mastery"]) await must(db().from(table).delete().eq("user_id", id));
}
const firstVisit = (state: "done" | "pending") => must(db().from("user_settings").update({ tour_state: state, passkey_prompt_state: state, ai_intro_state: state }).eq("user_id", id));

type Row = { title: string; planned_at: string | null; planned_repeat: string | null; runs: number };
const rows = () => must<Row[]>(db().from("practice_templates").select("title, planned_at, planned_repeat, runs").eq("user_id", id).order("title"));
const row = async (title: string) => (await rows()).find((candidate) => candidate.title === title) ?? null;
const plannedOf = async (title: string) => {
  const found = await row(title);
  return found ? { at: found.planned_at && new Date(found.planned_at).toISOString(), repeat: found.planned_repeat } : null;
};
const seed = (rowsIn: Array<{ title: string; planned_at?: string; planned_repeat?: string }>) =>
  must(db().from("practice_templates").insert(rowsIn.map((own) => ({ user_id: id, exam_profile_id: examProfileId, subject_id: math, mode: "learning", filters: { count: 5, difficulty: "mixed" }, ...own }))));

/** `days` from now at this hour, as Warsaw's clock shows it and as the field takes it. */
function ahead(days: number, hour: string) {
  const day = new Date(Date.now() + days * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });
  const field = `${day}T${hour}`;
  // Warsaw is one or two hours ahead of UTC; the right one reads back as the same hour.
  const at = [1, 2].map((offset) => new Date(Date.parse(`${field}:00Z`) - offset * 3_600_000)).find((time) => time.toLocaleTimeString("sv-SE", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }) === hour)!;
  return { field, at: at.toISOString() };
}

async function student(context: BrowserContext) {
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: "http://localhost:3000" }, { name: "examax-dev-as", value: "sweep", url: "http://localhost:3000" }]);
  await context.addInitScript((css) => {
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
}
/** Waits for the page's first /me snapshot, so the sync is on before anything is changed. */
async function open(page: Page, path: string) {
  const loaded = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/dashboard/me" && response.request().method() === "GET", { timeout: 60_000 });
  await page.goto(path);
  await loaded;
  await page.waitForLoadState("networkidle").catch(() => undefined);
}
/** Fills Zaplanuj (or Zaplanowane's "Zmień termin") and saves the dialog. */
async function setTime(page: Page, field: string, repeat?: string, name: "Zaplanuj" | "Zmień termin" = "Zaplanuj") {
  const dialog = page.getByRole("dialog", { name });
  await dialog.getByLabel("Data i godzina").fill(field);
  if (repeat) {
    await dialog.getByLabel("Powtarzaj").click();
    await page.getByRole("option", { name: repeat, exact: true }).click();
  }
  await dialog.getByRole("button", { name: name === "Zaplanuj" ? "Zaplanuj" : "Zapisz", exact: true }).click();
  return dialog;
}
const item = (page: Page, title: string) => page.getByRole("listitem").filter({ hasText: title });
async function menu(page: Page, own: Locator, name: string) {
  await own.getByRole("button", { name: /^Opcje/ }).click();
  await page.getByRole("menuitem", { name }).click();
}

test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  id = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  await clear();
  plan = (await must<{ plan: string }>(db().from("user_plans").select("plan").eq("user_id", id).single())).plan;
  await must(db().from("user_plans").update({ plan: "pro" }).eq("user_id", id));
  math = (await must<{ id: string }>(db().from("subjects").select("id").eq("code", "math").single())).id;
  examProfileId = (await must<{ id: string }>(db().from("exam_profiles").insert({ user_id: id, exam_kind: "e8", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-11", pace: 5, confidence: 1 }).select("id").single())).id;
  await must(db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: examProfileId }).eq("id", id));
  await firstVisit("done");
});
test.afterAll(async () => {
  if (!id) return;
  await clear();
  await must(db().from("user_plans").update({ plan }).eq("user_id", id));
  await must(db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", id));
  await must(db().from("exam_profiles").delete().eq("user_id", id));
  await firstVisit("pending");
});
test.beforeEach(async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || isMobile, "one browser");
  test.setTimeout(180_000);
  await student(page.context());
});

test("a new training is planned, not started; another device moves it and starts it, and its time is gone", async ({ page, browser }) => {
  const [first, moved] = [ahead(2, "17:00"), ahead(3, "18:30")];
  await open(page, "/dashboard/training/new");
  await page.getByLabel("Nazwa", { exact: true }).fill("Plan raz");
  await page.getByRole("dialog").first().getByRole("button", { name: "Zaplanuj", exact: true }).click();
  await setTime(page, first.field);
  await page.getByRole("button", { name: "Zaplanuj trening" }).click();
  await expect(page.getByText(/Zaplanowano: /)).toBeVisible();
  await expect.poll(() => plannedOf("Plan raz"), { timeout: 15_000 }).toEqual({ at: first.at, repeat: null });
  expect(await must<unknown[]>(db().from("training_sessions").select("id").eq("user_id", id))).toEqual([]);

  const other = await browser.newContext({ baseURL: "http://localhost:3000", viewport: { width: 1440, height: 900 }, timezoneId: "Europe/Warsaw" });
  await student(other);
  const there = await other.newPage();
  await open(there, PLANNED);
  const own = item(there, "Plan raz");
  await expect(own.getByText("17:00")).toBeVisible({ timeout: 30_000 });
  await menu(there, own, "Zmień termin");
  await setTime(there, moved.field, undefined, "Zmień termin");
  await expect(own.getByText("18:30")).toBeVisible();
  await expect.poll(() => plannedOf("Plan raz"), { timeout: 15_000 }).toEqual({ at: moved.at, repeat: null });

  await own.getByRole("button", { name: "Rozpocznij" }).click();
  await there.waitForURL(/\/dashboard\/training\/session\//, { timeout: 60_000 });
  await expect.poll(() => row("Plan raz"), { timeout: 15_000 }).toEqual({ title: "Plan raz", planned_at: null, planned_repeat: null, runs: 1 });
  await other.close();
  // The first device follows; the training itself is still saved.
  await open(page, PLANNED);
  await expect(page.getByText("Nic nie jest jeszcze zaplanowane")).toBeVisible();
  await open(page, "/dashboard/training/custom");
  await expect(item(page, "Plan raz")).toBeVisible({ timeout: 30_000 });
});

test("a repeating one shows its next time after a start; without the repeat that time stays; off the plan it is still saved", async ({ page }) => {
  await clear();
  const today = ahead(0, "23:59");
  await seed([{ title: "Plan stały", planned_at: today.at, planned_repeat: "daily" }]);
  await open(page, PLANNED);
  const own = item(page, "Plan stały");
  await expect(page.getByRole("heading", { name: /^Dziś/ })).toBeVisible({ timeout: 30_000 });
  await expect(own.getByText("Codziennie")).toBeVisible();
  await own.getByRole("button", { name: "Rozpocznij" }).click();
  await page.waitForURL(/\/dashboard\/training\/session\//, { timeout: 60_000 });
  await expect.poll(async () => (await row("Plan stały"))?.runs, { timeout: 15_000 }).toBe(1);
  expect(await plannedOf("Plan stały")).toEqual({ at: today.at, repeat: "daily" });
  // What keeps today's reminder away: the session knows its saved training.
  await expect.poll(async () => (await must<Array<{ template_id: string | null }>>(db().from("training_sessions").select("template_id").eq("user_id", id).order("started_at", { ascending: false }).limit(1)))[0]?.template_id ?? null, { timeout: 15_000 }).not.toBeNull();
  await open(page, PLANNED);
  await expect(own.getByText("23:59")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { name: /^Dziś/ })).toHaveCount(0);

  await menu(page, own, "Zmień termin");
  const dialog = page.getByRole("dialog", { name: "Zmień termin" });
  await dialog.getByLabel("Powtarzaj").click();
  await page.getByRole("option", { name: "Nie powtarzaj", exact: true }).click();
  await dialog.getByRole("button", { name: "Zapisz", exact: true }).click();
  await expect.poll(() => plannedOf("Plan stały"), { timeout: 15_000 }).toEqual({ at: ahead(1, "23:59").at, repeat: null });

  await menu(page, own, "Usuń z planu");
  await expect.poll(() => plannedOf("Plan stały"), { timeout: 15_000 }).toEqual({ at: null, repeat: null });
  await expect(page.getByText("Nic nie jest jeszcze zaplanowane")).toBeVisible();
});

test("one missed stays on top until it is moved or removed", async ({ page }) => {
  await clear();
  await seed([{ title: "Plan dawny", planned_at: new Date(Date.now() - 3_600_000).toISOString() }, { title: "Plan jutro", planned_at: ahead(1, "16:00").at }]);
  await open(page, PLANNED);
  await expect(page.getByRole("heading", { name: "Po terminie" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("main").getByRole("listitem").first()).toContainText("Plan dawny");
  await menu(page, item(page, "Plan dawny"), "Usuń z planu");
  await expect(page.getByRole("heading", { name: "Po terminie" })).toHaveCount(0);
  await expect(item(page, "Plan jutro")).toBeVisible();
});

test("with 50 saved trainings Zaplanuj says so and keeps the settings", async ({ page }) => {
  await clear();
  await seed(Array.from({ length: 50 }, (_, index) => ({ title: `Pełno ${String(index + 1).padStart(2, "0")}` })));
  const time = ahead(2, "17:00");
  await open(page, "/dashboard/training/new");
  await page.getByLabel("Nazwa", { exact: true }).fill("Plan ponad limit");
  await page.getByRole("dialog").first().getByRole("button", { name: "Zaplanuj", exact: true }).click();
  const dialog = await setTime(page, time.field, "Co tydzień");
  await expect(dialog.getByRole("alert")).toHaveText(FULL);
  await expect(dialog.getByLabel("Data i godzina")).toHaveValue(time.field);
  await expect(dialog.getByLabel("Powtarzaj")).toContainText(/tydzie/i);
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Nazwa", { exact: true })).toHaveValue("Plan ponad limit");
  expect(await rows()).toHaveLength(50);
});
