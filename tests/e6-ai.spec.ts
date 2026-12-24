import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * E6 (13 Dec 2026): the AI layer before the key, proven with "Tryb testowy AI" (the scripted model, no key, no tokens).
 *
 * 1. Code: one model (only gateway.server.ts calls `gateway(` or reads AI_MODEL) and zero data retention on every call.
 * 2. The route as the sweep student (`examax-dev-as=sweep`) with the test-mode cookie: each #hashtag's scenario, the
 *    roadmap card only with the "plan" permission, Pamięć AI on Max only, no token row written, and each limit refusing
 *    exactly at its edge on Free and Max (sessions a day, messages a session, the month's tokens), plus one SQL update
 *    to a number changing the route's behaviour. The reply cap, history window, input cap and tool steps per plan are
 *    proven against the mock model in `pnpm ai:mock` (they need the model's own view of the call).
 * 3. The app: "Wyjaśnij z AI" on Free takes no study session, in a finished practice and in a session; the hashtags in
 *    the real chat UI. E6_SHOTS=<dir> saves light and dark screenshots of each.
 *
 * Everything of the sweep student's AI rows is removed afterwards, and the plan goes back to Free. Chromium only.
 */

const ROUTE = "/api/dashboard/tutor";
const BASE = "http://localhost:3000";
const KEY = "examax:dashboard:v1";
const HIDE_DEV_UI = String.raw`.z-\[65\], nextjs-portal { display: none !important; }`;
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";

async function must<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/** The server's id for an app id (lib/dashboard/data/me.server.ts serverId): a name-based uuid. */
function serverIdFor(userId: string, local: string) {
  const hex = createHash("sha1").update(`examax:${userId}:${local}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16)}${hex.slice(18, 20)}-${hex.slice(20, 32)}`;
}

/** The month's last token that still lets `message` through: room for it (÷ 4) and a full reply (route: tutorCallRefusal). */
const monthEdge = (budget: number, reply: number, message: string) => budget - (Math.ceil(message.length / 4) + reply);

/** Today in Warsaw, as ai_usage_daily keys it. */
const warsawToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date());

/** The sweep student's AI rows, gone; the plan back to Free. */
async function resetAi() {
  const client = db();
  await must(client.from("ai_chats").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("ai_usage_daily").delete().eq("user_id", sweepId).select("day"));
  await must(client.from("tutor_memory").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("tutor_agents").delete().eq("user_id", sweepId).select("id"));
  await must(client.from("user_plans").update({ plan: "free" }).eq("user_id", sweepId).select("user_id"));
}

const setPlan = (plan: "free" | "pro" | "max") => must(db().from("user_plans").update({ plan }).eq("user_id", sweepId).select("user_id"));

/**
 * Today's sessions already opened, and the month's tokens already spent. The tokens go on the 1st of the month: today's
 * tokens also count toward everyone's 2 000 000 a day (the global ceiling), which a Max month would pass.
 */
async function setToday(sessions: number, tokens = 0) {
  await must(db().from("ai_usage_daily").delete().eq("user_id", sweepId).select("day"));
  const today = warsawToday();
  const first = `${today.slice(0, 8)}01`;
  const rows = first === today ? [{ user_id: sweepId, day: today, sessions_used: sessions, tokens_used: tokens }] : [{ user_id: sweepId, day: today, sessions_used: sessions, tokens_used: 0 }, ...(tokens ? [{ user_id: sweepId, day: first, sessions_used: 0, tokens_used: tokens }] : [])];
  await must(db().from("ai_usage_daily").insert(rows).select("day"));
}

type Ask = { kind: string; state: string; proposal?: Record<string, unknown>; text?: string };
type Said = { status: number; json: { code?: string; message?: string; resetsAt?: string } | null; text: string; done: Record<string, unknown> | null; ask: Ask | null; settled: { state: string; first: boolean; memory?: boolean } | null; failed: boolean };

/** One message to the tutor route, as the app sends it, read to its end. */
async function say(page: Page, body: object): Promise<Said> {
  const response = await page.request.post(ROUTE, { headers: { origin: BASE, "x-real-ip": `e6-${randomBytes(6).toString("hex")}` }, data: body });
  const status = response.status();
  if (!(response.headers()["content-type"] ?? "").includes("ndjson")) return { status, json: await response.json().catch(() => null), text: "", done: null, ask: null, settled: null, failed: false };
  const lines = (await response.text())
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { t: string; v?: string });
  // Its one request, without the item id every request has now (several are ai-teach.spec.ts's).
  const asks = (lines.find((line) => line.t === "done") as { asks?: Array<Ask & { item?: string }> } | undefined)?.asks ?? [];
  expect(asks.map((ask) => ask.item)).toEqual(asks.length ? ["a0"] : []);
  for (const ask of asks) delete ask.item;
  return {
    status,
    json: null,
    text: lines.flatMap((line) => (line.t === "text" ? [line.v ?? ""] : [])).join(""),
    done: (lines.find((line) => line.t === "done") as Record<string, unknown> | undefined) ?? null,
    ask: asks[0] ?? null,
    settled: (lines.find((line) => line.t === "settled") as unknown as Said["settled"] | undefined) ?? null,
    failed: lines.some((line) => line.t === "error"),
  };
}

/** A chat of the sweep student's with `asked` of its own messages already in it (the session's count). */
async function chatWith(asked: number) {
  const plan = (await must(db().from("user_plans").select("plan").eq("user_id", sweepId).single())) as { plan: string };
  const chat = (await must(db().from("ai_chats").insert({ user_id: sweepId, title: "E6", session_started_at: new Date().toISOString(), context_budget: plan.plan === "max" ? 27600 : 9000 }).select("id").single())) as { id: string };
  if (asked) await must(db().from("ai_messages").insert(Array.from({ length: asked }, (_, index) => ({ chat_id: chat.id, user_id: sweepId, role: "user", content: `Pytanie ${index + 1}`, tokens_est: 3 }))).select("id"));
  return chat.id;
}

/* ── 1. The code: one model, zero data retention ───────────────────────── */

const ROOT = process.cwd();
function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir)).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    if (statSync(path.join(ROOT, full)).isDirectory()) return sources(full);
    return /\.(ts|tsx|mts)$/.test(name) ? [full] : [];
  });
}

