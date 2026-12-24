import type { Page, Route } from "@playwright/test";
import { REAL_COOKIE, REAL_FOR_MS } from "@/lib/ai/testTags";
import { expect, test } from "./fixtures";

/**
 * LIMIT and the two AI-core fixes (19 Dec 2026), with a mocked route (no model, no database): a limit leaves the
 * composer in its place, off, under one line; the thread's end stays above the pane and the line; the test mode's
 * hashtags are commands. The real route's hashtags and the reset are in e6-ai.spec.ts.
 */

const ROUTE = "**/api/dashboard/tutor";
const KEY = "examax:dashboard:v1";
const CHAT = "00000000-0000-4000-8000-0000000000f1";
const SHOTS = process.env.AI_SHOTS;
const LONG = Array.from({ length: 24 }, (_, index) => `Akapit ${index + 1}. Ułamek to część całości, a mianownik mówi, na ile równych części ją dzielimy.`).join("\n\n");

const stream = (...values: object[]) => ({ status: 200, contentType: "application/x-ndjson", headers: { "x-chat-id": CHAT }, body: values.map((value) => `${JSON.stringify(value)}\n`).join("") });
const whole = (text: string) => stream({ t: "text", v: text }, { t: "done", chatId: CHAT, id: CHAT });
const refusal = (status: number, message: string) => ({ status, contentType: "application/json", body: JSON.stringify({ code: `EX${status}`, message, resetsAt: "2026-12-31T23:00:00.000Z" }) });

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one browser is enough; the widths are set here");

type State = Record<string, unknown> & { usage: { sessions: number }; chats: Array<Record<string, unknown>> };
const read = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as State, KEY);

async function open(page: Page, answer: (route: Route, message: string, count: number) => Promise<void>, patch: Record<string, unknown> = {}) {
  let count = 0;
  await page.route(ROUTE, (route) => {
    const body = route.request().postDataJSON() as { probe?: boolean; message?: string };
    return body.probe ? route.fulfill({ status: 200, contentType: "application/json", body: '{"available":true}' }) : answer(route, body.message ?? "", ++count);
  });
  await page.goto("/dashboard/onboarding");
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  if (!(await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false))) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.waitForFunction((key) => !!JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length, KEY);
  await page.evaluate(({ key, patch }) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), aiIntro: "done", plan: "max", ...patch })), { key: KEY, patch });
  await page.addInitScript(() => {
    const hide = () => document.head.appendChild(Object.assign(document.createElement("style"), { textContent: ".z-\\[65\\], nextjs-portal { display: none !important; }" }));
    if (document.head) hide();
    else document.addEventListener("DOMContentLoaded", hide);
  });
  await page.goto("/dashboard/tutor");
}

const field = (page: Page) => page.getByLabel("Twoje pytanie");
async function ask(page: Page, text: string) {
  await field(page).fill(text);
  await page.getByRole("button", { name: "Wyślij" }).click();
}

/** The last reply's bottom edge is above what sits over the composer. */
async function expectClear(page: Page, over: import("@playwright/test").Locator) {
  await expect(async () => {
    const end = await page.locator("main ol > li[aria-hidden]").last().boundingBox();
    const top = await over.boundingBox();
    expect(end && top && end.y + end.height <= top.y + 1 && end.y > 0).toBeTruthy();
  }).toPass({ timeout: 5_000 });
}

for (const width of [1440, 390]) {
  test(`the end of a long thread stays above the pane at ${width}, also after a reload`, async ({ page }) => {
    await open(page, (route, _, count) =>
      route.fulfill(
        count === 1
          ? whole(LONG)
          : stream({ t: "text", v: "Mogę zapisać to w Pamięci AI." }, { t: "done", chatId: CHAT, id: "00000000-0000-4000-8000-0000000000f2", asks: [{ item: "a0", kind: "memory", state: "pending", text: "Uczy się wieczorami" }] }),
      ),
    );
    await page.setViewportSize({ width, height: 900 });
    await ask(page, "Wytłumacz ułamki");
    await expect(page.getByText("Akapit 24.")).toBeVisible();
    await ask(page, "Zapamiętaj, że uczę się wieczorami");
    const pane = page.getByRole("dialog", { name: /^Korepetytor chce/ });
    await expect(pane).toBeVisible();
    await expectClear(page, pane);
    // The store saves 120 ms after a change.
    await page.waitForTimeout(400);
    await page.reload();
    await expect(pane).toBeVisible();
    await expectClear(page, pane);
  });
}

