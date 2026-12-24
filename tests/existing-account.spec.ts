import { existsSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { mainSession } from "@/lib/examDates";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";
import { clearSweepBilling } from "./sweepStripe";

/*
 * Accounts made before the launch (23 Dec 2026): signed in, "Przejdź do panelu" on the site opens the onboarding, and
 * everything works from there, also for an account older than our tables. The signed-in navbar is shown by a session
 * cookie's name that only the page sees (as in enter-panel.spec.ts). The sweep student only, on examax-dev; its profile
 * is deleted and made again, with everything it holds. Opt-in: EXISTING=1.
 */

const BASE = "http://localhost:3000";
test.skip(!process.env.EXISTING || Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard") || !sweepStudentEnv(), "opt-in (EXISTING=1): the sweep student on the local dev server");
test.describe.configure({ mode: "default" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";

/** No row of ours: only the sign-in itself, as an account older than the tables. The rest goes with the profile. */
async function noRows() {
  const { data: photos } = await db().storage.from("avatars").list(sweepId);
  if (photos?.length) await db().storage.from("avatars").remove(photos.map((photo) => `${sweepId}/${photo.name}`));
  for (const [table, key] of [["user_plans", "user_id"], ["profiles", "id"]]) {
    const { error } = await db().from(table).delete().eq(key, sweepId);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}
/** A new account: its rows, the onboarding not started. */
async function newAccount() {
  await noRows();
  const profile = await db().from("profiles").insert({ id: sweepId });
  const plan = await db().from("user_plans").insert({ user_id: sweepId });
  if (profile.error || plan.error) throw new Error((profile.error ?? plan.error)!.message);
}

async function rows() {
  const [profile, plan, settings, exams] = await Promise.all([
    db().from("profiles").select("onboarding_state, onboarding_draft, first_name, last_name, avatar_path, active_exam_profile_id").eq("id", sweepId).maybeSingle(),
    db().from("user_plans").select("plan").eq("user_id", sweepId).maybeSingle(),
    db().from("user_settings").select("tour_state").eq("user_id", sweepId).maybeSingle(),
    db().from("exam_profiles").select("id, exam_kind, level, exam_date, confidence").eq("user_id", sweepId),
  ]);
  return { profile: profile.data, plan: plan.data?.plan ?? null, settings: Boolean(settings.data), exams: exams.data ?? [] };
}

test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  expect(sweepId).toMatch(/^[0-9a-f-]{36}$/);
  await clearSweepBilling(sweepId);
});
test.beforeEach(async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "one sweep student, one browser");
  test.setTimeout(240_000);
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  const csp = (await page.request.get("/")).headers()["content-security-policy"] ?? "";
  const project = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(csp)?.[1];
  expect(project, "the site's auth project, from its CSP").toBeTruthy();
  await context.addInitScript((name) => {
    if (location.pathname.startsWith("/dashboard")) return;
    const real = Object.getOwnPropertyDescriptor(Document.prototype, "cookie")!;
    Object.defineProperty(document, "cookie", { configurable: true, get: () => `${real.get!.call(document)}; ${name}=x`, set: (value) => real.set!.call(document, value) });
  }, `sb-${project}-auth-token`);
});
test.afterAll(async () => {
  if (sweepId) await newAccount();
});

const welcome = (page: Page) => page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" });
const profileStep = (page: Page) => page.getByRole("heading", { name: "Utwórz swój profil" });
const sidebar = (page: Page) => page.getByRole("button", { name: "Twoje konto" });
const next = (page: Page) => page.getByRole("button", { name: "Dalej", exact: true }).click();

/** The site's own button; the arrival screen answers the click. */
async function enters(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: "Przejdź do panelu" }).first().click();
  await expect(page.locator(".entry-screen")).not.toHaveCount(0);
}
async function fillsProfile(page: Page) {
  await page.getByLabel("Nazwisko").fill("Nowak");
  await page.getByLabel("Wiek").fill("14");
  await page.locator("input[type=file]").setInputFiles("public/web-app-manifest-192x192.png");
  await next(page);
}
/** Next year's session and the third confidence: neither is what the onboarding falls back to. */
const picks = async (page: Page) => {
  await page.getByRole("radio").nth(1).click();
  await next(page);
  await page.getByRole("radio").nth(2).click();
  await next(page);
};
/** From the topics to Start, on Free. */
async function finishes(page: Page, lands = "/dashboard") {
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Może później" }).click();
  await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: /Może później|Dalej/ }).first().click();
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
  await page.waitForURL((url) => url.pathname === lands, { timeout: 60_000 });
  if (lands === "/dashboard") await expect(sidebar(page)).toBeVisible({ timeout: 60_000 });
}
async function everythingSaved() {
  const after = await rows();
  console.log("saved:", JSON.stringify(after));
  expect(after).toMatchObject({ plan: "free", settings: true, profile: { onboarding_state: "done", onboarding_draft: null, first_name: "Sweep", last_name: "Nowak", avatar_path: expect.any(String) } });
  expect(after.exams).toHaveLength(1);
  expect(after.exams[0]).toMatchObject({ id: after.profile!.active_exam_profile_id, exam_kind: "e8", exam_date: mainSession("e8", 1).date, confidence: 2 });
}