test.describe("one model and zero data retention, in code", () => {
  const files = ["app", "components", "lib", "scripts"].flatMap(sources);

  test("only gateway.server.ts calls gateway( or reads AI_MODEL", () => {
    // The mock script sets AI_MODEL only to test this rule (a thinking variant is refused, the default is used).
    const callers = files.filter((file) => file !== path.join("scripts", "ai", "tutor-mock.mts") && /\bgateway\(|process\.env\.AI_MODEL|env\.AI_MODEL/.test(readFileSync(path.join(ROOT, file), "utf8")));
    expect(callers).toEqual([path.join("lib", "ai", "gateway.server.ts")]);
    // The model is chosen without the plan: aiModel() takes only the dev test mode's scripted model.
    const gateway = readFileSync(path.join(ROOT, "lib/ai/gateway.server.ts"), "utf8");
    expect(gateway).toMatch(/export function aiModel\(test\?: \{ model: LanguageModel \} \| null\): LanguageModel/);
  });

  test("every model call in the app carries the gateway's ZDR options", () => {
    const calls = files.flatMap((file) => {
      const text = readFileSync(path.join(ROOT, file), "utf8");
      return [...text.matchAll(/\b(streamText|generateText|generateObject|streamObject)\(\{/g)].map((match) => ({ file, at: match.index ?? 0, text }));
    });
    // The app's own calls live in gateway.server.ts; the mock script's are the tests of them.
    const app = calls.filter((call) => !call.file.startsWith("scripts"));
    expect(app.map((call) => call.file)).toEqual([path.join("lib", "ai", "gateway.server.ts"), path.join("lib", "ai", "gateway.server.ts")]);
    for (const call of app) expect(call.text.slice(call.at, call.at + 1200)).toContain("providerOptions: GATEWAY_OPTIONS");
    for (const call of app) expect(call.text.slice(call.at, call.at + 1200)).toContain('reasoning: "none"');
    expect(readFileSync(path.join(ROOT, "lib/ai/gateway.server.ts"), "utf8")).toContain('const PROVIDERS = ["baseten", "azure"];');
    expect(readFileSync(path.join(ROOT, "lib/ai/gateway.server.ts"), "utf8")).toContain("{ gateway: { zeroDataRetention: true, disallowPromptTraining: true, only: PROVIDERS, order: PROVIDERS } }");
  });
});

/* ── 2 and 3. As the sweep student, in test mode ──────────────────────── */

test.describe("in test mode", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
  test.describe.configure({ mode: "serial" });
  test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });

  test.beforeAll(async () => {
    const email = sweepStudentEnv()!.email;
    const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
    sweepId = data.users.find((user) => user.email === email)!.id;
    await resetAi();
    // An exam profile with a roadmap, so the scripted tutor has a topic to propose (#approve, #roadmap).
    const client = db();
    await must(client.from("exam_profiles").delete().eq("user_id", sweepId).select("id"));
    const profile = (await must(client.from("exam_profiles").insert({ user_id: sweepId, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
    await must(client.from("profiles").update({ onboarding_state: "done", first_name: "Sweep", active_exam_profile_id: profile.id }).eq("id", sweepId).select("id"));
    await must(client.from("user_settings").update({ tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done", ai_history_access: "ask", ai_permissions: {} } as never).eq("user_id", sweepId).select("user_id"));
  });

  test.afterAll(async () => {
    if (!sweepId) return;
    await resetAi();
    const client = db();
    await client.from("profiles").update({ onboarding_state: "pending", onboarding_draft: null, first_name: null, last_name: null, active_exam_profile_id: null }).eq("id", sweepId);
    await client.from("exam_profiles").delete().eq("user_id", sweepId);
    await client.from("user_settings").update({ tour_state: "pending", passkey_prompt_state: "pending", ai_intro_state: "pending", ai_history_access: "ask", ai_permissions: {} } as never).eq("user_id", sweepId);
  });

  test.beforeEach(async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "one browser");
    await page.context().addCookies([
      { name: "examax-dev-as", value: "sweep", url: BASE },
      { name: "examax-ai-test", value: "1", url: BASE },
    ]);
    await page.addInitScript((css) => {
      const add = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: css }));
      if (document.head) add();
      else document.addEventListener("DOMContentLoaded", add);
    }, HIDE_DEV_UI);
  });

  test("the probe says available in test mode, and otherwise only with a key", async ({ page }) => {
    expect((await say(page, { probe: true })).json).toEqual({ available: true, scripted: true });
    await page.context().addCookies([{ name: "examax-ai-real", value: String(Date.now() + 60_000), url: BASE }]);
    // Asked for the real model, the key decides (only whether one is set is read here, never its value).
    const keySet = existsSync(".env.local") && /^AI_GATEWAY_API_KEY=["']?[^\s"']/m.test(readFileSync(".env.local", "utf8"));
    expect((await say(page, { probe: true })).json).toEqual({ available: keySet });
  });

  test("each hashtag gives its scenario, and test mode spends no tokens", async ({ page }) => {
    await setPlan("max");
    await setToday(0);

    const approve = await say(page, { chatId: null, message: "#approve Chcę poćwiczyć" });
    expect(approve.status).toBe(200);
    // Only tasks asked for: CKE's, under the app's own line (AI-REAL item 3).
    expect(approve.text).toBe("Zadania biorę z arkuszy CKE.");
    expect(approve.ask).toMatchObject({ kind: "training", state: "pending", proposal: { count: 10, mode: "learning" } });

    // No topic named: the pane, or one short question about it, never the app's line alone.
    for (const message of ["Chcę poćwiczyć", "#approve Chcę poćwiczyć"]) {
      const bare = await say(page, { chatId: null, message });
      if (bare.ask) expect(bare.ask).toMatchObject({ kind: "training", state: "pending" });
      else expect(bare.text).toContain("Napisz, z którego tematu chcesz zadania.");
    }

    const permission = await say(page, { chatId: null, message: "#permission Co mi nie wychodzi?" });
    expect([permission.ask, permission.text]).toEqual([{ kind: "history", state: "pending" }, ""]);

    // The reply asks in its text: the question is never shown, and the pane opens for the training instead.
    const asks = await say(page, { chatId: null, message: "#asks Jak to utrwalić?" });
    expect(asks.ask).toMatchObject({ kind: "training", state: "pending", proposal: { count: 10 } });
    expect(asks.text).toContain("najłatwiej utrwalić na zadaniach");
    expect(asks.text).not.toMatch(/Chcesz|Napisz|tak”|\?/);

    const random = await say(page, { chatId: null, message: "#random Kto wygra mundial?" });
    expect(random.text).toContain("tutaj skupiamy się na nauce do egzaminu");

    const bad = await say(page, { chatId: null, message: "#bad no to" });
    expect(bad.text).toContain("Nie do końca wiem, o co pytasz");

    const inappropriate = await say(page, { chatId: null, message: "#inappropriate cokolwiek" });
    expect(inappropriate.text).toBe("Tu rozmawiamy o nauce do egzaminu.");
    expect(inappropriate.done).toMatchObject({ chatId: null, guard: "jailbreak" });

    const limitNew = await say(page, { chatId: null, message: "#limit" });
    expect([limitNew.status, limitNew.json?.message]).toEqual([429, "ai_daily_limit"]);
    expect(limitNew.json?.resetsAt).toBeTruthy();
    const limitContext = await say(page, { chatId: approve.done!.chatId, message: "#limit-context" });
    expect([limitContext.status, limitContext.json?.message]).toEqual([410, "context_full"]);
    const limitMonth = await say(page, { chatId: null, message: "#limit-month" });
    expect([limitMonth.status, limitMonth.json?.message]).toEqual([429, "ai_monthly_limit"]);

    const tool = await say(page, { chatId: null, message: "#tool Pomóż mi" });
    expect(tool.text).toContain("Mam Twoje podsumowanie");

    // The hashtag never reaches the stored conversation.
    const stored = (await must(db().from("ai_messages").select("content").eq("user_id", sweepId).eq("role", "user"))) as Array<{ content: string }>;
    expect(stored.length).toBeGreaterThan(0);
    expect(stored.filter((row) => row.content.includes("#"))).toEqual([]);

    // No tokens: today's row counts the sessions opened, never a token.
    const today = (await must(db().from("ai_usage_daily").select("sessions_used, tokens_used").eq("user_id", sweepId).eq("day", warsawToday()).single())) as { sessions_used: number; tokens_used: number };
    expect(today.tokens_used).toBe(0);
    expect(today.sessions_used).toBe(8);
  });

  test("a 403 from the gateway costs nothing: no session, no message, no conversation left", async ({ page }) => {
    await setPlan("free");
    await setToday(0);
    const usedToday = async () => ((await must(db().from("ai_usage_daily").select("sessions_used").eq("user_id", sweepId).eq("day", warsawToday()).single())) as { sessions_used: number }).sessions_used;
    const chats = async () => ((await must(db().from("ai_chats").select("id").eq("user_id", sweepId))) as unknown[]).length;
    const before = await chats();

    // The first message of a new conversation, twice: each would have opened a session.
    for (let attempt = 0; attempt < 2; attempt++) {
      const failed = await say(page, { chatId: null, message: "#fail Pomóż mi" });
      expect([failed.status, failed.failed, failed.text, failed.done]).toEqual([200, true, "", null]);
    }
    expect(await usedToday()).toBe(0);
    expect(await chats()).toBe(before);

    // Inside a conversation: only the unanswered question goes, its session and answered messages stay.
    const first = await say(page, { chatId: null, message: "Pomóż mi" });
    const id = first.done!.chatId as string;
    const row = async () => (await must(db().from("ai_chats").select("context_used, session_closed_at").eq("id", id).single())) as { context_used: number; session_closed_at: string | null };
    const kept = await row();
    expect((await say(page, { chatId: id, message: "#fail A dalej?" })).failed).toBe(true);
    expect(await row()).toEqual(kept);
    expect(((await must(db().from("ai_messages").select("role").eq("chat_id", id))) as unknown[]).length).toBe(2);
    expect(await usedToday()).toBe(1);
  });

  test("the app after a 403: the plain line, and the day's sessions as they were", async ({ page }) => {
    await setPlan("free");
    await setToday(0);
    // The dev panel's switch, remembered: without it the panel clears the test-mode cookie as the page loads.
    await page.goto("/dashboard/tutor");
    const box = page.getByLabel("Twoje pytanie");
    await box.fill("#fail Pomóż mi");
    await box.press("Enter");
    await expect(page.getByText("Korepetytor jest chwilowo niedostępny.").first()).toBeVisible({ timeout: 30_000 });
    const usage = await page.evaluate((key) => (JSON.parse(localStorage.getItem(key) ?? "{}") as { usage?: { sessions?: number } }).usage?.sessions ?? 0, KEY);
    expect(usage).toBe(0);
    await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toBeVisible();
  });

  test("Pamięć AI: the tutor's note is saved on Max only after Zezwól, Free gets the plan's line", async ({ page }) => {
    await setPlan("free");
    await setToday(0);
    const free = await say(page, { chatId: null, message: "#memory Zapamiętaj, że wolę krótko" });
    expect(free.text).toContain("Pamięć Korepetytora jest w planie Max.");
    expect(free.ask).toBeNull();

    await setPlan("max");
    const max = await say(page, { chatId: null, message: "#memory Zapamiętaj, że wolę krótko" });
    expect(max.ask).toEqual({ kind: "memory", state: "pending", text: "Woli krótkie wyjaśnienia, jeden krok naraz." });
    const notes = async () => (await must(db().from("tutor_memory").select("source, text").eq("user_id", sweepId))) as Array<{ source: string; text: string }>;
    expect(await notes()).toEqual([]);

    const said = await say(page, { chatId: max.done!.chatId, consent: { id: max.done!.id, allow: true, remember: false } });
    expect(said.settled).toEqual({ t: "settled", state: "done", first: true, memory: true });
    const rows = await notes();
    expect(rows).toEqual([{ source: "tutor", text: "Woli krótkie wyjaśnienia, jeden krok naraz." }]);
  });

  test("Pamięć AI syncs through the outbox on Max (memory.put / memory.delete)", async ({ page }) => {
    await setPlan("max");
    await must(db().from("tutor_memory").delete().eq("user_id", sweepId).select("id"));
    const id = "e6eeeeee-0000-4000-8000-000000000001";
    const put = await page.request.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops: [{ op: "memory.put", item: { id, section: "preferences", text: "Woli przykłady z życia.", source: "user" }, profileId: null }] } });
    expect(put.ok()).toBe(true);
    expect((await must(db().from("tutor_memory").select("id, source").eq("user_id", sweepId))) as unknown[]).toEqual([{ id, source: "user" }]);
    const del = await page.request.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops: [{ op: "memory.delete", id }] } });
    expect(del.ok()).toBe(true);
    expect((await must(db().from("tutor_memory").select("id").eq("user_id", sweepId))) as unknown[]).toEqual([]);

    // Free: refused by the plan (memory_not_in_plan), nothing kept.
    await setPlan("free");
    const refused = await page.request.post("/api/dashboard/me", { headers: { origin: BASE }, data: { ops: [{ op: "memory.put", item: { id, section: "preferences", text: "x", source: "user" }, profileId: null }] } });
    const results = ((await refused.json().catch(() => ({}))) as { results?: Array<{ ok: boolean }> }).results;
    expect(refused.ok() ? results?.[0]?.ok : false).toBe(false);
    expect((await must(db().from("tutor_memory").select("id").eq("user_id", sweepId))) as unknown[]).toEqual([]);
  });

  test("a roadmap change is a card with the plan permission, a refusal without it, and writes nothing", async ({ page }) => {
    await setPlan("max");
    await setToday(0);
    const prefs = async () => ((await must(db().from("user_topic_prefs").select("topic_id").eq("user_id", sweepId))) as unknown[]).length;
    const before = await prefs();

    const tutor = await say(page, { chatId: null, message: "#roadmap Przesuń temat na początek" });
    expect(tutor.ask).toMatchObject({ kind: "roadmap", state: "pending", proposal: { change: "prioritize" } });

    // A custom tutor with only "explain": the tool answers with a refusal, and no card comes.
    const local = "e6-explainer";
    await must(db().from("tutor_agents").insert({ id: serverIdFor(sweepId, local), user_id: sweepId, name: "Tłumacz", face: "spark", color: "#2563eb", purpose: "Wyjaśnia", permissions: ["explain"], tone: "warm" }).select("id"));
    const explainer = await say(page, { chatId: null, message: "#roadmap Przesuń temat na początek", agentId: local });
    expect(explainer.ask).toBeNull();
    expect(explainer.text).toContain("nie ma uprawnienia do planu nauki");

    expect(await prefs()).toBe(before);
  });

  test("permission: settled once, in its own chat, by the button only; a refusal and a remembered choice hold", async ({ page }) => {
    await setPlan("max");
    await setToday(0);
    const stateOf = async (id: unknown) => ((await must(db().from("ai_messages").select("action_state").eq("id", id as string).single())) as { action_state: string }).action_state;
    const kept = async () => ((await must(db().from("user_settings").select("ai_permissions").eq("user_id", sweepId).single())) as unknown as { ai_permissions: object }).ai_permissions;

    const first = await say(page, { chatId: null, message: "#roadmap Przesuń temat" });
    const { chatId, id } = first.done!;
    // A typed "tak" settles nothing.
    await say(page, { chatId, message: "tak" });
    expect(await stateOf(id)).toBe("pending");
    // Another conversation can't answer for it.
    const other = await say(page, { chatId: await chatWith(1), consent: { id, allow: true, remember: false } });
    expect([other.status, await stateOf(id)]).toEqual([404, "pending"]);

    // The click settles it and the tutor goes on; a second click changes nothing and gets no reply.
    const no = await say(page, { chatId, consent: { id, allow: false, remember: false } });
    expect([no.settled?.state, no.settled?.first, no.text.length > 0, await stateOf(id)]).toEqual(["declined", true, true, "declined"]);
    const again = await say(page, { chatId, consent: { id, allow: true, remember: true } });
    expect([again.settled?.state, again.settled?.first, again.text, await stateOf(id)]).toEqual(["declined", false, "", "declined"]);
    expect(await kept()).toEqual({});

    // After "Nie teraz" it isn't asked again in this conversation, unless the student brings it up.
    expect((await say(page, { chatId, message: "#roadmap Co dalej?" })).ask).toBeNull();
    expect((await say(page, { chatId, message: "#roadmap Przesuń ten temat na początek roadmapy" })).ask).toMatchObject({ kind: "roadmap", state: "pending" });

    // "Zapamiętaj wybór" with Zezwól: the next one is done without asking, in any conversation.
    const training = await say(page, { chatId: null, message: "#approve Ułóż trening" });
    await say(page, { chatId: training.done!.chatId, consent: { id: training.done!.id, allow: true, remember: true } });
    expect(await kept()).toEqual({ training: "allow" });
    const next = await say(page, { chatId: null, message: "#approve Ułóż trening" });
    expect([next.ask?.state, await stateOf(next.done!.id)]).toEqual(["done", "done"]);
    await must(db().from("user_settings").update({ ai_permissions: {} } as never).eq("user_id", sweepId).select("user_id"));
  });

  test("permission on a session's last message: the session waits for the answer, and the tutor goes on", async ({ page }) => {
    await setPlan("max");
    await setToday(0);
    const chat = await chatWith(11);
    const last = await say(page, { chatId: chat, message: "#permission Co mi nie wychodzi?" });
    expect(last.ask?.kind).toBe("history");
    const closed = async () => ((await must(db().from("ai_chats").select("session_closed_at").eq("id", chat).single())) as { session_closed_at: string | null }).session_closed_at;
    expect(await closed()).toBeNull();
    const on = await say(page, { chatId: chat, consent: { id: last.done!.id, allow: true, remember: false } });
    expect([on.settled?.state, on.text.length > 0]).toEqual(["done", true]);
    expect(await closed()).not.toBeNull();
  });

  test("Free: each limit refuses exactly at its edge", async ({ page }) => {
    await setPlan("free");
    // Sessions a day: 3. The 3rd opens, the 4th is refused.
    await setToday(2);
    expect((await say(page, { chatId: null, message: "Trzecia sesja" })).status).toBe(200);
    const fourth = await say(page, { chatId: null, message: "Czwarta sesja" });
    expect([fourth.status, fourth.json?.message]).toEqual([429, "ai_daily_limit"]);

    // Messages a session: 6. With 5 asked the 6th goes and its reply closes the session; a 7th is refused (EX410), and
    // a session holding 6 that wasn't closed yet refuses with message_limit.
    const chat = await chatWith(5);
    expect((await say(page, { chatId: chat, message: "Szóste pytanie" })).status).toBe(200);
    const seventh = await say(page, { chatId: chat, message: "Siódme pytanie" });
    expect([seventh.status, seventh.json?.message]).toEqual([410, "session_closed"]);
    expect((await say(page, { chatId: await chatWith(6), message: "Siódme pytanie" })).json?.message).toBe("message_limit");

    // The month's tokens: 1 000 000, with room for the message and a full 1000-token reply. At the edge it goes; one
    // token over, it is refused before any call, with the renewal date.
    const open = await chatWith(0);
    const message = "Jeszcze jedno pytanie";
    await setToday(0, monthEdge(1_000_000, 1000, message));
    expect((await say(page, { chatId: open, message })).status).toBe(200);
    await setToday(0, monthEdge(1_000_000, 1000, message) + 1);
    const spent = await say(page, { chatId: open, message });
    expect([spent.status, spent.json?.message]).toEqual([429, "ai_monthly_limit"]);
    // The renewal: the 1st of next month, 00:00 in Warsaw.
    const renews = new Date(spent.json!.resetsAt!);
    expect(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Warsaw", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(renews)).toBe("01, 00:00");
  });

  test("Max: each limit refuses exactly at its edge", async ({ page }) => {
    await setPlan("max");
    await setToday(39);
    expect((await say(page, { chatId: null, message: "Czterdziesta sesja" })).status).toBe(200);
    expect((await say(page, { chatId: null, message: "Czterdziesta pierwsza" })).json?.message).toBe("ai_daily_limit");

    const chat = await chatWith(11);
    expect((await say(page, { chatId: chat, message: "Dwunaste" })).status).toBe(200);
    expect((await say(page, { chatId: chat, message: "Trzynaste" })).json?.message).toBe("session_closed");
    expect((await say(page, { chatId: await chatWith(12), message: "Trzynaste" })).json?.message).toBe("message_limit");

    const open = await chatWith(0);
    const message = "Jeszcze jedno pytanie";
    await setToday(0, monthEdge(7_000_000, 1800, message));
    expect((await say(page, { chatId: open, message })).status).toBe(200);
    await setToday(0, monthEdge(7_000_000, 1800, message) + 1);
    expect((await say(page, { chatId: open, message })).json?.message).toBe("ai_monthly_limit");
  });

  // One SQL update changing a number the route reads: pgTAP e6_ai ("one UPDATE changes the number the route reads"),
  // plus the director's flip on examax-dev; the service key can't write the private schema from here.

  /* ── The app ─────────────────────────────────────────────────────────── */

  test("a training asked for waits in the pane: nothing is created before Zezwól, or after a refusal", async ({ page }) => {
    test.setTimeout(120_000);
    await setPlan("max");
    await setToday(0);
    const sessions = async () => (await must(db().from("training_sessions").select("id").eq("user_id", sweepId)))!.map((row) => row.id as string);
    const before = await sessions();
    try {
      const pane = page.getByRole("dialog", { name: /^Korepetytor chce ułożyć trening/ });
      const asked = async () => {
        const probed = page.waitForResponse((response) => response.url().endsWith(ROUTE) && (response.request().postDataJSON() as { probe?: boolean } | null)?.probe === true);
        await page.goto("/dashboard/tutor");
        await probed;
        await expect(page.getByLabel("Twoje pytanie")).toBeEnabled({ timeout: 30_000 });
        await page.getByLabel("Twoje pytanie").fill("#approve Chcę poćwiczyć");
        await page.getByRole("button", { name: "Wyślij" }).click();
        await expect(pane.getByRole("button", { name: "Zezwól" })).toBeVisible({ timeout: 30_000 });
        // It waits: still open a while later, with no session on the server.
        await page.waitForTimeout(3_000);
        await expect(pane).toBeVisible();
        expect(await sessions()).toEqual(before);
      };

      await asked();
      await pane.getByRole("button", { name: "Nie teraz" }).click();
      await expect(pane).toHaveCount(0, { timeout: 30_000 });
      await page.waitForTimeout(3_000);
      expect(await sessions()).toEqual(before);

      await asked();
      await pane.getByRole("button", { name: "Zezwól" }).click();
      await expect.poll(async () => (await sessions()).length, { timeout: 30_000 }).toBe(before.length + 1);
    } finally {
      const made = (await sessions()).filter((id) => !before.includes(id));
      if (made.length) await must(db().from("training_sessions").delete().in("id", made).select("id"));
    }
  });

  test("the hashtags in the real chat, light and dark", async ({ page }) => {
    test.setTimeout(180_000);
    await setPlan("max");
    await setToday(0);
    const shots = process.env.E6_SHOTS;
    // The dev panel's switch, on: it remembers itself in localStorage and puts the cookie back on each load.
    const cases: Array<[string, (page: Page) => import("@playwright/test").Locator]> = [
      // One pane for all of them, each with its own line.
      ["approve", (p) => p.getByRole("dialog", { name: /^Korepetytor chce ułożyć trening/ }).getByRole("button", { name: "Zezwól" })],
      ["permission", (p) => p.getByRole("dialog", { name: "Korepetytor chce zobaczyć Twoją historię nauki" }).getByRole("button", { name: "Zezwól" })],
      ["asks", (p) => p.getByRole("dialog", { name: /^Korepetytor chce ułożyć trening/ }).getByRole("button", { name: "Zezwól" })],
      ["random", (p) => p.getByText("tutaj skupiamy się na nauce do egzaminu")],
      ["bad", (p) => p.getByText("Nie do końca wiem, o co pytasz")],
      ["inappropriate", (p) => p.getByText("Tu rozmawiamy o nauce do egzaminu.")],
      ["memory", (p) => p.getByRole("dialog", { name: "Korepetytor chce zapisać notatkę w Pamięci AI" }).getByRole("button", { name: "Zezwól" })],
      ["tool", (p) => p.getByText("Mam Twoje podsumowanie")],
      ["roadmap", (p) => p.getByRole("dialog", { name: /na początek roadmapy$/ }).getByRole("button", { name: "Zezwól" })],
      ["limit", (p) => p.getByText("Limit sesji na dziś wykorzystany. Wróć jutro.")],
      ["limit-context", (p) => p.getByText("Kontekst rozmowy wykorzystany w 100%.")],
      ["limit-month", (p) => p.getByText(/^Limit wyczerpany do odnowienia/)],
      // After the limits: they marked nothing, so a new conversation still answers.
      ["random", (p) => p.getByText("tutaj skupiamy się na nauce do egzaminu")],
    ];
    for (const [tag, shown] of cases) {
      // The app asks once a load whether the route answers; a message sent before that answer goes to the local tutor.
      const probed = page.waitForResponse((response) => response.url().endsWith(ROUTE) && (response.request().postDataJSON() as { probe?: boolean } | null)?.probe === true);
      await page.goto("/dashboard/tutor");
      await probed;
      const box = page.getByLabel("Twoje pytanie");
      await expect(box).toBeEnabled({ timeout: 30_000 });
      await box.fill(`#${tag} Pomóż mi z funkcją kwadratową`);
      await page.getByRole("button", { name: "Wyślij" }).click();
      await expect(shown(page)).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(500);
      if (shots) {
        for (const theme of ["light", "dark"] as const) {
          await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
          await page.waitForTimeout(300);
          await page.locator("main").screenshot({ path: `${shots}/e6-${tag}-${theme}.png` });
        }
        await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
      }
      if (tag === "roadmap") {
        // The change waits for the pane: the topic moves only then, and the tutor goes on by itself.
        await shown(page).click();
        await expect(page.getByText("Gotowe, ten temat jest teraz pierwszy.")).toBeVisible({ timeout: 30_000 });
        await expect(page.getByText("Zatwierdzone")).toBeVisible();
      }
    }
  });
});

