import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";
import { lookShots } from "./shots";
import { isPersonName, tidyName } from "@/lib/dashboard/personName";

/* A real first and last name (16 Dec 2026). The sweep student only; the browser tests are opt-in with NAME=1. */

const BASE = "http://localhost:3000";
const local = !process.env.E2E_BASE_URL && Boolean(sweepStudentEnv());
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";
const stored = async () => (await db().from("profiles").select("first_name, last_name, onboarding_state").eq("id", sweepId).single()).data;

test("the helper: every alphabet passes, digits, emoji and signs don't", () => {
  for (const name of ["Zażółć", "Anna Maria", "Nowak-Kowalska", "O'Neill", "O’Neill", "Nguyễn", "Олена", "Fgfg", "  Jan  "]) expect(isPersonName(name), name).toBe(true);
  for (const name of ["f3f3", "43f34", "", "  ", "-", "J", "Jan😀", "a@b", "Jan_K", "Jan/K", "-Jan"]) expect(isPersonName(name), name).toBe(false);
  expect(tidyName("  Anna   Maria ")).toBe("Anna Maria");
});

test.describe("on examax-dev", () => {
  test.skip(!local, "needs the sweep student on the local dev server");
  test.use({ serverSync: true });

  test.beforeEach(async ({ context, browserName }) => {
    test.skip(browserName !== "chromium" || test.info().project.name !== "chromium", "once is enough");
    test.setTimeout(120_000);
    sweepId ||= (await db().auth.admin.listUsers({ perPage: 1000 })).data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
    await db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: "Sweep", last_name: "Nowak", active_exam_profile_id: null }).eq("id", sweepId);
    await context.addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
  });
  test.afterEach(async () => {
    if (sweepId) await db().from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null }).eq("id", sweepId);
  });

  test("request: a wrong name is left out, and the rest of the batch is saved", async ({ playwright }) => {
    const cookie = (name: string, value: string) => ({ name, value, domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const });
    const api = await playwright.request.newContext({ baseURL: BASE, storageState: { cookies: [cookie("examax-dev-student", "1"), cookie("examax-dev-as", "sweep")], origins: [] } });
    const send = async (ops: object[]) => (await (await api.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops } })).json()).results;
    expect(await send([{ op: "profile", firstName: "f3f3", lastName: "43f34", onboarding: "done" }, { op: "settings", patch: { reminders_time: "18:30" } }])).toEqual([{ ok: true }, { ok: true }]);
    expect(await stored()).toEqual({ first_name: "Sweep", last_name: "Nowak", onboarding_state: "done" });
    expect((await db().from("user_settings").select("reminders_time").eq("user_id", sweepId).single()).data!.reminders_time).toContain("18:30");
    await send([{ op: "profile", firstName: " Anna   Maria ", lastName: "" }, { op: "settings", patch: { reminders_time: "17:00" } }]);
    expect(await stored()).toMatchObject({ first_name: "Anna Maria", last_name: null });
    await api.dispose();
  });

  test("browser: the onboarding and Settings name the wrong field", async ({ page }) => {
    test.skip(!process.env.NAME, "opt-in: NAME=1");
    await page.goto("/dashboard/onboarding");
    await page.getByRole("button", { name: "Dalej" }).click({ timeout: 60_000 });
    const first = page.getByLabel("Imię");
    const last = page.getByLabel("Nazwisko");
    await first.fill("f3f3");
    await expect(page.getByText("Wpisz prawidłowe imię.")).toBeVisible();
    await expect(first).toHaveAttribute("aria-invalid", "true");
    await last.fill("43f34");
    await page.getByLabel("Wiek").fill("14");
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(first).toBeFocused();
    await expect(page.getByText("Wpisz prawidłowe nazwisko.")).toBeVisible();
    await lookShots(page, "name-onboarding");
    await first.fill("Olena");
    await expect(page.getByText("Wpisz prawidłowe imię.")).toHaveCount(0);
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(last).toBeFocused();
    await last.fill("");
    await page.getByRole("button", { name: "Dalej" }).click();
    await expect(first).toHaveCount(0);

    await db().from("profiles").update({ onboarding_state: "done", first_name: "f3f3", last_name: null }).eq("id", sweepId);
    await page.goto("/dashboard/settings");
    const surname = page.getByRole("textbox", { name: "Nazwisko" });
    await expect(page.getByRole("textbox", { name: "Imię" })).toHaveValue("f3f3", { timeout: 60_000 });
    await surname.fill("43f34");
    await page.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect(surname).toBeFocused();
    await expect(page.getByText("Wpisz prawidłowe nazwisko.")).toBeVisible();
    await lookShots(page, "name-settings");
    // The old odd first name stands; the surname still saves.
    await surname.fill("Nowak");
    await page.getByRole("button", { name: "Zapisz zmiany" }).click();
    await expect.poll(stored).toMatchObject({ first_name: "f3f3", last_name: "Nowak" });
  });
});
