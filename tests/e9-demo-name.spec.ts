import type { Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * E9a (9 Dec 2026): a new account starts with no name. Before, the store's first state took the demo student's
 * "Ala Nowak" (lib/dashboard/demo.ts), and an account that gave only a first name in the onboarding kept "Nowak" as its
 * surname ("Sweep Nowak", 8 Dec). Here the sweep student, reset, gives only "Sweep": Settings › Ogólne and the account
 * menu show "Sweep" and no surname.
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only). Its rows are reset by id before and
 * after, through examax-dev's service key. E9_SHOTS=<dir> saves the screenshots (E9_THEME=dark for the dark set).
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const theme = process.env.E9_THEME === "dark" ? "dark" : "light";
let sweepId = "";

async function shot(page: Page, name: string) {
  if (!process.env.E9_SHOTS) return;
  mkdirSync(process.env.E9_SHOTS, { recursive: true });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${process.env.E9_SHOTS}/${name}-${theme}.png` });
}

async function resetSweep() {
  const client = db();
  const { data: objects } = await client.storage.from("avatars").list(sweepId);
  if (objects?.length) await client.storage.from("avatars").remove(objects.map((object) => `${sweepId}/${object.name}`));
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null, avatar_path: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client
    .from("user_settings")
    .update({ appearance: "light", tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", reminders_push: false, reminders_email: false, discovery_source: null, learner_status: null, daily_goal_minutes: null })
    .eq("user_id", sweepId);
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  await resetSweep();
});

test.afterAll(async () => {
  if (sweepId) await resetSweep();
});

test("a first name alone in the onboarding: no surname in Settings or the account menu", async ({ page, context, baseURL, browserName }) => {
  test.skip(browserName !== "chromium", "one browser writes the sweep student");
  test.setTimeout(180_000);
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: baseURL! }]);
  if (theme === "dark") await db().from("user_settings").update({ appearance: "dark" }).eq("user_id", sweepId);

  await page.goto("/dashboard/onboarding");
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Dalej" }).click();
  // The new account's own state: no name filled in for it.
  await expect(page.getByLabel("Imię")).toHaveValue("");
  await page.getByLabel("Imię").fill("Sweep");
  await page.getByLabel("Wiek").fill("14");

  // The shortest way to the finish (the eighth-grade exam, the rest skipped, Free), as tests/a3-avatar.spec.ts.
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Może później" }).click();
  await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: /Może później|Dalej/ }).first().click();
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
  await page.waitForURL((url) => url.pathname === "/dashboard", { timeout: 60_000 });

  // The first-run tour would sit over the page; this test is about the name.
  await db().from("user_settings").update({ tour_state: "done" }).eq("user_id", sweepId);
  // As another device (or the next sign-in) sees it: this browser's copy gone, the store starts from its first state
  // and takes the name from the server. That first state is where the demo's surname came from.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/dashboard/settings");
  await expect(page.getByRole("textbox", { name: "Imię" })).toHaveValue("Sweep", { timeout: 60_000 });
  await expect(page.getByRole("textbox", { name: /Nazwisko/ })).toHaveValue("");
  await expect(page.getByText("Sweep", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Nowak/)).toHaveCount(0);
  await shot(page, "settings-general-no-surname");

  await page.getByRole("button", { name: "Twoje konto" }).click();
  const menu = page.getByRole("dialog", { name: "Twoje konto" });
  await expect(menu.getByText("Sweep", { exact: true })).toBeVisible();
  await expect(menu.getByText(/Nowak/)).toHaveCount(0);
  await shot(page, "account-menu-no-surname");
});