test("an account older than our tables: the button, the onboarding, Free, Start; clicked again: Start", async ({ page }) => {
  await noRows();
  expect(await rows()).toEqual({ profile: null, plan: null, settings: false, exams: [] });
  await enters(page);
  await expect(welcome(page)).toBeVisible({ timeout: 60_000 });
  console.log("rows at the first step:", JSON.stringify(await rows()));
  await next(page);
  await page.getByLabel("Imię").fill("Sweep");
  await fillsProfile(page);
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await picks(page);
  await page.waitForTimeout(2_000);
  console.log("rows half-way:", JSON.stringify(await rows()));
  await finishes(page);
  await everythingSaved();

  // Again, from the site, and in a tab that knows nothing: Start, never the onboarding.
  const visited: string[] = [];
  page.on("framenavigated", (frame) => frame === page.mainFrame() && visited.push(new URL(frame.url()).pathname));
  await enters(page);
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });
  await expect(sidebar(page)).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(3_000);
  await expect(sidebar(page)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe("/dashboard");
  expect(visited).not.toContain("/dashboard/onboarding");
  await expect(page.getByText("Nie udało się wczytać konta.")).toHaveCount(0);
});

// The surname, the age and the photo are never in a draft, so it resumes at the profile step (L4, SCHEMA.md §1); the
// answers after it are still there.
test("left half-way: the button opens the profile step, with every later answer kept", async ({ page, context }) => {
  await newAccount();
  await enters(page);
  await expect(welcome(page)).toBeVisible({ timeout: 60_000 });
  await next(page);
  await page.getByLabel("Imię").fill("Sweep");
  await fillsProfile(page);
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await picks(page);
  await expect.poll(async () => ((await rows()).profile?.onboarding_draft as { step?: string } | null)?.step, { timeout: 15_000 }).toBe("topics");
  await page.close();

  const later = await context.newPage();
  await enters(later);
  await expect(profileStep(later)).toBeVisible({ timeout: 60_000 });
  await expect(later.getByLabel("Imię")).toHaveValue("Sweep");
  await fillsProfile(later);
  await later.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await expect(later.getByRole("radio").nth(1)).toBeChecked();
  await next(later);
  await expect(later.getByRole("radio").nth(2)).toBeChecked();
  await next(later);
  await finishes(later);
  await everythingSaved();
});

// SHARE-LINK: a brand new student who opened /t/<code> before signing in gets the shared training after the onboarding.
test("a shared training opened first: the onboarding, then the form with its settings", async ({ page, context }) => {
  await newAccount();
  const settings = { v: 1, s: "math", t: ["math.liczby.potegi-i-pierwiastki"], d: "mixed", m: "test", n: 7 };
  const { data: code } = await db().rpc("save_training_share", { p_user: sweepId, p_settings: settings });
  // Signed out for the opening, signed in after it.
  await context.clearCookies({ name: "examax-dev-student" });
  await page.goto(`/t/${code}`);
  await expect(page).toHaveURL(`${BASE}/login`);
  await context.addCookies([{ name: "examax-dev-student", value: "1", url: BASE }]);
  await page.goto("/dashboard/enter");
  await expect(welcome(page)).toBeVisible({ timeout: 60_000 });
  await next(page);
  await page.getByLabel("Imię").fill("Sweep");
  await fillsProfile(page);
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await picks(page);
  await finishes(page, "/dashboard/training/new");
  const form = page.getByRole("dialog", { name: "Nowy trening" });
  await expect(form.getByRole("slider", { name: "Liczba zadań" })).toHaveAttribute("aria-valuenow", "7", { timeout: 60_000 });
  expect((await context.cookies(`${BASE}/dashboard`)).some((entry) => entry.name === "examax-share")).toBe(false);
  expect((await rows()).profile).toMatchObject({ onboarding_state: "done" });
  await db().from("training_shares").delete().eq("owner_id", sweepId);
});