test("a student who scrolled up isn't pulled down by an arriving answer", async ({ page }) => {
  // The answer is written into the thread by the page's own fetch, a piece at a time.
  await page.addInitScript((long) => {
    const real = window.fetch;
    window.fetch = async (input, init) => {
      if (!String(input).endsWith("/api/dashboard/tutor") || String(init?.body).includes('"probe"')) return real(input, init);
      const encoder = new TextEncoder();
      const parts = (long as string).split(/(?<=\n\n)/);
      const body = new ReadableStream({
        async start(controller) {
          for (const part of parts) {
            controller.enqueue(encoder.encode(`${JSON.stringify({ t: "text", v: part })}\n`));
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          controller.enqueue(encoder.encode(`${JSON.stringify({ t: "done", chatId: "00000000-0000-4000-8000-0000000000f1" })}\n`));
          controller.close();
        },
      });
      return new Response(body, { status: 200, headers: { "content-type": "application/x-ndjson" } });
    };
  }, LONG);
  await open(page, (route) => route.abort());
  await page.setViewportSize({ width: 1440, height: 700 });
  await ask(page, "Wytłumacz ułamki");
  await expect(page.getByText("Akapit 12.")).toBeVisible({ timeout: 15_000 });
  const thread = page.locator("main ol").last();
  await thread.hover();
  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(300);
  const top = async () => (await thread.boundingBox())!.y;
  const before = await top();
  await expect(page.getByText("Akapit 24.")).toBeAttached({ timeout: 15_000 });
  expect(Math.abs((await top()) - before)).toBeLessThan(4);
});

const LIMITS: Array<[string, Record<string, unknown>, { status: number; message: string } | null, RegExp, string | null]> = [
  ["context", {}, { status: 410, message: "context_full" }, /^Kontekst rozmowy wykorzystany w 100%\.$/, "Nowa sesja"],
  ["message", {}, { status: 410, message: "message_limit" }, /^To była ostatnia wiadomość w tej sesji\.$/, "Nowa sesja"],
  ["closed", {}, { status: 410, message: "session_closed" }, /^Ta sesja jest zakończona\.$/, "Nowa sesja"],
  ["day", { plan: "pro" }, null, /^Limit sesji na dziś wykorzystany\. Wróć jutro\.$/, "Więcej sesji w Max"],
  ["month", {}, { status: 429, message: "ai_monthly_limit" }, /^Limit wyczerpany do odnowienia/, null],
];

for (const [name, patch, reply, text, action] of LIMITS) {
  test(`the ${name} limit keeps the composer, off, under one line`, async ({ page }) => {
    test.setTimeout(120_000);
    // A first answer, then the limit; the ones without a refusal are put into the browser's own state below.
    const byState = name === "message" || name === "closed" || name === "day";
    await open(page, (route, _, count) => route.fulfill(count === 1 || byState ? whole(LONG) : refusal(reply!.status, reply!.message)), patch);
    await ask(page, "Wytłumacz ułamki");
    await expect(page.getByText("Akapit 24.")).toBeVisible();
    const size = async () => (await page.locator("main form").last().boundingBox())!;
    const normal = await size();
    if (byState) {
      await page.evaluate(
        ({ key, name }) => {
          const state = JSON.parse(localStorage.getItem(key)!);
          const chat = state.chats.find((entry: { remoteId?: string }) => entry.remoteId);
          if (name !== "message") chat.session.closedAt = new Date().toISOString();
          if (name === "day") state.usage = { ...state.usage, sessions: 15 };
          if (name === "message") chat.messages.unshift(...Array.from({ length: 11 }, (_, index) => ({ id: `q${index}`, role: "user", text: `Pytanie ${index}`, at: chat.session.startedAt })));
          localStorage.setItem(key, JSON.stringify(state));
        },
        { key: KEY, name },
      );
      await page.reload();
    } else await ask(page, "A pierwiastki?");

    const line = page.locator("main [data-limit]");
    await expect(line).toBeVisible();
    await expect(line).toHaveAttribute("role", "status");
    await expect(line.locator("p")).toHaveText(text);
    const actions = line.locator("a, button");
    await expect(actions).toHaveCount(action ? 1 : 0);
    if (action) await expect(actions).toHaveText(action);
    await expect(field(page)).toHaveAttribute("aria-disabled", "true");
    await expect(field(page)).toHaveAccessibleDescription(text);
    await expect(field(page)).not.toBeEditable();
    await expect(page.getByRole("button", { name: "Wyślij" })).toBeDisabled();
    await expect(page.locator("main").getByRole("button", { name: "Dołącz" })).toBeDisabled();
    const now = await size();
    expect([Math.round(now.width), Math.round(now.height), Math.round(now.y)]).toEqual([Math.round(normal.width), Math.round(normal.height), Math.round(normal.y)]);
    // Said once: the refused question goes back, with no bubble of its own.
    await expect(page.locator("main ol").getByText(/Zacznij nową rozmowę|A pierwiastki/)).toHaveCount(0);
    // It isn't lost: it waits in the switched-off field, to copy or to carry into a new session.
    if (!byState) await expect(field(page)).toHaveValue("A pierwiastki?");
    if (name === "context") await expect(page.getByRole("button", { name: "Kontekst sesji: 100% wykorzystane" })).toBeVisible();

    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.locator("main ol").last().evaluate((node) => node.parentElement!.parentElement!.scrollTo({ top: 1e6 }));
      await expectClear(page, line);
      const box = (await line.boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= width).toBeTruthy();
      for (const theme of SHOTS ? (["light", "dark"] as const) : []) {
        await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
        await page.waitForTimeout(350);
        await page.screenshot({ path: `${SHOTS}/limit-${name}-${width}-${theme}.png` });
      }
    }
    if (action === "Nowa sesja") {
      await actions.click();
      await expect(field(page)).toBeEditable();
      await expect(field(page)).toHaveValue(byState ? "" : "A pierwiastki?");
    }
  });
}

