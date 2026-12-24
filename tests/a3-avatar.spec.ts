import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * A3 (8 Dec 2026): the profile photo. A phone-sized original (3 MB) goes through the onboarding and through Settings,
 * is shrunk in the browser to a 512px JPEG and stored once: profiles.avatar_path set, exactly one object under
 * avatars/<id>/, the old one removed. 5 MB and a non-image are refused with their line.
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only), never the dev student. Its rows are
 * reset by id before and after, through examax-dev's service key. A3_SHOTS=<dir> saves the report screenshots
 * (A3_THEME=dark for the dark set); A3_PROOF=<file> the rows after each upload.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const theme = process.env.A3_THEME === "dark" ? "dark" : "light";
let sweepId = "";

/** A real JPEG padded past its end marker: decoders stop at the marker, so it reads like a big phone photo. */
function photo(megabytes: number) {
  const jpeg = readFileSync("public/about/clouds.jpg");
  const buffer = Buffer.alloc(megabytes * 1024 * 1024);
  jpeg.copy(buffer);
  return { name: `photo-${megabytes}mb.jpg`, mimeType: "image/jpeg", buffer };
}
const NOT_AN_IMAGE = { name: "notatki.txt", mimeType: "text/plain", buffer: Buffer.from("To nie jest zdjęcie.") };

async function shot(page: Page, name: string) {
  if (!process.env.A3_SHOTS) return;
  mkdirSync(process.env.A3_SHOTS, { recursive: true });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${process.env.A3_SHOTS}/${name}-${theme}.png` });
}

/** The sweep student's photo on examax-dev: the profile's path and the objects in its own folder. */
async function stored() {
  const client = db();
  const [{ data: profile }, { data: objects }] = await Promise.all([client.from("profiles").select("avatar_path").eq("id", sweepId).maybeSingle(), client.storage.from("avatars").list(sweepId)]);
  return { path: (profile as { avatar_path: string | null } | null)?.avatar_path ?? null, objects: (objects ?? []).map((object) => `${sweepId}/${object.name}`) };
}

/** Report evidence: the profile row and the bucket folder (storage.objects through the Storage API), straight from examax-dev. */
async function proof(label: string) {
  if (!process.env.A3_PROOF) return;
  const { data, error } = await db().storage.from("avatars").list(sweepId);
  const objects = data?.map((object) => ({ name: `${sweepId}/${object.name}`, size: object.metadata?.size, mimetype: object.metadata?.mimetype, created_at: object.created_at }));
  appendFileSync(process.env.A3_PROOF, JSON.stringify({ label, at: new Date().toISOString(), profiles_avatar_path: (await stored()).path, storage_objects: objects ?? error }, null, 1) + "\n");
}

async function resetSweep() {
  const client = db();
  const { objects } = await stored();
  if (objects.length) await client.storage.from("avatars").remove(objects);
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

test.beforeEach(async ({ context, baseURL, browserName }) => {
  test.skip(browserName !== "chromium", "one browser writes the sweep student");
  test.setTimeout(180_000);
  await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: baseURL! }]);
  if (theme === "dark") await db().from("user_settings").update({ appearance: "dark" }).eq("user_id", sweepId);
});

const pictureLine = (page: Page) => page.locator("p[role=alert]");

test("onboarding: 5 MB and a non-image are refused; a 3 MB photo is kept and saved at the finish", async ({ page }) => {
  await page.goto("/dashboard/onboarding");
  await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Dalej" }).click();
  await expect(page.getByText("Maks. 4 MB")).toBeVisible();
  const input = page.locator('input[type="file"]');

  await input.setInputFiles(photo(5));
  await expect(pictureLine(page)).toHaveText("Zdjęcie może mieć maks. 4 MB.");
  await input.setInputFiles(NOT_AN_IMAGE);
  await expect(pictureLine(page)).toHaveText("Wybierz plik ze zdjęciem.");

  await input.setInputFiles(photo(3));
  await expect(pictureLine(page)).toHaveCount(0);
  const preview = page.locator('img[src^="data:image/jpeg"]').first();
  await expect(preview).toBeVisible();
  expect(await preview.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([512, 512]);
  await page.getByLabel("Imię").fill("Sweep");
  await page.getByLabel("Wiek").fill("14");
  await shot(page, "onboarding-profile-step");

  // The shortest way to the finish (the eighth-grade exam, the rest skipped, Free).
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

  await expect.poll(async () => (await stored()).path, { timeout: 30_000 }).toMatch(new RegExp(`^${sweepId}/avatar-.+\\.jpg$`));
  const { path, objects } = await stored();
  expect(objects).toEqual([path]);
  await proof("after the onboarding's photo");
});

test("Settings: 5 MB and a non-image are refused; a second 3 MB photo replaces the first and shows after a reload", async ({ page }) => {
  const before = (await stored()).path;
  expect(before, "the onboarding test runs first").not.toBeNull();
  // The first-run tour would sit over the page; this test is about the photo.
  await db().from("user_settings").update({ tour_state: "done" }).eq("user_id", sweepId);
  await page.goto("/dashboard/settings");
  await expect(page.getByText("Kwadratowe, do 4 MB")).toBeVisible({ timeout: 60_000 });
  const input = page.locator('input[type="file"]');

  await input.setInputFiles(photo(5));
  await expect(page.getByText("Zdjęcie może mieć maks. 4 MB.")).toBeVisible();
  await input.setInputFiles(NOT_AN_IMAGE);
  await expect(page.getByText("Wybierz plik ze zdjęciem.")).toBeVisible();
  expect((await stored()).path).toBe(before);

  await input.setInputFiles(photo(3));
  await expect(page.getByText("Zdjęcie profilowe zmienione.")).toBeVisible({ timeout: 30_000 });
  await expect.poll(async () => (await stored()).path, { timeout: 30_000 }).not.toBe(before);
  const { path, objects } = await stored();
  expect(path).toMatch(new RegExp(`^${sweepId}/avatar-.+\\.jpg$`));
  expect(objects).toEqual([path]);
  await proof("after the Settings photo");

  await page.reload();
  await expect(page.getByText("Kwadratowe, do 4 MB")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Usuń" })).toBeVisible();
  await shot(page, "settings-general-with-photo");
});
