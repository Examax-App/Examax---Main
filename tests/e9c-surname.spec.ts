import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * E9b/E9c (9 Dec 2026): the surname is optional and kept on the server (profiles.last_name), so it follows the student
 * to another browser. Saved in Settings › Ogólne it is in the table and comes back in a fresh browser copy; an emptied
 * field is null again.
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only), set up and reset through examax-dev's
 * service key.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";

async function lastName() {
  const { data, error } = await db().from("profiles").select("last_name").eq("id", sweepId).single();
  if (error) throw error;
  return data.last_name as string | null;
}

async function reset() {
  const client = db();
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending" }).eq("user_id", sweepId);
}

/** Settings › Ogólne in a browser with no copy of its own: what shows came from the server. */
async function openFresh(page: Page) {
  await page.goto("/dashboard/settings");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Imię" })).toHaveValue("Sweep", { timeout: 60_000 });
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  await reset();
  const client = db();
  const { data: profile, error } = await client
    .from("exam_profiles")
    .insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 })
    .select("id")
    .single();
  if (error) throw error;
  for (const write of [
    client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId),
    client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweepId),
  ]) {
    const { error: refused } = await write;
    if (refused) throw refused;
  }
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test("an optional surname is kept on the server, and an emptied one is null", async ({ page }) => {
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: "http://localhost:3000" }]);
  await openFresh(page);
  const surname = page.getByRole("textbox", { name: /Nazwisko/ });
  await expect(surname).toHaveValue("");

  await surname.fill("Testowa");
  await page.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect.poll(lastName).toBe("Testowa");
  await openFresh(page);
  await expect(page.getByRole("textbox", { name: /Nazwisko/ })).toHaveValue("Testowa");
  await expect(page.locator("section h2").first()).toHaveText("Sweep Testowa");

  await page.getByRole("textbox", { name: /Nazwisko/ }).fill("");
  await page.getByRole("button", { name: "Zapisz zmiany" }).click();
  await expect.poll(lastName).toBeNull();
  await openFresh(page);
  await expect(page.getByRole("textbox", { name: /Nazwisko/ })).toHaveValue("");
  await expect(page.locator("section h2").first()).toHaveText("Sweep");
});
