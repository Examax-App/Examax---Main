/*
 * A student's way through a production build on this Mac, in a browser, with examax-dev as its database (BE2, 24 Dec 2026).
 * Two parts that share nothing, so they can run side by side:
 *   free  a shared training opened first, the onboarding on Free, a practice, history, roadmap, an exam, the tutor
 *         without a key, a second browser, signing out
 *   paid  an account older than our tables, left half-way, then Pro with a sandbox card and the plan at once
 *   samples  no sample question is ever shown: the bank's routes refused, the browser's tasks cleared, a sample id planted
 * Throwaway students, deleted at the end. No model and no e-mail; never the tick. The server needs a sandbox key,
 * STRIPE_SANDBOX_ORIGIN and STRIPE_CHECKOUT_ENABLED.
 *
 *   REHEARSAL_URL=http://localhost:3200 node --no-warnings --experimental-transform-types --import ./scripts/billing/alias-register.mjs scripts/build/walk.mts free|paid|samples [pictures' folder]
 */
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, expect, type BrowserContext, type Page } from "@playwright/test";
import Stripe from "stripe";
import { allQuestions } from "@/lib/dashboard/bank";
import { BASE, db, removeStudents, signIn, student, type Jar } from "@/scripts/build/student";

const [part, pictures] = process.argv.slice(2);
if (!["free", "paid", "samples"].includes(part)) throw new Error("free, paid or samples");
if (pictures) mkdirSync(pictures, { recursive: true });
const browser = await chromium.launch();
const wrong: string[] = [];
let failed = 0;
let last: Page | null = null;

async function device(jar?: Jar): Promise<BrowserContext> {
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 }, locale: "pl-PL" });
  context.setDefaultTimeout(45_000);
  if (jar) await enters(context, jar);
  context.on("page", (page) => {
    last = page;
    page.on("pageerror", (error) => wrong.push(`page error at ${new URL(page.url()).pathname}: ${error.message.slice(0, 200)}`));
    page.on("console", (message) => message.type() === "error" && page.url().startsWith(BASE) && wrong.push(`console at ${new URL(page.url()).pathname}: ${message.text().slice(0, 200)}`));
    page.on("response", (response) => response.url().startsWith(BASE) && response.status() >= 500 && wrong.push(`${response.status()} ${new URL(response.url()).pathname}`));
  });
  return context;
}
const enters = (context: BrowserContext, jar: Jar) => context.addCookies([...jar].map(([name, value]) => ({ name, value, url: BASE })));

