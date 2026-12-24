import type { Page } from "@playwright/test";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";

/*
 * MAIL (23 Dec 2026): the panel's three report buttons. The route is answered here, so no mail is ever sent (the mails
 * themselves: `pnpm report:mock`). The thank-you comes only after the server accepted; a failure says so and keeps the
 * student's words; one press at a time. The sweep student on examax-dev. REPORT_SHOTS=<dir> saves the failed states.
 */

const BASE = "http://localhost:3000";
const CHAT = "00000000-0000-4000-8000-0000000000d2";
const NOT_SENT = "Nie udało się wysłać zgłoszenia. Spróbuj ponownie.";
const THANKS = /Dziękujemy za zgłoszenie/;
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let id = "";

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one browser");
test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the local dev server and the sweep student");
test.describe.configure({ mode: "default" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const firstVisit = (state: "done" | "pending") => db().from("user_settings").update({ tour_state: state, passkey_prompt_state: state, ai_intro_state: state }).eq("user_id", id);
async function clear() {
  for (const table of ["training_sessions", "user_topic_mastery"]) await db().from(table).delete().eq("user_id", id);
  await db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", id);
  await db().from("exam_profiles").delete().eq("user_id", id);
  await firstVisit("pending");
}
test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  id = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await clear();
  const exam = await db().from("exam_profiles").insert({ user_id: id, exam_kind: "e8", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-11", pace: 5, confidence: 1 }).select("id").single();
  if (exam.error) throw new Error(exam.error.message);
  await db().from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: exam.data.id }).eq("id", id);
  await firstVisit("done");
});
test.afterAll(async () => {
  if (id) await clear();
});
test.beforeEach(async ({ page }) => {
  test.setTimeout(120_000);
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
});

