import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * Brief S1 (12 Dec 2026): saved trainings ("Zapisz jako własny") live on the server (practice_templates), through the
 * sync's templates slice and E8's outbox. Also the outbox's answer to a refused or failing batch (spec §4): a batch the
 * server refuses as a whole goes again op by op, so only the bad op is lost; a 503 keeps the batch for the next flush.
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only), past the onboarding with one exam
 * profile, put back afterwards.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const REFUSED = "Części zmian z trybu offline nie udało się zapisać.";
let sweepId = "";
let examProfileId = "";

async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

async function reset() {
  const client = db();
  await must(client.from("practice_templates").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("training_sessions").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("user_topic_mastery").delete().eq("user_id", sweepId).select("user_id"));
  await must(client.from("user_topic_prefs").delete().eq("user_id", sweepId).select("user_id"));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", reduce_motion: false }).eq("user_id", sweepId);
}

type Row = { id: string; title: string; runs: number; subjects: { code: string } };
const rows = async () => (await must(db().from("practice_templates").select("id, title, runs, subjects!inner(code)").eq("user_id", sweepId).order("created_at"))) as unknown as Row[];
const row = async (title: string) => (await rows()).find((candidate) => candidate.title === title) ?? null;

/** A context acting as the sweep student, the dev toolbar hidden. */
async function student(context: BrowserContext) {
  await context.addCookies([
    { name: "examax-dev-student", value: "1", url: "http://localhost:3000" },
    { name: "examax-dev-as", value: "sweep", url: "http://localhost:3000" },
  ]);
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

/** Five single-choice maths tasks for any start, so the bank always has them. */
async function smallStarts(page: Page) {
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, kinds: ["closed_single"], count: 5 }) });
  });
}

const outbox = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]") as unknown[], `examax:dashboard:outbox:${sweepId}`);