async function step(name: string, run: () => Promise<unknown>) {
  const at = Date.now();
  try {
    await run();
    console.log(`ok   ${name} (${((Date.now() - at) / 1000).toFixed(1)}s)`);
  } catch (error) {
    failed++;
    console.log(`FAIL ${name}: ${String((error as Error).message).replace(/\u001b\[[0-9;]*m/g, "").split("\n").slice(0, 6).join(" | ").slice(0, 600)}`);
    if (last && pictures) await last.screenshot({ path: `${pictures}/${part}-fail-${failed}.png` }).catch(() => {});
    console.log(`     at ${last?.url()}`);
    throw new Error("stopped");
  }
}
const picture = async (page: Page, name: string) => {
  if (!pictures) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${pictures}/${part}-${name}.png` });
};

const next = (page: Page) => page.getByRole("button", { name: "Dalej", exact: true }).click();
const sidebar = (page: Page) => page.getByRole("button", { name: "Twoje konto" });
async function profile(page: Page) {
  await page.getByLabel("Nazwisko").fill("Próbny");
  await page.getByLabel("Wiek").fill("14");
  await page.locator("input[type=file]").setInputFiles("public/web-app-manifest-192x192.png");
  await next(page);
  await page.getByRole("button", { name: "Dalej z egzaminem ósmoklasisty" }).click();
}
async function dateAndConfidence(page: Page) {
  for (const nth of [1, 2]) {
    await page.getByRole("radio").nth(nth).click();
    await next(page);
  }
}
async function toPlans(page: Page) {
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Pomiń" }).click();
  await page.getByRole("button", { name: "Może później" }).click();
  await page.getByRole("dialog", { name: "Dodaj klucz dostępu" }).getByRole("button", { name: /Może później|Dalej/ }).first().click();
  await expect(page.getByRole("heading", { name: "Wybierz swój plan" })).toBeVisible();
  await picture(page, "plans");
}
/** The first visit's dialogs (the tour, the passkey, the tutor's introduction), closed as a student closes them. */
async function closeWelcome(page: Page) {
  for (let quiet = 0; quiet < 4; ) {
    const later = page.getByRole("button", { name: /^(Pomiń|Nie teraz|Może później|Później|Zamknij)$/ }).first();
    if (await later.isVisible()) await later.click().catch(() => {});
    else quiet++;
    await page.waitForTimeout(400);
  }
}
const one = async (table: string, columns: string, key: string, id: string) => (await db.from(table).select(columns).eq(key, id).maybeSingle()).data as Record<string, unknown> | null;

async function free() {
  const me = await student();
  const settings = { v: 1, s: "math", t: ["math.liczby.potegi-i-pierwiastki"], d: "mixed", m: "test", n: 7 };
  const { data: code } = await db.rpc("save_training_share", { p_user: me.id, p_settings: settings });
  const home = await device();
  const page = await home.newPage();

  await step("signed out, a shared training asks to sign in", async () => {
    await page.goto(`/t/${code}`);
    await expect(page).toHaveURL(`${BASE}/login`);
  });
  await enters(home, me.jar);
  await step("signed in, the entry opens the onboarding", async () => {
    await page.goto("/dashboard/enter");
    await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible();
  });
  await step("the onboarding on Free, then the shared training's form", async () => {
    await next(page);
    await page.getByLabel("Imię").fill("Próba");
    await profile(page);
    await dateAndConfidence(page);
    await toPlans(page);
    await page.getByRole("button", { name: "Zacznij za darmo" }).click();
    await page.getByRole("button", { name: "Przejdź do panelu" }).click();
    await page.waitForURL((url) => url.pathname === "/dashboard/training/new");
    await expect(page.getByRole("dialog", { name: "Nowy trening" }).getByRole("slider", { name: "Liczba zadań" })).toHaveAttribute("aria-valuenow", "7");
    expect(await one("profiles", "onboarding_state, first_name, last_name", "id", me.id)).toEqual({ onboarding_state: "done", first_name: "Próba", last_name: "Próbny" });
    expect((await one("user_plans", "plan", "user_id", me.id))?.plan).toBe("free");
  });
  await step("Start opens, also after a reload", async () => {
    await page.goto("/dashboard");
    await expect(sidebar(page)).toBeVisible();
    await page.reload();
    await expect(sidebar(page)).toBeVisible();
    await picture(page, "start");
  });
  await step("a practice: started, one answer, finished, saved", async () => {
    await page.goto("/dashboard/training/new");
    await page.getByRole("button", { name: "Rozpocznij quiz" }).click();
    const map = page.getByRole("button", { name: /Przejdź do pytania/ });
    const total = Number(/z (\d+)/.exec((await map.getAttribute("aria-label"))!)![1]);
    await page.getByRole("radiogroup").first().getByRole("radio").first().click();
    await picture(page, "practice");
    await map.click();
    await page.getByRole("button", { name: `Pytanie ${total}`, exact: true }).click();
    await page.getByRole("button", { name: "Zakończ test" }).click();
    const confirm = page.getByRole("button", { name: "Zakończ", exact: true });
    if (await confirm.waitFor({ timeout: 5000 }).then(() => true, () => false)) await confirm.click();
    await expect.poll(async () => (await db.from("training_sessions").select("status").eq("user_id", me.id).eq("kind", "practice")).data, { timeout: 30_000 }).toEqual([{ status: "completed" }]);
    await picture(page, "practice-result");
  });
  const { data: papers } = await db.from("papers").select("slug, exams!inner(code), subjects!inner(code)").eq("status", "published").eq("exams.code", "e8").eq("subjects.code", "math").limit(1);
  const paper = papers?.[0]?.slug as string;
  await step(`an exam (${paper}): started, handed in, its report`, async () => {
    await page.goto(`/dashboard/simulations?paper=${paper}`);
    await page.getByRole("button", { name: "Przejdź do arkusza" }).click();
    await page.getByRole("button", { name: "Rozpocznij egzamin" }).first().click();
    await page.getByRole("button", { name: /^Oddaj/ }).first().click({ timeout: 60_000 });
    await page.getByRole("dialog").getByRole("button", { name: "Oddaj arkusz" }).click();
    await page.waitForURL(/\/attempt\/[^/]+\/report/);
    const skip = page.getByRole("button", { name: "Pomiń" });
    if (await skip.waitFor({ timeout: 5000 }).then(() => true, () => false)) await skip.click().catch(() => {});
    await expect(page.getByRole("heading", { name: /^Wynik: \d+ z [1-9]\d* pkt$/ })).toBeVisible();
    expect((await db.from("training_sessions").select("status").eq("user_id", me.id).eq("kind", "simulation")).data).toEqual([{ status: "completed" }]);
    await picture(page, "exam-report");
  });
  await step("the tutor without a key says it is unavailable, and nothing is counted", async () => {
    expect(await (await page.request.post("/api/dashboard/tutor", { headers: { origin: BASE }, data: { probe: true } })).json()).toMatchObject({ available: false });
    await page.goto("/dashboard/tutor");
    await page.getByLabel("Twoje pytanie").fill("Dzień dobry");
    await page.getByLabel("Twoje pytanie").press("Enter");
    await expect(page.getByText("Korepetytor jest chwilowo niedostępny.").first()).toBeVisible();
    await expect(page.locator("body")).toContainText(/Sesje nauki dziś\s*0\s*z\s*3/);
    expect((await db.from("ai_messages").select("id").eq("user_id", me.id)).data).toEqual([]);
    await picture(page, "tutor");
  });
  const second = await device((await signIn(me.email)).jar);
  const other = await second.newPage();
  await step("a second, empty browser: the same student, practice and exam", async () => {
    await other.goto("/dashboard/enter");
    await other.waitForURL((url) => url.pathname === "/dashboard");
    await expect(sidebar(other)).toBeVisible();
    await other.goto("/dashboard/training/history");
    await expect(other.getByRole("main")).toContainText(/diagnostyczny/i);
    await picture(other, "second-history");
    await other.goto("/dashboard/simulations/history");
    await expect(other.getByRole("main")).toContainText(/Egzamin ósmoklasisty.*Oddana/);
    await picture(other, "second-exams");
    await other.goto("/dashboard/roadmap");
    await expect(sidebar(other)).toBeVisible();
    await expect(other.getByRole("main")).not.toContainText("Nie udało się wczytać");
    await picture(other, "second-roadmap");
  });
  await step("signing out leaves for the site, and every address refuses", async () => {
    await page.goto("/dashboard");
    await expect(sidebar(page)).toBeVisible({ timeout: 45_000 });
    await closeWelcome(page);
    await sidebar(page).click();
    await page.getByRole("button", { name: "Wyloguj się" }).click();
    await page.waitForURL(`${BASE}/`);
    const statuses: Record<string, number> = {};
    for (const path of ["/dashboard", "/dashboard/training", "/dashboard/training/history", "/dashboard/simulations", "/dashboard/roadmap", "/dashboard/progress", "/dashboard/tutor", "/dashboard/settings", "/dashboard/settings/billing", "/dashboard/onboarding", "/dashboard/enter", "/api/dashboard/me?parts=core", "/api/dashboard/session", "/api/dashboard/practice/usage", "/api/dashboard/account", "/api/notify/inbox"]) statuses[path] = (await page.request.get(path, { maxRedirects: 0, headers: { "sec-fetch-site": "same-origin" } })).status();
    const open = Object.entries(statuses).filter(([, status]) => status !== 404);
    if (open.length) console.log(`     not 404: ${JSON.stringify(open)}`);
    expect(open.filter(([, status]) => status < 300)).toEqual([]);
    expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /^examax:(dashboard|cke)/.test(key)))).toEqual([]);
    expect((await other.request.get("/api/dashboard/me?parts=core", { headers: { "sec-fetch-site": "same-origin" } })).status()).toBe(200);
  });
}

async function paid() {
  const line = readFileSync(".env.development.local", "utf8").split("\n").find((candidate) => candidate.startsWith("STRIPE_SECRET_KEY="));
  const key = line?.slice("STRIPE_SECRET_KEY=".length).trim().replace(/^"|"$/g, "") ?? "";
  if (!key.startsWith("sk_test_")) throw new Error("no sandbox key");
  const stripe = new Stripe(key);
  const me = await student();
  await db.from("user_plans").delete().eq("user_id", me.id);
  await db.from("profiles").delete().eq("id", me.id);
  const home = await device(me.jar);
  try {
    const page = await home.newPage();
    await step("an account with none of our rows: the entry opens the onboarding", async () => {
      expect(await one("profiles", "id", "id", me.id)).toBeNull();
      await page.goto("/dashboard/enter");
      await expect(page.getByRole("heading", { name: "Skonfigurujmy Twój Examax" })).toBeVisible();
    });
    await step("left half-way, the answers so far are saved", async () => {
      await next(page);
      await page.getByLabel("Imię").fill("Próba");
      await profile(page);
      await dateAndConfidence(page);
      await expect.poll(async () => ((await one("profiles", "onboarding_draft", "id", me.id))?.onboarding_draft as { step?: string } | null)?.step, { timeout: 15_000 }).toBe("topics");
      await page.close();
    });
    const later = await home.newPage();
    await step("opened again: the profile step, with the later answers kept", async () => {
      await later.goto("/dashboard/enter");
      await expect(later.getByRole("heading", { name: "Utwórz swój profil" })).toBeVisible();
      await expect(later.getByLabel("Imię")).toHaveValue("Próba");
      await profile(later);
      await expect(later.getByRole("radio").nth(1)).toBeChecked();
      await next(later);
      await expect(later.getByRole("radio").nth(2)).toBeChecked();
      await next(later);
      await toPlans(later);
    });
    await step("Pro opens Stripe's sandbox page, and a test card pays", async () => {
      await later.getByRole("button", { name: "Wybierz Pro miesięcznie" }).click();
      await later.waitForURL(/checkout\.stripe\.com/, { waitUntil: "commit" });
      expect(later.url()).toContain("cs_test_");
      const frame = () => later.frames().find((candidate) => candidate.url().includes("elements-inner-habanero"));
      await expect.poll(() => Boolean(frame()), { timeout: 60_000 }).toBe(true);
      const pay = frame()!;
      await pay.getByText("Karta").first().click();
      for (const [name, value] of [["number", "4242424242424242"], ["expiry", "12 / 34"], ["cvc", "123"], ["name", "Próba Próbny"]]) await pay.locator(`input[name=${name}]`).fill(value);
      await pay.locator("[data-testid=payment-form-submit-button]").click();
    });
    await step("back on the site: the payment named, then Start on Pro at once", async () => {
      await expect(later.getByText("Płatność przyjęta. Masz plan Pro.")).toBeVisible({ timeout: 120_000 });
      expect(new URL(later.url()).origin).toBe(BASE);
      await picture(later, "finish");
      await later.getByRole("button", { name: "Przejdź do panelu" }).click();
      await later.waitForURL((url) => url.pathname === "/dashboard");
      await expect(later.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*300/);
      expect((await one("user_plans", "plan", "user_id", me.id))?.plan).toBe("pro");
      expect((await db.from("subscriptions").select("status, plan, period").eq("user_id", me.id)).data).toEqual([{ status: "active", plan: "pro", period: "monthly" }]);
      await picture(later, "start");
    });
    await step("Settings shows the plan, and the invoice downloads", async () => {
      await later.goto("/dashboard/settings/billing");
      await expect(later.getByRole("main")).toContainText("Pro");
      const invoices = (await (await later.request.post("/api/stripe/invoices", { headers: { origin: BASE }, data: {} })).json()) as { invoices?: Array<{ id: string }> };
      expect(invoices.invoices).toHaveLength(1);
    const pdf = await later.request.get(`/api/stripe/invoices/${invoices.invoices![0].id}/pdf`, { headers: { "sec-fetch-site": "same-origin" } });
    expect([pdf.status(), pdf.headers()["content-type"], (await pdf.body()).subarray(0, 4).toString()]).toEqual([200, "application/pdf", "%PDF"]);
      await picture(later, "billing");
    });
    await step("a second browser is on Pro too", async () => {
      const second = await (await device((await signIn(me.email)).jar)).newPage();
      await second.goto("/dashboard");
      await expect(second.locator("body")).toContainText(/Zadania dziś\s*\d+\s*z\s*300/);
    });
  } finally {
    const { data } = await db.from("billing_customers").select("stripe_customer_id").eq("user_id", me.id);
    for (const row of data ?? []) await stripe.customers.del(row.stripe_customer_id as string);
    console.log(`${data?.length ?? 0} sandbox customer deleted`);
  }
}

async function samples() {
  const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const sample = allQuestions().map((question) => bare(question.prompt)).filter((text) => text.length > 24).map((text) => text.slice(0, 60));
  expect(sample.length).toBeGreaterThan(50);
  const me = await student();
  const { data: exam } = await db.from("exam_profiles").insert({ user_id: me.id, exam_kind: "matura", level: "basic", subjects: ["math"], exam_date: "2027-05-04", pace: 5, confidence: 3 }).select("id").single();
  await db.from("profiles").update({ onboarding_state: "done", first_name: "Próba", active_exam_profile_id: exam!.id }).eq("id", me.id);
  await db.from("user_settings").upsert({ user_id: me.id, tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }, { onConflict: "user_id" });
  const home = await device(me.jar);
  const page = await home.newPage();
  const clean = async () => {
    const seen = bare(await page.locator("body").innerText());
    expect(sample.filter((text) => seen.includes(text))).toEqual([]);
  };
  const started = (await (await page.request.post("/api/dashboard/questions", { headers: { origin: BASE }, data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 2, mode: "learning", kinds: ["closed_single"] } })).json()) as { sessionId: string };
  const saved = async () => [(await one("training_sessions", "status", "id", started.sessionId))?.status, (await db.from("attempts").select("id").eq("user_id", me.id)).data?.length];
  const BANK = /\/api\/dashboard\/(questions|attempts|hints|papers|sessions|topics|practice|simulations|me)/;
  const refuseBank = () => page.route(BANK, (route) => route.fulfill({ status: 503, json: { code: "EX503", message: "bank_unavailable" } }));
  const main = page.locator("body");
  await step("a practice opens on its CKE task", async () => {
    await page.goto(`/dashboard/training/session/${started.sessionId}`);
    await expect(page.getByRole("button", { name: /^Sprawdź/ })).toBeVisible();
    await clean();
    await picture(page, "task");
  });
  await step("the bank refuses: a check and a hint say so, and nothing is kept", async () => {
    await refuseBank();
    await page.getByRole("radiogroup").first().getByRole("radio").first().click();
    await page.getByRole("button", { name: /^Sprawdź/ }).click();
    await expect(main).toContainText("Nie udało się zapisać odpowiedzi. Spróbuj ponownie.");
    const hint = page.getByRole("button", { name: "Poproś o podpowiedź" });
    if (await hint.isVisible()) {
      await hint.click();
      await expect(main).toContainText("Nie udało się wczytać podpowiedzi.");
    } else console.log("     this task has no hint button");
    await picture(page, "refused");
    await clean();
    expect(await saved()).toEqual(["in_progress", 0]);
  });
  await step("the browser's tasks cleared too: an error to retry, no question", async () => {
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("examax:cke")).forEach((key) => localStorage.removeItem(key)));
    await page.reload();
    await page.waitForTimeout(12_000);
    await picture(page, "cleared");
    await expect(page.getByRole("button", { name: /^Sprawdź/ })).toHaveCount(0);
    await clean();
    console.log(`     says: ${(await page.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 220)}`);
  });
  await step("the bank back: the same task again", async () => {
    await page.unroute(BANK);
    const again = page.getByRole("button", { name: "Spróbuj ponownie" });
    if (await again.first().isVisible()) await again.first().click();
    else await page.reload();
    await expect(page.getByRole("button", { name: /^Sprawdź/ })).toBeVisible({ timeout: 20_000 });
    await clean();
  });
  await step("a hand-in the bank refuses says so and leaves the practice open; the next try hands it in", async () => {
    await page.goto(`/dashboard/training/session/${started.sessionId}`);
    for (const last of [false, true]) {
      await page.getByRole("radiogroup").first().getByRole("radio").first().click();
      await page.getByRole("button", { name: /^Sprawdź/ }).click();
      if (!last) await page.getByRole("button", { name: /^(Następne pytanie|Rozumiem, dalej|Dalej)/ }).first().click();
    }
    const end = page.getByRole("button", { name: "Zakończ trening" }).first();
    await expect(end).toBeVisible();
    await refuseBank();
    const handIn = async () => {
      await end.click();
      const confirm = page.getByRole("button", { name: "Zakończ", exact: true });
      if (await confirm.waitFor({ timeout: 1500 }).then(() => true, () => false)) await confirm.click();
    };
    await handIn();
    await expect(main).toContainText("Nie udało się oddać treningu. Spróbuj ponownie.");
    expect(await saved()).toEqual(["in_progress", 2]);
    await clean();
    await page.unroute(BANK);
    await handIn();
    await expect.poll(async () => (await saved())[0], { timeout: 15_000 }).toBe("completed");
    await page.waitForTimeout(2_000);
    await clean();
  });
  await step("a practice the server no longer has: the not-found screen, no retry", async () => {
    const other = (await (await page.request.post("/api/dashboard/questions", { headers: { origin: BASE }, data: { exam: "matura", level: "basic", subject: "math", topicKeys: [], difficulty: "mixed", count: 1, mode: "learning", kinds: ["closed_single"] } })).json()) as { sessionId: string };
    await page.goto(`/dashboard/training/session/${other.sessionId}`);
    await expect(page.getByRole("button", { name: /^Sprawdź/ })).toBeVisible({ timeout: 15_000 });
    await db.from("training_sessions").delete().eq("id", other.sessionId);
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith("examax:cke")).forEach((key) => localStorage.removeItem(key)));
    await page.reload();
    await expect(main).toContainText("Nie ma takiego treningu", { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Spróbuj ponownie" })).toHaveCount(0);
  });
  await step("a practice of sample ids planted in the browser: no question of it, and it can't be finished", async () => {
    const id = await page.evaluate((ids) => {
      const key = Object.keys(localStorage).find((name) => name.startsWith("examax:dashboard:v1:"))!;
      const state = JSON.parse(localStorage.getItem(key)!);
      const copy = { ...state.practices[0], id: "pr_planted", questionIds: ids, count: ids.length, answers: {}, current: 0, status: "in_progress" };
      state.practices.unshift(copy);
      localStorage.setItem(key, JSON.stringify(state));
      return copy.id as string;
    }, allQuestions().filter((question) => question.subject === "math").slice(0, 3).map((question) => question.id));
    for (const path of [`/dashboard/training/session/${id}`, "/dashboard/training/history", "/dashboard/training/review", "/dashboard"]) {
      await page.goto(path);
      await page.waitForTimeout(3_000);
      await clean();
      if (path.includes("session")) await picture(page, "planted");
    }
  });
}

try {
  await { free, paid, samples }[part as "free"]();
} catch (error) {
  if ((error as Error).message !== "stopped") {
    failed++;
    console.log(`FAIL ${(error as Error).message}`);
  }
} finally {
  await browser.close();
  await removeStudents();
}
for (const [line, times] of Object.entries(Object.groupBy(wrong, (entry) => entry)).map(([line, all]) => [line, all!.length] as const)) console.log(`seen ${times}x ${line}`);
console.log(failed ? `${part}: failed` : `${part}: all steps passed`);
process.exit(failed ? 1 : 0);