/** The report route, answered here: `status` decides, `held` keeps the answer back until `release`. */
async function reports(page: Page) {
  const state = { status: 502, sent: [] as unknown[], release: () => {}, held: null as Promise<void> | null };
  await page.route("**/api/dashboard/report", async (route) => {
    state.sent.push(route.request().postDataJSON());
    const { status } = state;
    await state.held;
    await route.fulfill({ status, body: "" });
  });
  return state;
}
const shot = async (page: Page, name: string) => {
  if (!process.env.REPORT_SHOTS) return;
  for (const theme of ["light", "dark"]) {
    await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.REPORT_SHOTS}/${name}-${theme}.png` });
  }
  await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
};

test("Zgłoś problem: a failure keeps the words, then one report and the thank-you", async ({ page }) => {
  const route = await reports(page);
  await page.goto("/dashboard/settings");
  await page.getByRole("button", { name: "Zgłoś problem" }).click({ timeout: 60_000 });
  const sheet = page.getByRole("dialog", { name: "Zgłoś problem" });
  await sheet.getByRole("combobox").or(sheet.getByLabel("Rodzaj zgłoszenia")).first().click();
  await page.getByRole("option", { name: "Płatność" }).click();
  const words = sheet.getByLabel("Co się stało?");
  await words.fill("Zapłacono dwa razy.");
  await sheet.getByRole("button", { name: "Wyślij" }).click();
  await expect(sheet.getByRole("alert")).toHaveText(NOT_SENT);
  await expect(words).toHaveValue("Zapłacono dwa razy.");
  await expect(page.getByText(THANKS)).toHaveCount(0);
  await shot(page, "problem-failed");

  route.status = 204;
  route.held = new Promise((resolve) => (route.release = resolve));
  await sheet.getByRole("button", { name: "Wyślij" }).click();
  await expect(sheet.getByRole("button", { name: "Wyślij" })).toBeDisabled();
  await expect(page.getByText(THANKS)).toHaveCount(0);
  route.release();
  await expect(page.getByText(THANKS)).toBeVisible();
  await expect(sheet).toHaveCount(0);
  const report = { kind: "problem", category: "payment", text: "Zapłacono dwa razy.", page: "/dashboard/settings" };
  expect(route.sent).toEqual([report, report]);
});

test("a task's Zgłoś: its CKE paper and number go with it; a failure keeps the menu open", async ({ page }) => {
  const route = await reports(page);
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: /Rozpocznij (trening|test)/ }).click({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: "Pytanie 1" })).toBeVisible({ timeout: 60_000 });
  const flag = page.getByRole("button", { name: "Zgłoś zadanie" });
  await flag.click();
  await page.getByRole("menuitem", { name: "Coś innego" }).click();
  await page.getByLabel("Co jest nie tak?").fill("Brakuje rysunku");
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("alert").filter({ hasText: NOT_SENT })).toBeVisible();
  await expect(page.getByLabel("Co jest nie tak?")).toHaveValue("Brakuje rysunku");
  await shot(page, "task-failed");
  route.status = 204;
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByText(THANKS)).toBeVisible();
  await expect(flag).toHaveCount(0);
  expect(route.sent).toHaveLength(2);
  expect(route.sent[1]).toEqual({ kind: "task", reason: "Coś innego: Brakuje rysunku", page: expect.stringMatching(/^\/dashboard\//), taskId: expect.any(String), source: { paper: expect.stringMatching(/\S/), number: expect.stringMatching(/^\d/) } });
});

test("Zgłoś odpowiedź: the conversation's id goes with it; a failure keeps the menu open", async ({ page }) => {
  const route = await reports(page);
  await page.route("**/api/dashboard/tutor", (tutor) => {
    if ((tutor.request().postDataJSON() as { probe?: boolean }).probe) return tutor.fulfill({ json: { available: true } });
    return tutor.fulfill({ status: 200, contentType: "application/x-ndjson", headers: { "x-chat-id": CHAT }, body: `${JSON.stringify({ t: "text", v: "Pierwiastek z 9 to 3." })}\n${JSON.stringify({ t: "done", chatId: CHAT, id: CHAT })}\n` });
  });
  // The answer is made up here, so examax-dev has no such conversation: asked for it, it would say it was deleted.
  await page.route(/\/api\/dashboard\/me\?parts=chats?(&|$)/, (chats) => chats.fulfill({ status: 503, body: "" }));
  await page.goto("/dashboard/tutor");
  await page.getByLabel("Twoje pytanie").fill("Ile to pierwiastek z 9?");
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.getByRole("button", { name: /Kopiuj/ })).toBeVisible({ timeout: 60_000 });
  const flag = page.getByRole("button", { name: "Zgłoś odpowiedź" });
  await flag.click();
  await page.getByRole("menuitem", { name: "Błąd w odpowiedzi" }).click();
  await expect(page.getByRole("alert").filter({ hasText: NOT_SENT })).toBeVisible();
  await shot(page, "answer-failed");
  route.status = 204;
  await page.getByRole("menuitem", { name: "Błąd w odpowiedzi" }).click();
  await expect(page.getByText(THANKS)).toBeVisible();
  await expect(flag).toHaveCount(0);
  const report = { kind: "answer", reason: "Błąd w odpowiedzi", page: "/dashboard/tutor", chatId: CHAT, messageId: CHAT };
  expect(route.sent).toEqual([{ ...report, page: expect.any(String) }, { ...report, page: expect.any(String) }]);
});

test("the route: another site, signed out, too much and a wrong shape are refused before any mail", async ({ playwright }) => {
  const ask = async (headers: Record<string, string>, data: unknown) => {
    const request = await playwright.request.newContext({ baseURL: BASE, extraHTTPHeaders: headers });
    const response = await request.post("/api/dashboard/report", { data });
    await request.dispose();
    return response.status();
  };
  const cookie = "examax-dev-student=1; examax-dev-as=sweep";
  const good = { kind: "problem", category: "bug", text: "x", page: null };
  expect(await ask({ origin: "https://evil.example", cookie }, good)).toBe(403);
  expect(await ask({ origin: BASE }, good)).toBe(404);
  expect(await ask({ origin: BASE, cookie }, { ...good, text: "" })).toBe(422);
  expect(await ask({ origin: BASE, cookie }, { ...good, to: "x@example.org" })).toBe(422);
  expect(await ask({ origin: BASE, cookie }, { ...good, text: "x".repeat(17_000) })).toBe(413);
});
