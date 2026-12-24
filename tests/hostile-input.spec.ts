import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { BASE, db, sweep, sweepTutor } from "./sweepTutor";

/**
 * SEC2 item 7 (21 Dec 2026): nothing a student types or uploads, and nothing the tutor writes, runs as script or SQL.
 * The rows are put on examax-dev as the sweep student's and read back through the real pages. Also item 3's cap of ten
 * exam profiles as the app shows it. Chromium only; the student is reset before and after.
 */

test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

const RUN = "window.__ran=1";
const IMG = `<img src=x onerror="${RUN}">`;
const HOSTILE = [
  IMG,
  `<script>${RUN}</script>`,
  `<svg onload="${RUN}"></svg>`,
  `[klik](javascript:${RUN})`,
  `![obraz](javascript:${RUN})`,
  `<a href="javascript:${RUN}">klik</a>`,
  `$\\href{javascript:${RUN}}{x}$`,
  `$\\htmlData{x=1}{y}$ $\\includegraphics{https://evil.example/x.png}$`,
  `| <img src=x onerror=${RUN}> | b |\n|---|---|\n| <iframe srcdoc="<script>parent.__ran=1</script>"></iframe> | d |`,
  `\`\`\`wykres\n{"type":"function","f":"alert(1)","x":[-1,1],"title":"${IMG.replace(/"/g, "'")}"}\n\`\`\``,
  `'; drop table public.profiles; --`,
].join("\n\n");

/** Nothing ran, and nothing that could run is in the page. */
async function expectInert(page: Page, where: string) {
  await page.waitForTimeout(800);
  const found = await page.evaluate(() => ({
    ran: (window as unknown as { __ran?: number }).__ran ?? null,
    handlers: [...document.querySelectorAll("*")].filter((node) => [...node.attributes].some((attribute) => /^on/i.test(attribute.name))).map((node) => node.outerHTML.slice(0, 120)),
    links: [...document.querySelectorAll("a[href], form[action], iframe, object, embed")].filter((node) => /^(iframe|object|embed)$/i.test(node.tagName) || /^\s*(javascript|data|vbscript):/i.test(node.getAttribute("href") ?? node.getAttribute("action") ?? "")).map((node) => node.outerHTML.slice(0, 120)),
    images: [...document.querySelectorAll("img")].map((image) => image.getAttribute("src") ?? "").filter((src) => src === "x" || /evil\.example|^javascript:/.test(src)),
  }));
  expect(found, where).toEqual({ ran: null, handlers: [], links: [], images: [] });
}

test("a name, a note, a training, a notice, a question and the tutor's reply are only ever text", async ({ page }) => {
  test.setTimeout(180_000);
  const must = async (write: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await write;
    if (error) throw new Error(error.message);
  };
  const chat = crypto.randomUUID();
  await must(db().from("profiles").update({ first_name: "<b onclick=x>Ala</b>" }).eq("id", sweep.id));
  await must(db().from("tutor_memory").insert({ user_id: sweep.id, exam_profile_id: sweep.profileId, section: "learning", text: IMG }));
  await must(db().from("practice_templates").insert({ user_id: sweep.id, exam_profile_id: sweep.profileId, title: IMG, subject_id: (await db().from("subjects").select("id").eq("code", "math").single()).data!.id, mode: "learning", filters: {} }));
  await must(db().from("notifications").insert({ user_id: sweep.id, category: "announcements", slot: `hostile-${chat}`, title: IMG, body: IMG, href: "/dashboard" }));
  await must(db().from("ai_chats").insert({ id: chat, user_id: sweep.id, exam_profile_id: sweep.profileId, title: IMG }));
  await must(db().from("ai_messages").insert({ chat_id: chat, user_id: sweep.id, role: "user", content: HOSTILE }));
  await must(db().from("ai_messages").insert({ chat_id: chat, user_id: sweep.id, role: "assistant", content: HOSTILE }));
  try {
    for (const path of ["/dashboard", `/dashboard/tutor/chat/${chat}`, "/dashboard/tutor/memory", "/dashboard/training", "/dashboard/settings"]) {
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible({ timeout: 30_000 });
      if (path.includes("/chat/")) await expect(page.locator("main").getByText("drop table public.profiles", { exact: false }).first()).toBeVisible({ timeout: 30_000 });
      if (path.endsWith("/memory")) await expect(page.locator("main").getByText(IMG).first()).toBeVisible({ timeout: 30_000 });
      if (path.endsWith("/settings")) await expect(page.locator('input[value="<b onclick=x>Ala</b>"]')).toBeVisible({ timeout: 30_000 });
      await expectInert(page, path);
    }
    // A note the server has stays after a reload (the first load used to leave the notes out).
    await page.goto("/dashboard/tutor/memory");
    await page.reload();
    await expect(page.locator("main").getByText(IMG).first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /^Powiadomienia/ }).first().click();
    await expect(page.getByText(IMG).first()).toBeVisible();
    await expectInert(page, "the notices");
    // The table named in the message is still there.
    expect((await db().from("profiles").select("id").eq("id", sweep.id)).data).toHaveLength(1);
  } finally {
    await db().from("notifications").delete().eq("user_id", sweep.id);
    await db().from("practice_templates").delete().eq("user_id", sweep.id);
  }
});