test("in a practice at the day's limit „Dlaczego tak?” shows the line and writes nothing", async ({ page }) => {
  await open(page, (route) => route.fulfill(whole("Odpowiedź.")), { plan: "pro" });
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    const now = new Date().toISOString();
    state.usage = { ...state.usage, day: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()), sessions: 15 };
    state.practices.push({ id: "pr_why", profileId: state.activeProfileId, origin: "custom", title: "Ułamki", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 2, questionIds: ["m-frac-add", "m-percent-of"], answers: {}, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 0 });
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  await page.goto("/dashboard/training/session/pr_why");
  await page.getByLabel("Odpowiedź").fill("999");
  await page.getByRole("button", { name: /^Sprawdź/ }).click();
  const tutor = page.getByRole("region", { name: "Korepetytor AI" });
  await tutor.getByRole("button", { name: "Dlaczego tak?" }).click();
  await expect(tutor.locator("[data-limit=day]")).toBeVisible();
  await expect(tutor.locator("textarea")).toHaveValue("");
});

test("a change made as the page closes is still saved", async ({ page }) => {
  await open(page, (route) => route.fulfill(whole("Odpowiedź.")));
  await ask(page, "Czym jest ułamek?");
  await expect(page.getByText("Odpowiedź.")).toBeVisible();
  await page.waitForTimeout(300);
  // The change and the page's end in one go, well inside the 120 ms of the delayed save.
  const saved = await page.evaluate(async (key) => {
    const chat = document.querySelector<HTMLTextAreaElement>("main textarea")!;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(chat, "Pytanie na koniec");
    chat.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const before = localStorage.getItem(key)!.includes("Pytanie na koniec");
    chat.form!.requestSubmit();
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    return [before, localStorage.getItem(key)!.includes("Pytanie na koniec")];
  }, KEY);
  expect(saved).toEqual([false, true]);
});

test("the small assistant and the builder keep their composer at the day's limit", async ({ page }) => {
  await open(page, (route) => route.fulfill(whole("Odpowiedź.")), { plan: "pro" });
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.usage = { ...state.usage, day: new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date()), sessions: 15 };
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  await page.goto("/dashboard");
  await page.getByRole("button", { name: /Korepetytor/ }).last().click();
  const line = page.locator("[data-limit=day]");
  await expect(line).toBeVisible();
  await expect(field(page)).toHaveAttribute("aria-disabled", "true");
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/limit-assistant.png` });
  await page.goto("/dashboard/training");
  await page.getByRole("button", { name: /Nowy trening/ }).first().click();
  await page.getByRole("button", { name: "Więcej opcji" }).click();
  await page.getByText("Ułóż z Korepetytorem AI").click();
  await expect(line).toBeVisible();
  await expect(page.getByText("Limit sesji na dziś wykorzystany. Wróć jutro.")).toHaveCount(1);
  await page.waitForTimeout(700);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/limit-builder.png` });
});