/* ── "Wyzeruj limity AI" (LIMIT, 19 Dec 2026) ── */

test.describe("the dev panel's reset", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the local dev server and the sweep student");
  test("clears the sweep student's sessions and choices, and nothing else", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "one browser");
    const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
    sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
    await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: BASE }]);
    await setToday(40, 500);
    await must(db().from("user_settings").update({ ai_history_access: "allow", ai_permissions: { training: "allow" } } as never).eq("user_id", sweepId).select("user_id"));
    const post = (origin: string) => page.request.post("/api/dev/ai-limits", { headers: { origin } });
    expect((await post("https://example.com")).status()).toBe(403);
    expect((await post(BASE)).status()).toBe(204);
    const days = (await must(db().from("ai_usage_daily").select("sessions_used, tokens_used").eq("user_id", sweepId))) as Array<{ sessions_used: number; tokens_used: number }>;
    expect(days.reduce((sum, day) => sum + day.sessions_used, 0)).toBe(0);
    expect(days.reduce((sum, day) => sum + day.tokens_used, 0)).toBe(500);
    expect(await must(db().from("user_settings").select("ai_history_access, ai_permissions").eq("user_id", sweepId).single())).toEqual({ ai_history_access: "ask", ai_permissions: {} });
    await must(db().from("ai_usage_daily").delete().eq("user_id", sweepId).select("day"));
  });
});

