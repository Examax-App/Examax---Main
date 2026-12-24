import type { BrowserContext, Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * Brief O2 (13 Dec 2026): the passkey popup is one screen, offered once per account, ever. As the sweep student
 * (`examax-dev-as=sweep`, development and localhost only), from a fresh onboarding: the popup comes up once over the
 * plan step; on localhost (no passkeys off examax.app) "Dodaj klucz dostępu" closes it in one step; after the
 * onboarding it never shows on Start, after a reload, or in a fresh browser context. The student is reset afterwards.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.use({ serverSync: true });
test.describe.configure({ mode: "serial" });

const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const POPUP = "Dodaj klucz dostępu";
let sweepId = "";

async function reset() {
  const client = db();
  await client.from("user_topic_prefs").delete().eq("user_id", sweepId);
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
  await client.from("exam_profiles").delete().eq("user_id", sweepId);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", reduce_motion: false }).eq("user_id", sweepId);
}

const promptState = async () => ((await db().from("user_settings").select("passkey_prompt_state").eq("user_id", sweepId).single()).data as { passkey_prompt_state: string } | null)?.passkey_prompt_state;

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

/** Counts every time a dialog named like the popup opens in this page, across its navigations. */
async function countPopups(page: Page) {
  await page.addInitScript((name) => {
    const seen = new WeakSet<Element>();
    const w = window as unknown as { o2Popups?: number };
    w.o2Popups = Number(sessionStorage.getItem("o2:popups") ?? 0);
    new MutationObserver(() => {
      for (const dialog of document.querySelectorAll('[role="dialog"]')) {
        const label = dialog.getAttribute("aria-labelledby");
        const title = label ? document.getElementById(label)?.textContent?.trim() : null;
        if (title === name && !seen.has(dialog)) {
          seen.add(dialog);
          w.o2Popups = (w.o2Popups ?? 0) + 1;
          sessionStorage.setItem("o2:popups", String(w.o2Popups));
        }
      }
    }).observe(document, { childList: true, subtree: true });
  }, POPUP);
}
const popups = (page: Page) => page.evaluate(() => (window as unknown as { o2Popups?: number }).o2Popups ?? 0);

/** The shortest walk to the reminders step (the eighth-grade exam, everything else skipped), as e4-accounts does. */
async function toReminders(page: Page) {
  await page.goto("/dashboard/onboarding");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByLabel("Imię").fill("Sweep");
  await page.getByLabel("Wiek").fill("14");
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("radio").first().click();
  await page.getByRole("button", { name: "Dalej" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await expect(page.getByRole("heading", { name: "Przypominać Ci o nauce?" })).toBeVisible();
}

test.beforeAll(async () => {
  const email = sweepStudentEnv()!.email;
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === email)!.id;
  await reset();
});

test.afterAll(async () => {
  if (sweepId) await reset();
});

test.beforeEach(async ({ browserName }) => {
  test.skip(browserName !== "chromium", "one browser");
});

test("offered once in the onboarding, one step to close on localhost, never again on Start, after a reload or in a fresh context", async ({ page, context, browser }) => {
  test.setTimeout(180_000);
  await student(context);
  await countPopups(page);
  await toReminders(page);

  // Reminders answered → the plan, with the popup over it: offered, so the account's flag is written at once.
  await page.getByRole("button", { name: "Może później" }).click();
  const dialog = page.getByRole("dialog", { name: POPUP });
  await expect(dialog).toBeVisible();
  await expect.poll(promptState, { timeout: 15_000 }).toBe("done");

  // Localhost can't make a passkey: "Dodaj klucz dostępu" closes the popup, with no second screen.
  await dialog.getByRole("button", { name: POPUP }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Klucze dostępu działają tylko na examax.app.")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();

  // Free → the summary → Start.
  await page.getByRole("button", { name: "Zacznij za darmo" }).click();
  await page.getByRole("button", { name: "Przejdź do panelu" }).click({ timeout: 60_000 });
  await page.waitForURL(/\/dashboard\/?$/, { timeout: 60_000 });
  await page.waitForTimeout(4000);
  await expect(page.getByRole("dialog", { name: POPUP })).toHaveCount(0);

  // A reload of Start.
  await page.reload();
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(4000);
  await expect(page.getByRole("dialog", { name: POPUP })).toHaveCount(0);
  expect(await popups(page)).toBe(1);

  // Another browser: a fresh context reads the server's flag.
  const fresh = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "pl-PL" });
  await student(fresh);
  const other = await fresh.newPage();
  await countPopups(other);
  await other.goto("/dashboard");
  await other.waitForLoadState("networkidle").catch(() => undefined);
  await other.waitForTimeout(5000);
  await expect(other.getByRole("dialog", { name: POPUP })).toHaveCount(0);
  expect(await popups(other)).toBe(0);
  await fresh.close();
  expect(await promptState()).toBe("done");
});
