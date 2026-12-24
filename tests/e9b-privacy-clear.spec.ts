import { expect, test } from "./fixtures";
import { BASE, ask, chatIds, converse, count, db, field, openDelete, row, sweep, sweepTutor, threadOf, tokenRows } from "./sweepTutor";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * E9b (9 Dec 2026) and CHATS part 1 (20 Dec 2026): what the student deletes is deleted on the server, not only in this
 * browser: Prywatność › Wyczyść historię and Wyczyść pamięć, and one conversation's "Usuń rozmowę".
 *
 * As the sweep student (`examax-dev-as=sweep`, development and localhost only), in test mode (the scripted model, no
 * tokens). The conversations are made by the app itself: until 20 Dec this spec inserted them with an exam profile,
 * which the app never did, so it passed while the clear deleted nothing. Everything it set is put back afterwards.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

sweepTutor();

test("Wyczyść historię deletes every conversation, in both profiles and in none, and Wyczyść pamięć the memory", async ({ page }) => {
  test.setTimeout(150_000);
  await converse(page, "Pierwsza rozmowa");
  await db().from("profiles").update({ active_exam_profile_id: sweep.secondId }).eq("id", sweep.id);
  await converse(page, "Druga rozmowa");
  // One this browser has never seen, with a profile and a token row: the clear takes it too.
  const other = await db().from("ai_chats").insert({ user_id: sweep.id, exam_profile_id: sweep.profileId, title: "Z innego urządzenia", context_budget: 8000 }).select("id").single();
  await db().rpc("add_chat_tokens", { p_user: sweep.id, p_chat: other.data!.id, p_in: 3, p_out: 2, p_summary: 0 });
  const ids = await chatIds();
  expect([ids.length, await count("ai_messages"), await tokenRows(ids)]).toEqual([3, 4, 1]);

  await page.goto("/dashboard/settings/privacy");
  // The count covers both profiles.
  await expect(page.getByText("2 rozmowy")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Rozmowy z Korepetytorem AI.")).toBeVisible();
  await page.getByRole("button", { name: "Wyczyść historię" }).click();
  await expect(page.getByRole("dialog").getByText("Usuniesz wszystkie rozmowy, także z innych profili egzaminu. Wyniki i roadmapa zostają.")).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Wyczyść rozmowy" }).click();
  await expect(page.getByText("Historia rozmów wyczyszczona.")).toBeVisible();
  await expect(page.getByText("Brak rozmów")).toBeVisible();
  expect([await count("ai_chats"), await count("ai_messages"), await tokenRows(ids)]).toEqual([0, 0, 0]);
  // Deleting gives nothing back: both sessions and the tokens stay counted.
  const usage = (await db().from("ai_usage_daily").select("sessions_used, tokens_used").eq("user_id", sweep.id).single()).data;
  expect(usage).toEqual({ sessions_used: 2, tokens_used: 5 });

  await page.getByRole("button", { name: "Wyczyść pamięć" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Wyczyść pamięć" }).click();
  await expect(page.getByText("Pamięć wyczyszczona.")).toBeVisible();
  await expect.poll(() => count("tutor_memory")).toBe(0);
  await expect(page.getByText("0 wpisów")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Brak rozmów")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("0 wpisów")).toBeVisible();
  expect([await count("ai_chats"), await count("ai_messages"), await count("tutor_memory")]).toEqual([0, 0, 0]);
});

test("a refused clear and a refused delete keep the conversation", async ({ page }) => {
  test.setTimeout(120_000);
  await converse(page, "Zostaje");
  await page.route("**/api/dashboard/me", (route) => (/chats\.clear|chat\.delete/.test(route.request().postData() ?? "") ? route.fulfill({ status: 500, body: "{}" }) : route.continue()));
  const dialog = await openDelete(page, "Zostaje");
  await dialog.getByRole("button", { name: "Usuń rozmowę" }).click();
  await expect(page.getByText("Nie udało się usunąć rozmowy. Spróbuj ponownie.")).toBeVisible();
  await expect(row(page, "Zostaje")).toBeAttached();
  await expect(threadOf(page)).toBeVisible();

  await page.goto("/dashboard/settings/privacy");
  await page.getByRole("button", { name: "Wyczyść historię" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Wyczyść rozmowy" }).click();
  await expect(page.getByText("Nie udało się wyczyścić. Spróbuj ponownie.")).toBeVisible();
  await expect(page.getByText("1 rozmowa")).toBeVisible();
  expect(await count("ai_chats")).toBe(1);
});

test("deleting one conversation deletes that one, busy meanwhile, and waits offline", async ({ page, context }) => {
  test.setTimeout(150_000);
  await converse(page, "Ta zostaje");
  const [kept] = await chatIds();
  await converse(page, "Ta znika");
  const dialog = await openDelete(page, "Ta znika");
  const button = dialog.getByRole("button", { name: "Usuń rozmowę" });
  await context.setOffline(true);
  await expect(button).toBeDisabled({ timeout: 30_000 });
  await context.setOffline(false);
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await page.route("**/api/dashboard/me", async (route) => {
    if ((route.request().postData() ?? "").includes("chat.delete")) await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toHaveAttribute("aria-busy", "true");
  await expect(page.getByText("Usunięto rozmowę.")).toBeVisible();
  await expect(row(page, "Ta znika")).toHaveCount(0);
  await expect(row(page, "Ta zostaje")).toBeAttached();
  expect(await chatIds()).toEqual([kept]);
});

test("deleted while its first answer is being written, a conversation leaves nothing behind", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/dashboard/tutor");
  await ask(page, "#slow Wytłumacz powoli");
  await expect.poll(() => count("ai_chats"), { timeout: 30_000 }).toBe(1);
  // "Nowa rozmowa" until the first answer ends (the title comes with it).
  const dialog = await openDelete(page, "Nowa rozmowa");
  await dialog.getByRole("button", { name: "Usuń rozmowę" }).click();
  await expect(page.getByText("Usunięto rozmowę.")).toBeVisible();
  expect([await count("ai_chats"), await count("ai_messages")]).toEqual([0, 0]);
  // Past the answer's end: the server and the browser still have nothing, and nothing is said about it.
  await page.waitForTimeout(25_000);
  await expect(page.getByText("Ta rozmowa została usunięta.")).toHaveCount(0);
  await expect(row(page, "Nowa rozmowa")).toHaveCount(0);
  await page.reload();
  await expect(field(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Opcje rozmowy: / })).toHaveCount(0);
  expect([await count("ai_chats"), await count("ai_messages")]).toEqual([0, 0]);
});

test("a conversation deleted on another device leaves this browser, and the typed question waits in a new one", async ({ page }) => {
  test.setTimeout(120_000);
  await converse(page, "Otwarta tutaj");
  await db().from("ai_chats").delete().eq("user_id", sweep.id);
  await ask(page, "A co z pierwiastkami?");
  await expect(page.getByText("Ta rozmowa została usunięta.")).toBeVisible({ timeout: 30_000 });
  await expect(row(page, "Otwarta tutaj")).toHaveCount(0);
  await expect(page.getByText("Tej rozmowy już nie ma")).toHaveCount(0);
  await expect(field(page)).toHaveValue("A co z pierwiastkami?");
  await field(page).press("Enter");
  await expect(threadOf(page).getByText("A co z pierwiastkami?")).toBeVisible();
  await expect.poll(() => count("ai_messages"), { timeout: 30_000 }).toBe(2);
});

test("another student's conversation stays, also when an operation carries its id", async ({ page }) => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  const dev = data.users.find((user) => user.email === "dev-student@examax.test")!.id;
  const theirs = await db().from("ai_chats").insert({ user_id: dev, title: "CHATS", context_budget: 8000 }).select("id").single();
  expect(theirs.error).toBeNull();
  const id = theirs.data!.id;
  try {
    for (const op of [{ op: "chat.delete", id }, { op: "chats.clear" }]) {
      const answer = await page.request.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops: [op] } });
      expect(answer.ok()).toBe(true);
    }
    expect((await db().from("ai_chats").select("id").eq("id", id)).data).toHaveLength(1);
  } finally {
    await db().from("ai_chats").delete().eq("id", id).eq("user_id", dev);
  }
});
