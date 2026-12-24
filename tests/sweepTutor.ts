import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * Korepetytor AI as the sweep student (`examax-dev-as=sweep`, development and localhost only), in test mode: the scripted
 * model, no paid call, no tokens. Shared by the specs about the student's conversations (e9b-privacy-clear, be1-fresh-device).
 */

export const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
/** The sweep student and their two exam profiles (Matura, the active one, and E8), once `sweepTutor()` has set them up. */
export const sweep = { id: "", profileId: "", secondId: "" };
export const BASE = "http://localhost:3000";
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;

export async function count(table: "ai_chats" | "ai_messages" | "tutor_memory") {
  const { count: rows, error } = await db().from(table).select("id", { count: "exact", head: true }).eq("user_id", sweep.id);
  if (error) throw error;
  return rows ?? 0;
}

async function reset() {
  const client = db();
  await client.from("ai_chats").delete().eq("user_id", sweep.id);
  await client.from("training_sessions").delete().eq("user_id", sweep.id);
  await client.from("ai_usage_daily").delete().eq("user_id", sweep.id);
  await client.from("tutor_memory").delete().eq("user_id", sweep.id);
  await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, active_exam_profile_id: null }).eq("id", sweep.id);
  await client.from("exam_profiles").delete().eq("user_id", sweep.id);
  await client.from("user_plans").update({ plan: "free" }).eq("user_id", sweep.id);
  await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", memory_dismissed: [] }).eq("user_id", sweep.id);
}

/** A browser of the sweep student's, in test mode. */
export async function asSweep(page: Page) {
  await page.context().addCookies([
    { name: "examax-dev-as", value: "sweep", url: BASE },
    { name: "examax-ai-test", value: "1", url: BASE },
  ]);
  await page.addInitScript((css) => {
    // The dev panel's switch, remembered: without it the panel clears the test-mode cookie as the page loads.
    const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
    if (document.head) add();
    else document.addEventListener("DOMContentLoaded", add);
  }, HIDE_DEV_UI);
}

export const field = (page: Page) => page.getByLabel("Twoje pytanie");
export const threadOf = (page: Page) => page.locator("main ol:not(ol ol)").last();
/** The sidebar's row of a conversation, and its "⋯". */
export const row = (page: Page, title: string) => page.getByRole("button", { name: `Opcje rozmowy: ${title}` });

export async function ask(page: Page, text: string) {
  await field(page).fill(text);
  await field(page).press("Enter");
}

/** A conversation as a student makes one: asked on Korepetytor AI's page, answered, its id kept by the browser. */
export async function converse(page: Page, title: string) {
  await page.goto("/dashboard/tutor");
  await ask(page, title);
  await expect(threadOf(page).getByText("Napisz, nad czym teraz pracujesz", { exact: false })).toBeVisible({ timeout: 30_000 });
  await expect(row(page, title)).toBeAttached();
  // The store saves 120 ms after a change.
  await page.waitForTimeout(400);
}

export async function openDelete(page: Page, title: string) {
  await row(page, title).click({ force: true });
  await page.getByRole("menuitem", { name: "Usuń rozmowę" }).click();
  return page.getByRole("dialog", { name: "Usunąć rozmowę?" });
}

export const chatIds = async () => ((await db().from("ai_chats").select("id").eq("user_id", sweep.id)).data ?? []).map((entry) => entry.id as string);
/** Token rows of these conversations (ids and counts only, the dev panel's read). */
export const tokenRows = async (ids: string[]) => (((await db().rpc("ai_chat_tokens_week")).data ?? []) as Array<{ chat: string }>).filter((entry) => ids.includes(entry.chat)).length;

/** The sweep student set up before a file's tests, emptied before each, and put back after them. */
export function sweepTutor() {
  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "one browser");
    await db().from("ai_chats").delete().eq("user_id", sweep.id);
    await db().from("ai_usage_daily").delete().eq("user_id", sweep.id);
    await db().from("profiles").update({ active_exam_profile_id: sweep.profileId }).eq("id", sweep.id);
    await asSweep(page);
  });

  test.beforeAll(async () => {
    const email = sweepStudentEnv()!.email;
    const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
    sweep.id = data.users.find((user) => user.email === email)!.id;
    await reset();
    const client = db();
    const { data: profile, error } = await client
      .from("exam_profiles")
      .insert({ user_id: sweep.id, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 })
      .select("id")
      .single();
    if (error) throw error;
    sweep.profileId = profile.id;
    const second = await client.from("exam_profiles").insert({ user_id: sweep.id, exam_kind: "e8", subjects: ["math", "polish", "english"], exam_date: "2027-05-11", pace: 5, confidence: 1 }).select("id").single();
    if (second.error) throw second.error;
    sweep.secondId = second.data.id;
    for (const write of [
      client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: sweep.profileId }).eq("id", sweep.id),
      client.from("user_plans").update({ plan: "max" }).eq("user_id", sweep.id),
      client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }).eq("user_id", sweep.id),
    ]) {
      const { error: refused } = await write;
      if (refused) throw refused;
    }
    const memory = await client.from("tutor_memory").insert([
      { user_id: sweep.id, exam_profile_id: sweep.profileId, section: "learning", text: "Myli wzory skróconego mnożenia." },
      { user_id: sweep.id, exam_profile_id: null, section: "preferences", text: "Woli krótkie odpowiedzi." },
    ]);
    if (memory.error) throw memory.error;
    expect(await count("tutor_memory")).toBe(2);
  });

  test.afterAll(async () => {
    if (sweep.id) await reset();
  });
}