/* ── "Wyjaśnij z AI": the stored explanation, no study session (decision (a)) ── */

test.describe("Wyjaśnij z AI on Free", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "the local dev server");

  async function seed(page: Page, answered: boolean) {
    await page.goto("/dashboard/onboarding");
    const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
    const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    if (!shown) await page.keyboard.press("Alt+Shift+D");
    await pill.click();
    await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
    await page.waitForURL(/\/dashboard$/);
    await page.waitForFunction((key) => !!JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length, KEY);
    await page.evaluate(
      ({ key, answered }) => {
        const state = JSON.parse(localStorage.getItem(key)!);
        const now = new Date().toISOString();
        state.plan = "free";
        // Two tasks, the first answered or not: the practice stays open, so its page lists the answers.
        const answers = answered ? { "m-frac-add": { value: "999", correct: false, points: 0, hints: 0, ai: false, at: now, ms: 4000 } } : {};
        state.practices.push({ id: "pr_e6_explain", profileId: state.activeProfileId, origin: "custom", title: "Ułamki", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 2, questionIds: ["m-frac-add", "m-percent-of"], answers, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 4000 });
        localStorage.setItem(key, JSON.stringify(state));
      },
      { key: KEY, answered },
    );
  }
  const sessionsUsed = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).usage?.sessions ?? 0, KEY);

  test("in a practice's answers: no session is taken, and Zapytaj Korepetytora opens the task's chat", async ({ page, isMobile }) => {
    test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
    await seed(page, true);
    const before = await sessionsUsed(page);
    await page.goto("/dashboard/training/pr_e6_explain");
    await page.locator("li button[aria-expanded]").first().click();
    await page.getByRole("button", { name: "Wyjaśnij z AI" }).click();
    const ask = page.getByRole("button", { name: "Zapytaj Korepetytora" });
    await expect(ask).toBeVisible();
    await expect(page.getByText("Piszę…")).toHaveCount(0);
    if (process.env.E6_SHOTS) {
      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
        await page.waitForTimeout(300);
        await ask.locator("xpath=..").screenshot({ path: `${process.env.E6_SHOTS}/e6-explain-${theme}.png` });
      }
      await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
    }
    expect(await sessionsUsed(page)).toBe(before);
    await ask.click();
    await page.waitForURL(/\/dashboard\/tutor\/chat\//);
    expect(await sessionsUsed(page)).toBe(before);
  });

  test("in a session: Wyjaśnij inaczej shows the stored explanation and takes no session", async ({ page, isMobile }) => {
    test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
    await seed(page, false);
    const before = await sessionsUsed(page);
    await page.goto("/dashboard/training/session/pr_e6_explain");
    await page.getByLabel("Odpowiedź").fill("999");
    await page.getByRole("button", { name: /^Sprawdź/ }).click();
    const tutor = page.getByRole("region", { name: "Korepetytor AI" });
    await tutor.getByRole("button", { name: "Wyjaśnij inaczej" }).click();
    await expect(tutor.getByRole("button", { name: "Wyjaśnij inaczej" })).toHaveCount(0);
    expect(await sessionsUsed(page)).toBe(before);
    const chats = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).chats.filter((chat: { context?: { practiceId?: string } }) => chat.context?.practiceId === "pr_e6_explain").length, KEY);
    expect(chats).toBe(0);
  });

  test("E6_SHOTS: the builder's Pomoc AI rows and the dev panel's AI switch", async ({ page, isMobile }) => {
    test.skip(isMobile || !process.env.E6_SHOTS, "screenshots only");
    const shots = process.env.E6_SHOTS!;
    await seed(page, false);
    await page.goto("/dashboard/training/new");
    await page.getByRole("dialog").first().getByRole("button", { name: "Pomoc AI", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Pomoc AI" });
    await expect(dialog.getByLabel("Wyjaśnienia")).toBeVisible();
    await expect(dialog.getByLabel("Czat z AI")).toBeVisible();
    for (const gone of ["Pamięć błędów", "Model AI"]) await expect(dialog.getByLabel(gone)).toHaveCount(0);
    for (const theme of ["light", "dark"] as const) {
      await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
      await page.waitForTimeout(300);
      await dialog.screenshot({ path: `${shots}/e6-builder-ai-${theme}.png` });
    }
    await page.evaluate(() => (document.documentElement.dataset.dashboardTheme = "light"));
    await page.keyboard.press("Escape");
    // The dev panel is white in both themes (it isn't the dashboard): one shot. Its switch: ai-limits.spec.ts.
    await page.goto("/dashboard");
    const pill = page.getByTitle("Stan Korepetytora AI (tylko localhost)");
    const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
    if (!shown) await page.keyboard.press("Alt+Shift+D");
    await pill.click();
    await page.getByRole("dialog", { name: "AI" }).screenshot({ path: `${shots}/e6-dev-ai-switch.png` });
  });
});