test("a photo that is really an SVG or a page is refused, whatever it says it is", async ({ page }) => {
  const files = async () => ((await db().storage.from("avatars").list(sweep.id)).data ?? []).length;
  const before = await files();
  for (const body of [`<svg xmlns="http://www.w3.org/2000/svg" onload="${RUN}"/>`, `<!doctype html><script>${RUN}</script>`, "GIF89a<script>1</script>"])
    for (const type of ["image/png", "image/svg+xml", "text/html"]) {
      const answer = await page.request.post("/api/dashboard/me/avatar", { data: Buffer.from(body), headers: { origin: BASE, "content-type": type } });
      expect([answer.status(), ((await answer.json()) as { message: string }).message]).toEqual([422, "not_an_image"]);
    }
  expect(await files()).toBe(before);
});

test("SQL and filter syntax in a request is a refused value, never part of a query", async ({ page }) => {
  const headers = { origin: BASE, "sec-fetch-site": "same-origin" };
  for (const path of ["/api/dashboard/topics/counts?subject=math'%20or%201=1--", "/api/dashboard/topics/total?subject=math&exam=matura&topics=a,id.neq.0)", "/api/dashboard/papers?exam=mp)%20or%20(1.eq.1", "/api/dashboard/me?parts=chat&id=1'%20or%20'1'='1", "/api/dashboard/files/1'%20or%201=1"]) {
    const answer = await page.request.get(path, { headers });
    expect([200, 400, 404, 422], path).toContain(answer.status());
    // An unknown topic is a topic with no tasks.
    if (answer.status() === 200) expect(await answer.text(), path).not.toMatch(/content_md|syntax|relation|[1-9]\d* *(tasks|zada)/i);
  }
});

test("ten exam profiles: nothing offers an eleventh, and a refused one doesn't stay in the browser", async ({ page }) => {
  test.setTimeout(120_000);
  const row = { user_id: sweep.id, exam_kind: "matura", level: "basic", subjects: ["math"], exam_date: "2027-05-04", pace: 5, confidence: 1 };
  const kept = async () => ((await db().from("exam_profiles").select("id").eq("user_id", sweep.id)).data ?? []).map((entry) => entry.id as string).sort();
  const shown = () => page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? "{}") as { profiles?: Array<{ id: string }> }).profiles?.map((profile) => profile.id).sort() ?? [], `examax:dashboard:v1:${sweep.id}`);
  const add = page.getByRole("button", { name: "Dodaj profil" });
  const extra: string[] = [];
  const insert = async (count: number) => {
    const { data, error } = await db().from("exam_profiles").insert(Array.from({ length: count }, () => row)).select("id");
    if (error) throw error;
    extra.push(...data.map((entry) => entry.id as string));
  };
  try {
    await insert(7);
    await page.goto("/dashboard/settings/exam");
    await expect.poll(async () => (await shown()).length, { timeout: 30_000 }).toBe(9);
    await add.click();
    // Meanwhile another device adds the tenth.
    await insert(1);
    await page.getByRole("dialog").getByRole("button", { name: "Dodaj profil" }).click();
    await expect.poll(shown, { timeout: 30_000 }).toEqual(await kept());
    expect(await kept()).toHaveLength(10);
    await page.goto("/dashboard/settings/exam");
    await expect(page.getByRole("heading", { name: "Profile egzaminów" })).toBeVisible({ timeout: 30_000 });
    await expect.poll(async () => (await shown()).length, { timeout: 30_000 }).toBe(10);
    await expect(add).toHaveCount(0);
  } finally {
    if (extra.length) await db().from("exam_profiles").delete().in("id", extra);
  }
});
