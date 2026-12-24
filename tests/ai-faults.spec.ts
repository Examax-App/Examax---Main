import type { Page, Route } from "@playwright/test";
import { expect, test } from "./fixtures";

/**
 * AI-core item 3, the app's side: every message ends with words, a card or one plain error line with "Spróbuj ponownie".
 * The real chat with a mocked route (no model, no database). The server's side of the faults is in `pnpm ai:mock`.
 */

const ROUTE = "**/api/dashboard/tutor";
const KEY = "examax:dashboard:v1";
const CHAT = "00000000-0000-4000-8000-0000000000e1";
const FAILED = "Korepetytor jest chwilowo niedostępny.";

const line = (value: object) => `${JSON.stringify(value)}\n`;
const stream = (...values: object[]) => ({ status: 200, contentType: "application/x-ndjson", headers: { "x-chat-id": CHAT }, body: values.map(line).join("") });
const whole = (text: string) => stream({ t: "text", v: text }, { t: "done", chatId: CHAT, id: CHAT });

test.skip(({ browserName }) => browserName !== "chromium", "one browser is enough");

/** A student past the onboarding; `answer` is what the route says to a message, `probe` to the first look. */
async function open(page: Page, answer: (route: Route, message: string, count: number) => Promise<void>, probe: (route: Route) => Promise<void> = (route) => route.fulfill({ status: 200, contentType: "application/json", body: '{"available":true}' })) {
  let count = 0;
  await page.route(ROUTE, (route) => {
    const body = route.request().postDataJSON() as { probe?: boolean; message?: string };
    return body.probe ? probe(route) : answer(route, body.message ?? "", ++count);
  });
  await page.goto("/dashboard/onboarding");
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (!shown) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.waitForFunction((key) => !!JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length, KEY);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...state, aiIntro: "done", plan: "max" }));
  }, KEY);
  await page.goto("/dashboard/tutor");
}

async function ask(page: Page, text: string) {
  await page.getByLabel("Twoje pytanie").fill(text);
  await page.getByRole("button", { name: "Wyślij" }).click();
}

const sessions = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).usage.sessions as number, KEY);

test("a failed answer is one plain line with a retry, isn't counted, and the retry asks once more", async ({ page }) => {
  await open(page, (route, _, count) => route.fulfill(count === 1 ? stream({ t: "error", code: "EX502", undone: true }) : whole("Ułamek to część całości.")));
  const before = await sessions(page);
  await ask(page, "Czym jest ułamek?");
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect.poll(() => sessions(page)).toBe(before);
  // The question was never in a session, so nothing has ended: the normal composer stays.
  await expect(page.getByText("Ta sesja jest zakończona.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nowa sesja", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Twoje pytanie")).toBeEditable();
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.getByText("Ułamek to część całości.")).toBeVisible();
  await expect(page.getByText(FAILED)).toHaveCount(0);
  await expect(page.locator("main ol").getByText("Czym jest ułamek?")).toHaveCount(1);
});

test("a stopped question goes back to the composer; past the day's ten it stays in the conversation and counts (S3)", async ({ page }) => {
  await open(page, (route, _, count) => route.fulfill(stream({ t: "error", code: "EX502", stopped: true, ...(count === 1 ? { undone: true } : {}) })));
  const before = await sessions(page);
  await ask(page, "Czym jest ułamek?");
  await expect(page.getByLabel("Twoje pytanie")).toHaveValue("Czym jest ułamek?");
  await expect(page.locator("main ol").getByText("Czym jest ułamek?")).toHaveCount(0);
  await expect.poll(() => sessions(page)).toBe(before);
  await page.getByRole("button", { name: "Wyślij" }).click();
  await expect(page.locator("main ol").getByText("Czym jest ułamek?")).toHaveCount(1);
  await expect(page.getByLabel("Twoje pytanie")).toHaveValue("");
  await expect.poll(() => sessions(page)).toBe(before + 1);
  await expect(page.getByText(FAILED)).toHaveCount(0);
});

test("a finished answer with nothing in it is an error line, never an endless „Myśli…”", async ({ page }) => {
  await open(page, (route) => route.fulfill(stream({ t: "done", chatId: CHAT, id: CHAT })));
  await ask(page, "Czym jest ułamek?");
  await expect(page.getByText(FAILED)).toBeVisible();
  await expect(page.getByText("Myśli…")).toHaveCount(0);
});

test("a stream that breaks keeps its words and goes on with „Dalej”", async ({ page }) => {
  const asked: string[] = [];
  await open(page, (route, message, count) => {
    asked.push(message);
    return route.fulfill(count === 1 ? stream({ t: "text", v: "Najpierw wspólny mianownik." }) : whole("Potem dodajesz liczniki."));
  });
  await ask(page, "Jak dodać ułamki?");
  await expect(page.getByText("Najpierw wspólny mianownik.")).toBeVisible();
  await page.getByRole("button", { name: "Dalej", exact: true }).click();
  await expect(page.getByText("Potem dodajesz liczniki.")).toBeVisible();
  await expect(page.getByText("Najpierw wspólny mianownik.")).toBeVisible();
  expect(asked).toEqual(["Jak dodać ułamki?", "Dalej"]);
});

test("an answer cut by the ceiling offers „Dalej”; a whole one doesn't", async ({ page }) => {
  await open(page, (route, _, count) => route.fulfill(count === 1 ? stream({ t: "text", v: "Pierwsza część." }, { t: "done", chatId: CHAT, id: CHAT, end: "cut", text: "Pierwsza część." }) : whole("To już wszystko.")));
  await ask(page, "Wytłumacz wszystko");
  await page.getByRole("button", { name: "Dalej", exact: true }).click();
  await expect(page.getByText("To już wszystko.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Dalej", exact: true })).toHaveCount(0);
});

test("fault 7: a failed probe or a 503 never swaps the AI for the local tutor", async ({ page }) => {
  await open(page, (route, _, count) => (count === 1 ? route.fulfill({ status: 503, contentType: "application/json", body: '{"error":"EX503"}' }) : route.fulfill(whole("Odpowiedź z serwera."))), (route) => route.fulfill({ status: 500, body: "" }));
  await ask(page, "Wytłumacz mi procenty");
  await expect(page.getByText(FAILED)).toBeVisible();
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.getByText("Odpowiedź z serwera.")).toBeVisible();
});

test("fault 8: a page closed in the middle of an answer comes back with words, not an empty bubble", async ({ page }) => {
  let hang = true;
  await open(page, async (route) => {
    if (hang) return; // Never answered: the student closes the page while it thinks.
    await route.fulfill(whole("Teraz odpowiadam."));
  });
  await ask(page, "Jak policzyć deltę?");
  await expect(page.locator("main ol").getByText("Jak policzyć deltę?")).toBeVisible();
  await page.waitForFunction((key) => localStorage.getItem(key)!.includes("Jak policzyć deltę?"), KEY);
  hang = false;
  await page.reload();
  await expect(page.getByText("Odpowiedź została przerwana.")).toBeVisible();
  await page.getByRole("button", { name: "Spróbuj ponownie" }).click();
  await expect(page.getByText("Teraz odpowiadam.")).toBeVisible();
  await expect(page.locator("main ol").getByText("Jak policzyć deltę?")).toHaveCount(1);
});