/* ── The test mode's hashtags ── */

/** The real model asked for in this browser (its replies here are the tests' own: no message leaves the page). */
const realMode = (page: Page) => page.addInitScript(({ name, ms }) => {
  document.cookie = `${name}=${Date.now() + ms}; path=/`;
}, { name: REAL_COOKIE, ms: REAL_FOR_MS });

test("test mode: a tag is picked from the list, sent to the route and never shown", async ({ page }) => {
  const sent: string[] = [];
  await open(page, (route, message) => (sent.push(message), route.fulfill(whole("Odpowiedź."))));
  await field(page).fill("#li");
  const menu = page.getByRole("menu", { name: "Komendy testowe" });
  await expect(menu.getByRole("menuitem")).toHaveText(["limit", "limit-context", "limit-month"]);
  await field(page).press("ArrowDown");
  await field(page).press("Enter");
  await expect(field(page)).toHaveValue("#limit-context ");
  await expect(menu).toHaveCount(0);
  await field(page).fill("#course");
  await field(page).press("Enter");
  await expect(page.locator("main ol").getByText("Pomóż mi, proszę.")).toBeVisible();
  await expect(page.getByText("Odpowiedź.")).toBeVisible();
  await ask(page, "#math Policz to");
  await expect(page.locator("main ol").getByText("Policz to", { exact: true })).toBeVisible();
  // An unknown tag is ordinary text.
  await ask(page, "#matura 2027");
  await expect(page.locator("main ol").getByText("#matura 2027")).toBeVisible();
  expect(sent).toEqual(["#course", "#math Policz to", "#matura 2027"]);
  expect((await read(page)).chats.some((chat) => /#(course|math)/.test(JSON.stringify(chat)))).toBe(false);
});

test("test mode: #limit stops that conversation only and counts nothing", async ({ page }) => {
  await open(page, (route, message) => route.fulfill(message.startsWith("#limit") ? { status: 429, contentType: "application/json", body: JSON.stringify({ code: "EX429", message: "ai_daily_limit", test: true }) } : whole("Odpowiedź.")));
  const before = (await read(page)).usage.sessions;
  await ask(page, "#limit Pomóż mi");
  await expect(page.locator("main [data-limit=day]")).toBeVisible();
  expect((await read(page)).usage.sessions).toBe(before);
  await page.goto("/dashboard/tutor");
  await ask(page, "Czym jest ułamek?");
  await expect(page.getByText("Odpowiedź.")).toBeVisible();
  expect((await read(page)).usage.sessions).toBe(before + 1);
});

test("outside test mode a hashtag is ordinary text", async ({ page }) => {
  const sent: string[] = [];
  await realMode(page);
  await open(page, (route, message) => (sent.push(message), route.fulfill(whole("Odpowiedź."))));
  await field(page).fill("#limit");
  await expect(page.getByRole("menu", { name: "Komendy testowe" })).toHaveCount(0);
  await field(page).press("Enter");
  await expect(page.locator("main ol").getByText("#limit")).toBeVisible();
  expect(sent).toEqual(["#limit"]);
});

test("the dev panel's switch asks for the real model, and it turns itself off after an hour", async ({ page }) => {
  await page.clock.install();
  await open(page, (route) => route.fulfill(whole("Odpowiedź.")));
  const cookie = async () => (await page.context().cookies()).find((entry) => entry.name === REAL_COOKIE);
  expect(await cookie()).toBeUndefined();
  // open() hides the dev tools for the other tests; this one uses them.
  await page.evaluate(() => [...document.head.querySelectorAll("style")].find((style) => style.textContent?.startsWith(".z-\\[65\\]"))?.remove());
  const pill = page.getByTitle("Stan Korepetytora AI (tylko localhost)");
  if (!(await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false))) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  const toggle = page.getByRole("dialog", { name: "AI" }).getByRole("switch", { name: "Prawdziwy model AI" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  // A session cookie: it goes with the browser.
  expect((await cookie())?.expires).toBe(-1);
  await page.clock.fastForward(REAL_FOR_MS - 60_000);
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.clock.fastForward(61_000);
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(await cookie()).toBeUndefined();
});