/** The template card's own menu ("Opcje") on Zapisane. */
async function cardMenu(page: Page, title: string, item: string) {
  const card = page.getByRole("listitem").filter({ hasText: title });
  await card.getByRole("button", { name: "Opcje" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  await reset();
  const client = db();
  const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  examProfileId = profile.id;
  await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
  await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", reduce_motion: false }).eq("user_id", sweepId).select("user_id"));
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test.beforeEach(async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
  test.setTimeout(180_000);
  await student(page.context());
});

test("a saved training reaches the server, comes back in a fresh browser, runs twice, takes a new name and subject, and is deleted", async ({ page, browser }) => {
  await smallStarts(page);
  await open(page, "/dashboard/training/new");
  await page.getByLabel("Nazwa", { exact: true }).fill("S1 Zapisany");
  const keep = page.getByRole("switch", { name: "Zapisz jako własny" });
  if ((await keep.getAttribute("aria-checked")) !== "true") await keep.click();
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click();
  await page.waitForURL(/\/dashboard\/training\/session\//, { timeout: 60_000 });
  await expect.poll(async () => (await row("S1 Zapisany"))?.subjects.code ?? null, { timeout: 15_000 }).toBe("math");

  // Another device: the training is listed and starts; two runs make 2 on the server.
  const other = await browser.newContext({ baseURL: "http://localhost:3000", viewport: { width: 1440, height: 900 } });
  await student(other);
  const there = await other.newPage();
  await smallStarts(there);
  await open(there, "/dashboard/training/custom");
  const card = there.getByRole("listitem").filter({ hasText: "S1 Zapisany" });
  await expect(card).toBeVisible({ timeout: 30_000 });
  for (const run of [1, 2]) {
    await card.getByRole("button", { name: "Uruchom" }).click();
    await there.waitForURL(/\/dashboard\/training\/session\//, { timeout: 60_000 });
    await expect.poll(async () => (await row("S1 Zapisany"))?.runs, { timeout: 15_000 }).toBe(run);
    await open(there, "/dashboard/training/custom");
  }

  // A new name and subject, from the card's Edytuj.
  await cardMenu(there, "S1 Zapisany", "Edytuj");
  // The subject first: a new subject gives the training its automatic name, so the name is typed after it.
  await there.getByRole("dialog").getByRole("button", { name: "Matematyka" }).click();
  await there.getByRole("option", { name: "Język polski" }).click();
  await there.getByLabel("Nazwa", { exact: true }).fill("S1 Zmieniony");
  await there.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect.poll(async () => (await row("S1 Zmieniony"))?.subjects.code ?? null, { timeout: 15_000 }).toBe("polish");
  expect((await row("S1 Zmieniony"))?.runs).toBe(2);
  expect(await rows()).toHaveLength(1);

  // The first browser takes the change on its next read.
  await open(page, "/dashboard/training/custom");
  await expect(page.getByRole("listitem").filter({ hasText: "S1 Zmieniony" })).toBeVisible({ timeout: 30_000 });

  // Deleted: the row goes.
  await cardMenu(there, "S1 Zmieniony", "Usuń");
  await there.getByRole("dialog").getByRole("button", { name: "Usuń" }).click();
  await expect.poll(async () => (await rows()).length, { timeout: 15_000 }).toBe(0);
  await other.close();
});

test("offline, a saved training's change waits and reaches the server once back", async ({ page }) => {
  const id = "0e1aaaaa-0000-4000-8000-00000000051a";
  await must(db().from("practice_templates").insert({ id, user_id: sweepId, exam_profile_id: examProfileId, title: "S1 Offline", subject_id: (await must(db().from("subjects").select("id").eq("code", "math").single()) as { id: string }).id, mode: "learning", filters: { topicIds: [], difficulty: "mixed", count: 5 } }).select("id"));
  await open(page, "/dashboard/training/custom");
  await expect(page.getByRole("listitem").filter({ hasText: "S1 Offline" })).toBeVisible({ timeout: 30_000 });
  await cardMenu(page, "S1 Offline", "Edytuj");
  await page.getByLabel("Nazwa", { exact: true }).fill("S1 Offline zmieniony");
  await page.context().setOffline(true);
  await expect(page.getByRole("status").filter({ hasText: "Jesteś offline." })).toBeVisible({ timeout: 5_000 });
  await page.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect.poll(async () => (await outbox(page)).length).toBe(1);
  expect((await rows()).map((template) => template.title)).toEqual(["S1 Offline"]);
  await page.context().setOffline(false);
  await expect.poll(async () => (await rows()).map((template) => template.title), { timeout: 30_000 }).toEqual(["S1 Offline zmieniony"]);
  expect(await outbox(page)).toEqual([]);
  await must(db().from("practice_templates").delete().eq("id", id).select("id"));
});

test("a training saved before S1 (only in this browser) is sent once, not on every load", async ({ page }) => {
  await open(page, "/dashboard/training/custom");
  // This student's copy in the browser, with a saved training the server never had (the old local id).
  await page.evaluate(
    ({ key, profileId }) => {
      const state = JSON.parse(localStorage.getItem(key)!);
      state.templates.unshift({ id: "tpl_s1_seeded", profileId, title: "S1 Sprzed", subject: "math", topicIds: [], difficulty: "mixed", mode: "learning", count: 5, createdAt: "2026-12-01T10:00:00.000Z", runs: 4 });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: `examax:dashboard:v1:${sweepId}`, profileId: examProfileId },
  );
  let puts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/dashboard/me" && (request.postData() ?? "").includes("S1 Sprzed")) puts += 1;
  });
  await open(page, "/dashboard/training/custom");
  await expect.poll(async () => (await rows()).map((template) => `${template.title}:${template.runs}`), { timeout: 15_000 }).toEqual(["S1 Sprzed:4"]);
  await expect(page.getByRole("listitem").filter({ hasText: "S1 Sprzed" })).toHaveCount(1);
  // Loaded twice more: the server has it, so nothing is sent again, and it is listed once.
  for (const _ of [1, 2]) {
    void _;
    await open(page, "/dashboard/training/custom");
    await page.waitForTimeout(1_000);
  }
  expect(puts).toBe(1);
  expect(await rows()).toHaveLength(1);
  await expect(page.getByRole("listitem").filter({ hasText: "S1 Sprzed" })).toHaveCount(1);
  await must(db().from("practice_templates").delete().eq("user_id", sweepId).select("id"));
});

test("a batch with one invalid op: the valid op lands, one toast, the outbox is empty (§4)", async ({ page }) => {
  await open(page, "/dashboard/settings/appearance");
  // Left from an earlier visit that ended offline: one op the server refuses, one it takes.
  await page.evaluate(
    (key) =>
      localStorage.setItem(
        key,
        JSON.stringify([
          { op: { op: "template.delete", id: 5 }, slice: "templates", at: new Date().toISOString() },
          { op: { op: "settings", patch: { reduce_motion: true } }, slice: "settings", at: new Date().toISOString() },
        ]),
      ),
    `examax:dashboard:outbox:${sweepId}`,
  );
  // Every toast that appears is counted (it leaves after a few seconds).
  await page.addInitScript((text) => {
    const win = window as unknown as { refusals: number };
    win.refusals = 0;
    new MutationObserver((list) => {
      for (const change of list) for (const node of change.addedNodes) if (node.textContent?.includes(text)) win.refusals += 1;
    }).observe(document, { subtree: true, childList: true });
  }, REFUSED);
  await open(page, "/dashboard/settings/appearance");
  await expect.poll(async () => ((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion, { timeout: 15_000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as unknown as { refusals: number }).refusals)).toBe(1);
  await page.waitForTimeout(1_500);
  expect(await page.evaluate(() => (window as unknown as { refusals: number }).refusals)).toBe(1);
  expect(await outbox(page)).toEqual([]);
  await must(db().from("user_settings").update({ reduce_motion: false }).eq("user_id", sweepId).select("user_id"));
});

test("a 503 keeps the batch, and the next flush lands it", async ({ page }) => {
  await open(page, "/dashboard/settings/appearance");
  const motion = page.getByRole("switch", { name: "Ogranicz animacje" });
  await expect(motion).toHaveAttribute("aria-checked", "false", { timeout: 30_000 });
  let failed = 0;
  await page.route("**/api/dashboard/me", async (route) => {
    if (route.request().method() === "POST" && failed === 0) {
      failed += 1;
      return route.fulfill({ status: 503, body: "" });
    }
    return route.continue();
  });
  await motion.click();
  await expect.poll(() => failed).toBe(1);
  await page.waitForTimeout(1_000);
  // Kept, not retried in a loop: one POST so far.
  expect(await outbox(page)).toHaveLength(1);
  expect(((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion).toBe(false);
  // The next change is the next flush: both go.
  await motion.click();
  await motion.click();
  await expect.poll(async () => (await outbox(page)).length, { timeout: 15_000 }).toBe(0);
  expect(((await must(db().from("user_settings").select("reduce_motion").eq("user_id", sweepId).single())) as { reduce_motion: boolean }).reduce_motion).toBe(true);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await must(db().from("user_settings").update({ reduce_motion: false }).eq("user_id", sweepId).select("user_id"));
});
