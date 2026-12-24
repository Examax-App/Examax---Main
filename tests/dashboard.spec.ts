import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";
import { keepSession, recordSessions, removeRecordedSessions } from "./devSessions";

// The sessions these tests start are removed afterwards (S1); nothing else of the dev student's.
test.beforeEach(async ({ context }) => recordSessions(context));
test.afterAll(removeRecordedSessions);

/* /dashboard is a 404 in production builds, and is not committed yet, so these need a local dev server. */
test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

test("/dashboard renders the shell", async ({ page }) => {
  const response = await page.goto("/dashboard");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(/Examax/);
  await expect(page.locator("main")).toBeVisible();
});

const KEY = "examax:dashboard:v1";

/** Loads the preview's sample history through the dev "Dane" pill, as a student's browser would hold it. */
async function sampleHistory(page: import("@playwright/test").Page) {
  await page.goto("/dashboard/onboarding");
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  // The dev toolbar mounts after the page; only a toolbar that stays hidden is toggled open (the shortcut flips it).
  const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (!shown) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await page.waitForURL(/\/dashboard$/);
  // The store saves after a beat; wait until the history is on disk.
  await page.waitForFunction((key) => !!JSON.parse(localStorage.getItem(key) ?? "null")?.practices?.length, KEY);
}

test("one try: a wrong answer is final and opens the explanation", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  // A practice on one numeric sample task, so a wrong answer is certain.
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    const now = new Date().toISOString();
    state.practices.push({ id: "pr_one_try", profileId: state.activeProfileId, origin: "custom", title: "Ułamki", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 2, questionIds: ["m-frac-add", "m-percent-of"], answers: {}, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 0 });
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  await page.goto("/dashboard/training/session/pr_one_try");

  await page.getByLabel("Odpowiedź").fill("999");
  await page.getByRole("button", { name: /^Sprawdź/ }).click();

  const explanation = page.getByRole("region", { name: "Wyjaśnienie" });
  await expect(explanation).toBeVisible();
  await expect(explanation.getByText("Nie tym razem")).toBeVisible();
  await expect(explanation.getByText("Jak to rozwiązać")).toBeVisible();
  await expect(page.getByRole("button", { name: /Rozumiem, dalej/ })).toBeVisible();
  // No second try: no retry button, no "one more try" line, and the field is locked.
  await expect(page.getByRole("button", { name: /Sprawdź ponownie/ })).toHaveCount(0);
  await expect(page.getByText("Masz jeszcze jedną próbę")).toHaveCount(0);
  await expect(page.getByLabel("Odpowiedź")).toBeDisabled();
});

/* ── Practice limits per plan (lib/dashboard/limits.ts; 20261120120000_practice_limits) ── */

/** Sets the preview's plan, and optionally `quizzes` one-question practices started today (Europe/Warsaw). */
async function planToday(page: import("@playwright/test").Page, plan: "free" | "pro" | "max", quizzes = 0) {
  await page.evaluate(
    ({ key, plan, quizzes }) => {
      const state = JSON.parse(localStorage.getItem(key)!);
      state.plan = plan;
      const now = new Date().toISOString();
      for (let index = 0; index < quizzes; index++) {
        state.practices.push({ id: `pr_limit_${index}`, profileId: state.activeProfileId, origin: "custom", title: "Limit", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 1, questionIds: ["m-frac-add"], answers: {}, current: 0, status: "completed", createdAt: now, updatedAt: now, elapsedMs: 0 });
      }
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: KEY, plan, quizzes },
  );
}

test("the builder's task count stops at the plan's per-quiz cap", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  // The plan's cap only: the bank holds more than any plan allows (otherwise "Dostępne" caps the slider first).
  await page.route("**/api/dashboard/topics/total**", (route) => route.fulfill({ json: { total: 100 } }));
  for (const [plan, max] of [["free", 20], ["pro", 40], ["max", 60]] as const) {
    await planToday(page, plan);
    await page.goto("/dashboard/training/new");
    const slider = page.getByRole("slider", { name: "Liczba zadań" });
    await expect(slider).toHaveAttribute("aria-valuemax", String(max));
    await slider.focus();
    await page.keyboard.press("End");
    await expect(slider).toHaveAttribute("aria-valuenow", String(max));
  }
});

/** A builder draft saved on Pro: years, a split order, a schedule and the Max AI rows. */
async function proDraft(page: import("@playwright/test").Page) {
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    const draft = { subject: "math", examLevel: null, topicIds: [], difficulty: "mixed", count: 10, mode: "learning", title: "Szkic Pro", keep: false, ai: { explain: "steps", hints: "3", similar: "on", chat: "during", memory: "on", model: "strong" }, tasks: { kinds: [], papers: [], years: [2024] }, split: { shares: [], order: "sequence" }, schedule: { when: "jutro o 17", repeat: "daily" }, advanced: { order: "random", formulas: "shown", points: "shown", solved: "skip" }, profileId: state.activeProfileId, savedAt: new Date().toISOString() };
    localStorage.setItem("examax:dashboard:training-draft", JSON.stringify(draft));
  }, KEY);
}

test("on Free the builder's Pro controls are disabled, and a Pro draft comes back without its Pro settings", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await planToday(page, "free");
  await proDraft(page);
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: "Szkic", exact: true }).click();
  await page.getByRole("button", { name: /Szkic Pro/ }).click();
  // The schedule is dropped: its button reads "Zaplanuj", not the draft's date.
  const bar = page.getByRole("dialog").first();
  await expect(bar.getByRole("button", { name: "jutro o 17" })).toHaveCount(0);

  // Zadania: the kinds stay usable; the papers and years are disabled, the draft's 2024 not picked.
  await bar.getByRole("button", { name: "Zadania", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Zadania" });
  await expect(dialog.getByRole("button", { name: "Zamknięte" })).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Dodaj arkusz" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "2024" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "2024" })).toHaveAttribute("aria-pressed", "false");
  await expect(dialog.getByRole("button", { name: "Zapisz zadania" })).toBeDisabled();
  await page.keyboard.press("Escape");

  // Proporcje and Zaplanuj: every control and the submit are disabled.
  await bar.getByRole("button", { name: "Proporcje", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Proporcje" });
  await expect(dialog.getByRole("button", { name: "Dodaj temat" })).toBeDisabled();
  await expect(dialog.getByLabel("Kolejność")).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Zapisz podział" })).toBeDisabled();
  await page.keyboard.press("Escape");

  await bar.getByRole("button", { name: "Zaplanuj", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Zaplanuj" });
  await expect(dialog.getByLabel("Data i godzina")).toBeDisabled();
  await expect(dialog.getByLabel("Powtarzaj")).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Zaplanuj", exact: true })).toBeDisabled();
  await page.keyboard.press("Escape");

  // Pomoc AI opens in place (no trip to the upgrade page), its fields disabled.
  await bar.getByRole("button", { name: "Pomoc AI", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Pomoc AI" });
  await expect(dialog.getByLabel("Wyjaśnienia")).toBeDisabled();
  // One model for every plan (E6): no "Model AI" row, and none of the rows a practice never obeyed.
  await expect(dialog.getByLabel("Model AI")).toHaveCount(0);
  await expect(page).not.toHaveURL(/upgrade/);
  await page.keyboard.press("Escape");

  // Udostępnij is on every plan (24 Dec 2026): no badge, no lock.
  await bar.getByRole("button", { name: "Udostępnij", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Udostępnij" });
  await expect(dialog.getByLabel("Link do treningu")).toBeEnabled();
  await expect(dialog.getByRole("button", { name: "Kopiuj link" })).toBeEnabled();
  await expect(dialog.getByText(/\bPro\b/)).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Ulepsz plan" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Gotowe" }).click();
  await expect(page).not.toHaveURL(/upgrade/);

  // Nothing Pro was saved: the draft on disk is still the one written above, untouched by the visit.
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("examax:dashboard:training-draft") ?? "null"));
  expect(saved?.title).toBe("Szkic Pro");
});

test("on Pro the builder's Pro controls are enabled", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await planToday(page, "pro");
  await page.goto("/dashboard/training/new");
  const bar = page.getByRole("dialog").first();
  await bar.getByRole("button", { name: "Zadania", exact: true }).click();
  let dialog = page.getByRole("dialog", { name: "Zadania" });
  await expect(dialog.getByRole("button", { name: "Dodaj arkusz" })).toBeEnabled();
  await dialog.getByRole("button", { name: "2024" }).click();
  await expect(dialog.getByRole("button", { name: "2024" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog.getByRole("button", { name: "Zapisz zadania" })).toBeEnabled();
  await page.keyboard.press("Escape");

  await bar.getByRole("button", { name: "Proporcje", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Proporcje" });
  await expect(dialog.getByRole("button", { name: "Dodaj temat" })).toBeEnabled();
  await expect(dialog.getByLabel("Kolejność")).toBeEnabled();
  await page.keyboard.press("Escape");

  await bar.getByRole("button", { name: "Zaplanuj", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Zaplanuj" }).getByLabel("Data i godzina")).toBeEnabled();
  await page.keyboard.press("Escape");

  await bar.getByRole("button", { name: "Pomoc AI", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Pomoc AI" });
  await expect(dialog.getByLabel("Wyjaśnienia")).toBeEnabled();
  // The chat's row is back, now that a practice obeys it (BUILDER); the inert ones stay gone (E6).
  await expect(dialog.getByLabel("Czat z AI")).toBeEnabled();
  for (const gone of ["Pamięć błędów", "Model AI"]) await expect(dialog.getByLabel(gone)).toHaveCount(0);
});

test("a daily limit refusal shows the calm limit line with its reset time and a way to review", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await planToday(page, "free");
  // The server's refusal (start_session EX429 daily_question_limit), whatever the bank holds.
  await page.route("**/api/dashboard/questions", (route) =>
    route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ code: "EX429", message: "daily_question_limit", resetsAt: "2026-11-20T23:00:00.000Z" }) }),
  );
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click();
  const line = page.getByRole("status").filter({ hasText: "Dzisiejszy limit zadań wykorzystany. Odnowi się o 00:00." });
  await expect(line).toBeVisible();
  await expect(line.getByRole("link", { name: "Powtórz błędy" })).toHaveAttribute("href", "/dashboard/training/review");
  await expect(page).not.toHaveURL(/\/training\/session\//);
});

test("at the daily cap the builder shows the limit line, and a review of mistakes still starts", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await planToday(page, "free", 15);
  await page.goto("/dashboard/training/new");
  await expect(page.getByRole("status").filter({ hasText: "Dzisiejszy limit" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Rozpocznij trening/ })).toHaveCount(0);

  // A review of mistakes never counts: it reaches the bank (answered here as "no tasks"), not the limit line.
  let asked = false;
  await page.route("**/api/dashboard/questions", (route) => {
    asked = true;
    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ code: "EX404", message: "no_tasks" }) });
  });
  await page.goto("/dashboard/training/review");
  await page.getByRole("button", { name: "Powtórz błędy" }).click();
  await expect(page.getByText("Nie ma jeszcze zadań dla tych ustawień.")).toBeVisible();
  expect(asked).toBe(true);
  await expect(page.getByText("Dzisiejszy limit")).toHaveCount(0);
});

test("the plan's limits sit behind a ? next to Liczba zadań, and in the sidebar's usage", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await planToday(page, "free");
  await page.goto("/dashboard/training/new");
  await page.getByText("Liczba zadań").first().locator("xpath=..").locator("[tabindex='0']").first().focus();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("Plan Free");
  await expect(tip).toContainText("do 20");
  await expect(tip).toContainText("W Pro: do 40 zadań w treningu i 300 dziennie.");
  await expect(page.getByText(/Plan Free: do 20 zadań w treningu/)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/dashboard/training");
  await expect(page.getByText("Zadania dziś")).toBeVisible();
});

test("a section switch shows one skeleton, never a second shape before the content (D1)", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.goto("/dashboard/training");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // Hold the papers read, so both the route's loading screen and the view's first read are on screen for a while.
  await page.route("**/api/dashboard/papers**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  // Every skeleton shape the main area shows (its outermost busy element), until the content is in.
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __skeletons: string[] }).__skeletons = seen;
    const main = document.querySelector("main")!;
    const record = () => {
      const busy = main.querySelector('[aria-busy="true"]');
      const shape = busy?.outerHTML ?? null;
      if (shape && seen[seen.length - 1] !== shape) seen.push(shape);
    };
    new MutationObserver(record).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-busy", "class"] });
  });
  await page.getByRole("link", { name: "Symulacje" }).first().click();
  await page.waitForURL(/\/dashboard\/simulations/);
  await expect(page.getByRole("heading", { name: "Symulacje", level: 1 })).toBeVisible({ timeout: 15_000 });
  const shapes = await page.evaluate(() => (window as unknown as { __skeletons: string[] }).__skeletons);
  expect(new Set(shapes).size).toBeLessThanOrEqual(1);
});

/* ── "Gdzie był błąd" by the option chosen (round 2026-11-26 A4; 20261126100000_option_mistakes) ── */

/** A CKE task as the bank registry keeps it in the browser (lib/dashboard/bank/cke.ts), already answered and revealed. */
function ckeEntry(id: string, type: "closed_single" | "open_short", reveal: Record<string, unknown>) {
  return [
    id,
    {
      subject: "math",
      sessionId: "s_test",
      task: {
        id, sessionTaskId: `st_${id}`, number: "1", type, contentMd: "Ile to jest $2 + 2$?", maxPoints: 1, difficulty: "easy", topicKeys: [],
        choices: type === "closed_single" ? [{ key: "A", md: "$4$" }, { key: "B", md: "$5$" }, { key: "C", md: "$3$" }] : null,
        answerSpec: null, source: { paperSlug: "test", page: 1, kind: "exam", ckeCode: "MMAP-P0-100-TEST", year: 2099 }, group: null, assets: [],
      },
      reveal: { answer: type === "closed_single" ? { choice: "A" } : { model: "4" }, criteria: null, officialSolutionMd: null, steps: ["$2 + 2 = 4$."], explanationMd: null, hints: ["a", "b", "c"], ...reveal },
    },
  ];
}

async function answeredCke(page: import("@playwright/test").Page, entry: ReturnType<typeof ckeEntry>, value: string) {
  await sampleHistory(page);
  await page.evaluate(
    ({ key, entry, value }) => {
      localStorage.setItem("examax:cke:v1", JSON.stringify([entry]));
      const state = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      const id = entry[0] as string;
      state.practices.push({ id: "pr_mistake", profileId: state.activeProfileId, origin: "custom", title: "Błąd", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 1, questionIds: [id], answers: { [id]: { value, correct: false, points: 0, hints: 0, ai: false, at: now } }, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 0 });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: KEY, entry, value },
  );
  // The session page reads its bank tasks again; the registry keeps the reveal for the same session.
  await page.route("**/api/dashboard/sessions/s_test/tasks", (route) => route.fulfill({ json: [(entry[1] as { task: unknown }).task] }));
  await page.goto("/dashboard/training/session/pr_mistake");
  return page.getByRole("region", { name: "Wyjaśnienie" });
}

test("a closed task's miss shows the chosen option's mistake, not the first one", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const explanation = await answeredCke(page, ckeEntry("cke-om-1", "closed_single", { mistakes: [], optionMistakes: { B: "Dodanie o jeden za dużo: $5$.", C: "Odjęcie zamiast dodania: $3$." } }), "B");
  await expect(explanation.getByText("Gdzie był błąd")).toBeVisible();
  await expect(explanation.getByText("Dodanie o jeden za dużo")).toBeVisible();
  await expect(explanation.getByText("Odjęcie zamiast dodania")).toHaveCount(0);
  await expect(explanation.getByText(/Zadanie: Arkusz CKE · MMAP-P0-100-TEST · Wyjaśnienie: Examax/)).toBeVisible();
});

test("E7: one answer first, one explanation, CKE's material folded and sourced", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const zasady = "https://cke.gov.pl/images/test/zasady.pdf";
  const explanation = await answeredCke(page, ckeEntry("cke-e7-1", "closed_single", { mistakes: [], criteria: [{ name: "1 pkt", points: 1, description: "odpowiedź poprawna." }], officialSolutionMd: "Oficjalne rozwiązanie CKE.", documents: { zasady } }), "B");
  // The answer row comes before every section.
  const [answer, how] = [await explanation.getByText("Odpowiedź", { exact: true }).boundingBox(), await explanation.getByText("Jak to rozwiązać").boundingBox()];
  expect(answer!.y).toBeLessThan(how!.y);
  // Examax's steps are the explanation; CKE's solution waits in the closed fold, with no CKE logo chip anywhere.
  await expect(explanation.getByText("Oficjalne rozwiązanie CKE.")).toHaveCount(0);
  await expect(explanation.getByText("Rozwiązanie krok po kroku")).toHaveCount(0);
  await expect(explanation.getByText("CKE", { exact: true })).toHaveCount(0);
  await explanation.getByRole("button", { name: "Pokaż", exact: true }).click();
  await expect(explanation.getByText("Oficjalne rozwiązanie CKE.")).toBeVisible();
  const source = explanation.getByRole("link", { name: "Zasady oceniania CKE · MMAP-P0-100-TEST" });
  await expect(source).toHaveAttribute("href", zasady);
  await expect(source).toHaveAttribute("target", "_blank");
  await expect(source).toHaveAttribute("rel", "noopener noreferrer");
  await expect(explanation.getByText(/· Examax nie jest powiązany z CKE\./)).toBeVisible();
});

test("E7: without Examax's steps, CKE's solution is the explanation, its source unlinked when the paper has no document", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const explanation = await answeredCke(page, ckeEntry("cke-e7-2", "closed_single", { mistakes: [], steps: [], officialSolutionMd: "Oficjalne rozwiązanie CKE." }), "B");
  await expect(explanation.getByText("Jak to rozwiązać")).toBeVisible();
  await expect(explanation.getByText("Oficjalne rozwiązanie CKE.")).toBeVisible();
  await expect(explanation.getByText("Źródło: Zasady oceniania CKE · MMAP-P0-100-TEST")).toBeVisible();
  await expect(explanation.getByRole("link", { name: /Zasady oceniania CKE/ })).toHaveCount(0);
});

test("a CKE task's figure carries its source line, and an option's figure does not", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const entry = ckeEntry("cke-src-1", "closed_single", { mistakes: [] });
  const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  const task = (entry[1] as { task: Record<string, unknown> }).task;
  Object.assign(task, {
    contentMd: "Na rysunku jest kwadrat.\n\n![Kwadrat](asset:1)\n\nIle ma boków?",
    choices: [{ key: "A", md: "![Trójkąt](asset:2)" }, { key: "B", md: "$4$" }, { key: "C", md: "$3$" }],
    assets: [1, 2].map((position) => ({ id: `fig-${position}`, position, alt: position === 1 ? "Kwadrat" : "Trójkąt", width: 300, height: 300, url: dot })),
  });
  await answeredCke(page, entry, "C");
  // The paper is unknown to this browser, so its name is read from the code's year: "Matura 2099".
  const line = page.getByText("Źródło: CKE, Matura 2099, zad. 1", { exact: true });
  await expect(line).toHaveCount(1);
  await expect(line).toBeVisible();
});

for (const [exam, subject, level] of [["e8", "english", undefined], ["matura", "math", "basic"]] as const) {
  test(`the source line names the paper's own year (${exam}, real bank task)`, async ({ page, isMobile }) => {
    test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
    test.skip(!existsSync(".env.cke.local"), "needs the dev bank (.env.cke.local)");
    // A real task through the dev route, so its source (and year) comes from the bank's own mapping.
    const response = await page.request.post("/api/dashboard/questions", { headers: { origin: new URL(page.url() === "about:blank" ? "http://localhost:3000" : page.url()).origin }, data: { subject, exam, ...(level ? { level } : {}), topicKeys: [], count: 1, mode: "learning" } });
    expect(response.ok()).toBe(true);
    const started = (await response.json()) as { sessionId: string; tasks: Array<Record<string, unknown> & { number: string; source: { paperSlug: string; ckeCode: string | null; year: number } }> };
    keepSession(started.sessionId);
    const real = started.tasks[0];
    const year = Number(/-(\d{4})-/.exec(real.source.paperSlug)![1]);
    expect(real.source.year).toBe(year);
    if (real.source.ckeCode) expect(real.source.ckeCode.slice(-4, -2)).toBe(String(year).slice(-2));
    // Shown with a figure, so the line is drawn under it; the source is the bank's, untouched.
    const entry = ckeEntry(`cke-year-${exam}`, "closed_single", { mistakes: [] });
    const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    Object.assign((entry[1] as { task: Record<string, unknown> }).task, { number: real.number, source: real.source, contentMd: "Rysunek.\n\n![Rysunek](asset:1)", assets: [{ id: "fig-y", position: 1, alt: "Rysunek", width: 300, height: 300, url: dot }] });
    await answeredCke(page, entry, "C");
    const line = page.getByText(/^Źródło: CKE, /).first();
    await expect(line).toContainText(`${exam === "e8" ? "Egzamin ósmoklasisty" : "Matura"} ${year}`);
    await expect(line).toContainText(`zad. ${real.number}`);
  });
}

test("a picture's printed credit sits right under it, and the source line comes last", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const entry = ckeEntry("cke-credit-order", "closed_single", { mistakes: [] });
  const dot = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
  Object.assign((entry[1] as { task: Record<string, unknown> }).task, { contentMd: "Zdjęcia.\n\n![Zdjęcia](asset:1)\n\nwww.pixabay.com\n\nIle?", assets: [{ id: "fig-c", position: 1, alt: "Zdjęcia", width: 300, height: 300, url: dot }] });
  await answeredCke(page, entry, "C");
  const printed = page.getByText("www.pixabay.com", { exact: true });
  const ours = page.getByText(/^Źródło: CKE, /).first();
  await expect(printed).toBeVisible();
  const [a, b] = [await printed.boundingBox(), await ours.boundingBox()];
  expect(a!.y).toBeLessThan(b!.y);
});

test("a closed task's option without a mistake line shows no mistake section", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const explanation = await answeredCke(page, ckeEntry("cke-om-2", "closed_single", { mistakes: ["Stary ogólny błąd."], optionMistakes: { B: "Dodanie o jeden za dużo: $5$." } }), "C");
  await expect(explanation.getByText("Nie tym razem")).toBeVisible();
  await expect(explanation.getByText("Gdzie był błąd")).toHaveCount(0);
  await expect(explanation.getByText("Stary ogólny błąd.")).toHaveCount(0);
});

test("an open task's mistake is headed \"Częsty błąd\"", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const explanation = await answeredCke(page, ckeEntry("cke-om-3", "open_short", { mistakes: ["Pomylenie znaku przy przenoszeniu."] }), "5");
  await expect(explanation.getByText("Częsty błąd")).toBeVisible();
  await expect(explanation.getByText("Pomylenie znaku przy przenoszeniu.")).toBeVisible();
  await expect(explanation.getByText("Gdzie był błąd")).toHaveCount(0);
});

/* ── Long display maths wraps instead of running out of the sheet (lib/cke/markdown.tsx) ── */

// Informator 2024 (PP) zad. 13: each "Sposób" is one display chain about 1000 px wide as a single line. Read from the
// local CKE cache (gitignored); without it the test is skipped.
const INFORMATOR = ".cke-cache/matura/math/matura-informator-2024-mat-pp/paper.json";

for (const width of [1440, 390]) {
  test(`a long display chain wraps inside the sheet at ${width} px, with no sideways scroll`, async ({ page, isMobile }) => {
    test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones; the 390 px case sets its own viewport");
    test.skip(!existsSync(INFORMATOR), "needs the local CKE cache");
    const { readFileSync } = await import("node:fs");
    const task = (JSON.parse(readFileSync(INFORMATOR, "utf8")) as { tasks: Array<{ number: string; solution: { official_solution_md: string } }> }).tasks.find((t) => t.number === "13")!;
    const explanation = await answeredCke(page, ckeEntry("cke-wrap-13", "open_short", { mistakes: [], steps: [], officialSolutionMd: task.solution.official_solution_md }), "5");
    // Set up at the desktop size (the dev toolbar needs it), then narrow the window: the sheet reflows in place.
    await page.setViewportSize({ width, height: 900 });
    await expect(explanation.getByText("Sposób 1.")).toBeVisible();
    // Neither the sheet, nor any scroller in it (a formula's own sideways scroller included), nor the page is wider than it shows.
    // KaTeX's inner boxes report extra scroll width by design, so only boxes that can scroll sideways count.
    const overflow = await explanation.evaluate((sheet) => {
      const scrolls = (el: Element) => ["auto", "scroll"].includes(getComputedStyle(el).overflowX);
      const wide = [sheet, ...sheet.querySelectorAll("*")].filter((el) => scrolls(el) && el.scrollWidth > el.clientWidth + 1);
      return { sheet: Math.max(0, sheet.scrollWidth - sheet.clientWidth), wide: wide.length, page: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth) };
    });
    expect(overflow).toEqual({ sheet: 0, wide: 0, page: 0 });
  });
}

/* ── Self-marking by CKE's criteria (round 2026-11-26 B3; lib/dashboard/selfMark.ts) ── */

test("an essay is marked criterion by criterion and counts only when every row has a pick", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const entry = ckeEntry("cke-sm-1", "open_short", {
    mistakes: [],
    criteria: [
      { name: "Treść", points: 2, description: "0–2 pkt według zasad CKE." },
      { name: "Poprawność", points: 1, description: "0–1 pkt według zasad CKE." },
    ],
  });
  (entry[1] as { task: { maxPoints: number; type: string } }).task.maxPoints = 3;
  (entry[1] as { task: { type: string } }).task.type = "open_long";
  (entry[1] as { subject: string }).subject = "polish";
  await sampleHistory(page);
  await page.evaluate(
    ({ key, entry }) => {
      localStorage.setItem("examax:cke:v1", JSON.stringify([entry]));
      const state = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      const id = entry[0] as string;
      state.practices.push({ id: "pr_selfmark", profileId: state.activeProfileId, origin: "custom", title: "Wypracowanie", subject: "polish", topicIds: [], difficulty: "hard", mode: "learning", count: 1, questionIds: [id], answers: { [id]: { value: "Mój tekst.", correct: false, points: 0, hints: 0, ai: false, pending: true, at: now } }, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 0 });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: KEY, entry },
  );
  await page.route("**/api/dashboard/sessions/s_test/tasks", (route) => route.fulfill({ json: [(entry[1] as { task: unknown }).task] }));
  await page.goto("/dashboard/training/session/pr_selfmark");

  const marking = page.getByRole("region", { name: "Oceń według kryteriów CKE" });
  await expect(marking).toBeVisible();
  await marking.getByRole("radiogroup", { name: "Treść" }).getByRole("radio", { name: "2 pkt" }).click();
  // One row still open: nothing counts yet.
  await expect(marking.getByText("1 z 2 kryteriów")).toBeVisible();
  await marking.getByRole("radiogroup", { name: "Poprawność" }).getByRole("radio", { name: "0 pkt" }).click();
  await expect(marking.getByText("2 z 3 pkt")).toBeVisible();
  await expect(page.getByRole("region", { name: "Wyjaśnienie" }).getByText("Częściowo")).toBeVisible();
  // The store saves after a beat.
  await expect
    .poll(() => page.evaluate((key) => Object.values(JSON.parse(localStorage.getItem(key)!).practices.find((p: { id: string }) => p.id === "pr_selfmark").answers)[0], KEY))
    .toMatchObject({ points: 2, self: true, selfParts: [2, 0] });
});

/* ── The simulation report before self-marking (B6, 2026-11-27) ── */

test("an unmarked essay keeps the paper's max, reads “Do oceny” and loses no points yet", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  const closed = ckeEntry("cke-b6-1", "closed_single", { mistakes: [] });
  const essay = ckeEntry("cke-b6-2", "open_short", { mistakes: [], criteria: [{ name: "Treść", points: 35, description: "0–35 pkt według zasad CKE." }] });
  const task = (essay[1] as { task: { maxPoints: number; type: string; number: string; contentMd: string } }).task;
  Object.assign(task, { maxPoints: 35, type: "open_long", number: "2", contentMd: "Napisz wypracowanie o ***Mistrzu i Małgorzacie***." });
  (essay[1] as { subject: string }).subject = "polish";
  await sampleHistory(page);
  await page.evaluate(
    ({ key, entries }) => {
      localStorage.setItem("examax:cke:v1", JSON.stringify(entries));
      const state = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      const [a, b] = entries.map((entry) => entry[0] as string);
      state.simulations.push({
        id: "sim_b6", profileId: state.activeProfileId, paperId: "matura-2099-05-pol-pp", questionIds: [a, b], startedAt: new Date(Date.now() - 3_600_000).toISOString(), deadline: now, status: "completed", finishedAt: now, current: 0, flagged: [], timeMs: { [a]: 60_000, [b]: 1_800_000 },
        answers: { [a]: { value: "A", correct: true, points: 1, hints: 0, ai: false, at: now, ms: 60_000 }, [b]: { value: "Mój tekst.", correct: false, points: 0, hints: 0, ai: false, pending: true, at: now, ms: 1_800_000 } },
      });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: KEY, entries: [closed, essay] },
  );
  // A bank paper, as Symulacje's list leaves it in this browser (sample papers are hidden while the bank is on). Set before
  // the report's own code runs: the page before may still be reading /papers, and its answer rewrites this key.
  await page.addInitScript(() => localStorage.setItem("examax:bank-papers:v1", JSON.stringify([{ id: "matura-2099-05-pol-pp", source: "cke", exam: "matura", subject: "polish", level: "basic", session: "Maj 2099", minutes: 240, formulaSheet: false, calculator: false, seed: 0, bank: { taskCount: 2, points: 36, simulation: true } }])));
  await page.goto("/dashboard/simulations/attempt/sim_b6/report");
  // The max is the paper's (1 + 35), the essay waits: no percentage judged, no pass mark.
  await expect(page.getByRole("heading", { name: "Wynik: 1 z 36 pkt" })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("section[aria-labelledby=result]").getByText("1 zadanie do oceny")).toBeVisible();
  // Nowhere a verdict yet: not the hero, the cover's stamp or the summary sheet.
  await expect(page.getByText(/poniżej progu|powyżej progu|Próg zaliczony/i)).toHaveCount(0);
  // Działy and Następny krok don't count the unmarked points as lost.
  await expect(page.getByText("−35 pkt")).toHaveCount(0);
  await expect(page.getByText(/\(35 pkt\)/)).toHaveCount(0);
  // The table: a neutral "Do oceny", never "Błędna odpowiedź"; the snippet without Markdown marks.
  const tasks = page.getByRole("region", { name: "Zadania" }).or(page.locator("section[aria-labelledby=tasks]"));
  await expect(tasks.getByText("Do oceny")).toHaveCount(1);
  await expect(tasks.getByText("Błędna odpowiedź")).toHaveCount(0);
  await expect(tasks.getByText(/o Mistrzu i Małgorzacie\./)).toBeVisible();
  await expect(tasks.getByText(/\*Mistrzu/)).toHaveCount(0);
  // The side sheet: the same neutral mark, the text in bold italics, no stray asterisks.
  await tasks.locator("li button").nth(1).click();
  const sheet = page.getByRole("dialog", { name: "Zadanie 2." });
  await expect(sheet.getByText("Do oceny")).toBeVisible();
  await expect(sheet.getByText(/\*Mistrzu/)).toHaveCount(0);
  await expect(sheet.locator(".italic", { hasText: "Mistrzu i Małgorzacie" })).toBeVisible();
});

/* ── Maths answer field (round 2026-11-29 E1; lib/cke/mathInput.ts) ── */

test("a maths answer is typed as on a keyboard, shown as maths and stored as TeX for the report", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  const entry = ckeEntry("cke-mathfield-1", "open_short", { mistakes: [] });
  await page.evaluate(
    ({ key, entry }) => {
      localStorage.setItem("examax:cke:v1", JSON.stringify([entry]));
      const state = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      state.practices.push({ id: "pr_mathfield", profileId: state.activeProfileId, origin: "custom", title: "Potęgi", subject: "math", topicIds: [], difficulty: "easy", mode: "learning", count: 1, questionIds: [entry[0]], answers: {}, current: 0, status: "in_progress", createdAt: now, updatedAt: now, elapsedMs: 0 });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: KEY, entry },
  );
  await page.route("**/api/dashboard/sessions/s_test/tasks", (route) => route.fulfill({ json: [(entry[1] as { task: unknown }).task] }));
  // The bank keeps the attempt as sent ({ answerRaw } is the stored text): the request is checked, then answered as CKE's open tasks are.
  const sent: string[] = [];
  await page.route("**/api/dashboard/attempts", (route) => {
    sent.push((route.request().postDataJSON() as { answerRaw: string }).answerRaw);
    return route.fulfill({ json: { status: "awaiting_marking", reveal: (entry[1] as { reveal: unknown }).reveal } });
  });
  await page.goto("/dashboard/training/session/pr_mathfield");

  const field = page.getByLabel("Odpowiedź");
  await field.pressSequentially("2^2+sqrt(16) i 3/4");
  // Spelled-out signs become theirs as they are typed, in the field itself (M1: no preview line under it); a digit fraction slants.
  await expect(field).toHaveValue("2²+√16 i 3⁄4");

  await page.getByRole("button", { name: /^Sprawdź/ }).click();
  // Stored as TeX in $…$ ({ text } unchanged in shape), the Polish word between the two left as text.
  const stored = await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)!).practices.find((entry: { id: string }) => entry.id === "pr_mathfield").answers["cke-mathfield-1"]?.value, KEY);
  expect(await stored.jsonValue()).toBe("$2^{2}+\\sqrt{16}$ i $\\frac{3}{4}$");
  expect(sent).toEqual([await stored.jsonValue()]);
  // Beside the key, and in the practice's report, the answer reads the same.
  const yours = page.getByText("Twoja odpowiedź").locator("xpath=following-sibling::span[1]");
  await expect(yours.locator(".katex .sqrt")).toHaveCount(1);
  await expect(yours.locator(".katex .mfrac")).toHaveCount(1);
  await page.goto("/dashboard/training/pr_mathfield");
  await page.getByRole("button", { name: /Ile to jest/ }).click();
  const given = page.locator("dt", { hasText: "Twoja odpowiedź" }).locator("xpath=following-sibling::dd[1]");
  await expect(given.locator(".katex .msupsub")).toHaveCount(1);
  await expect(given.locator(".katex .sqrt")).toHaveCount(1);
  await expect(given.locator(".katex .mfrac")).toHaveCount(1);
});

test("an old plain maths answer still shows as it was typed", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await answeredCke(page, ckeEntry("cke-mathfield-2", "open_short", { mistakes: [] }), "x=4");
  const yours = page.getByText("Twoja odpowiedź").locator("xpath=following-sibling::span[1]");
  await expect(yours).toHaveText("x=4");
  await expect(yours.locator(".katex")).toHaveCount(0);
});

/* ── One plan writer: the server's /me (round 2026-11-29, E5 #1) ── */

test("the plan has one writer: Stripe's answer and a failed read never lower it", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.plan = "max";
    state.planKnown = true;
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  // The signed-in Main account says Free; the plan read fails.
  await page.route("**/api/stripe/current-plan", (route) => route.fulfill({ json: { plan: "free" } }));
  await page.route("**/api/dashboard/me?parts=ai", (route) => route.fulfill({ status: 502, json: { code: "NETWORK" } }));
  await page.goto("/dashboard");
  const usage = page.getByRole("link", { name: "Wykorzystanie" }).locator("xpath=../..");
  await expect(usage.getByText("Sesje nauki dziś")).toBeVisible();
  await expect(usage.getByText(/z 40$/)).toBeVisible();
  await expect(usage.getByText(/z 600$/)).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(usage.getByText(/z 3$/)).toHaveCount(0);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).plan, KEY)).toBe("max");
});

test("the server's plan is followed, and a store that doesn't know it shows no limits until it does", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  // As a browser from before E5 holds it: the store's default plan, never confirmed by the server.
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.plan = "free";
    delete state.planKnown;
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  let answer: (value: void) => void = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/dashboard/me?parts=ai", async (route) => {
    await held;
    return route.fulfill({ json: { plan: "pro", ai: null } });
  });
  await page.goto("/dashboard");
  const usage = page.getByRole("link", { name: "Wykorzystanie", includeHidden: true }).locator("xpath=../..");
  // While the plan read is out, the limits stay hidden (their space kept): never Free's for a moment.
  await expect(usage).toBeHidden();
  answer();
  await expect(usage).toBeVisible();
  await expect(usage).toContainText("Sesje nauki dziś0 z 15");
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).plan, KEY)).toBe("pro");
});

/* ── The library's featured slides (round 2026-11-29, E5 #2) ── */

test("every featured slide shows its name, its two lines and both facts", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.goto("/dashboard/training");
  const slides = page.getByRole("group", { name: /^\d+ z \d+$/ });
  await expect(slides.first()).toBeVisible();
  const count = await page.getByRole("button", { name: /^Pokaż slajd/ }).count();
  expect(count).toBeGreaterThan(1);
  for (let index = 0; index < count; index++) {
    await page.getByRole("button", { name: `Pokaż slajd ${index + 1}` }).click();
    const slide = page.getByRole("group", { name: `${index + 1} z ${count}` });
    await expect(slide.locator("h3")).not.toBeEmpty();
    await expect(slide.locator("p").first()).not.toBeEmpty();
    // The slide the walkthrough saw empty (lib/dashboard/library.ts), word for word.
    if ((await slide.locator("h3").textContent())?.trim() === "Procenty w zadaniach z treścią") await expect(slide.locator("p").first()).toHaveText("Podwyżki, obniżki i punkty procentowe. Wracają na każdym poziomie egzaminu.");
    for (const fact of await slide.locator("dd").all()) await expect(fact).not.toBeEmpty();
  }
});

/* ── Odkrywaj search (round 2026-11-29, E5 #3) ── */

test("Odkrywaj search keeps every character typed fast and ranks names, then topics, then descriptions", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.goto("/dashboard/training/discover?poziom=-");
  const field = page.getByRole("searchbox", { name: "Szukaj treningów" });
  const names = () => page.locator("article h3").allTextContents();
  // Typed key by key with a short delay, then filled at once: the field and the list end on exactly what was typed.
  await field.pressSequentially("funkcja kwadratowa", { delay: 15 });
  await expect(field).toHaveValue("funkcja kwadratowa");
  await expect(page).toHaveURL(/q=funkcja(\+|%20)kwadratowa/);
  await field.fill("");
  await field.pressSequentially("procent", { delay: 5 });
  await expect(field).toHaveValue("procent");
  await field.fill("funkcj");
  await expect(field).toHaveValue("funkcj");
  await expect(page).toHaveURL(/q=funkcj(&|$)/);
  // Names with the word first: every card whose name has it comes before any that matches only by topic or text.
  const shown = await names();
  expect(shown.length).toBeGreaterThan(0);
  const firstOther = shown.findIndex((name) => !name.toLocaleLowerCase("pl").includes("funkcj"));
  if (firstOther >= 0) expect(shown.slice(firstOther).every((name) => !name.toLocaleLowerCase("pl").includes("funkcj"))).toBe(true);
});

/* ── Start before the first answer (round 2026-11-29, E5 #4) ── */

test("before the first answer Start shows no charts, only the plan's first step", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key)!);
    state.practices = [];
    state.simulations = [];
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);
  await page.goto("/dashboard");
  await expect(page.getByText("Plan na dziś")).toBeVisible();
  await expect(page.getByText("Na start")).toBeVisible();
  for (const chart of ["Odpowiedzi · 30 dni", "Poprawność · 30 dni", "Czas nauki · 30 dni", "Brak odpowiedzi"]) await expect(page.getByText(chart)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Arkusze" })).toBeVisible();
});

/* ── The builder's kind chips with their counts (round 2026-11-29, E5 #6) ── */

test("Zadania: each kind shows what the bank holds here, and a kind with none is greyed", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await page.route("**/api/dashboard/topics/total?*by=kind*", (route) => route.fulfill({ json: { kinds: { choice: 12, text: 0, numeric: 3, open: 5 } } }));
  await sampleHistory(page);
  await page.goto("/dashboard/training/new");
  const bar = page.getByRole("dialog").first();
  await bar.getByRole("button", { name: "Zadania", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Zadania" });
  await expect(dialog.getByRole("button", { name: /^Zamknięte/ })).toContainText("12");
  await expect(dialog.getByRole("button", { name: /^Obliczeniowe/ })).toContainText("3");
  await expect(dialog.getByRole("button", { name: /^Otwarte/ })).toContainText("5");
  await expect(dialog.getByRole("button", { name: /^Krótka odpowiedź/ })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: /^Zamknięte/ })).toBeEnabled();
});

/* ── Roadmapa's section headers (round 2026-11-29, E5 #7) ── */

test("each roadmap section's header carries one quiet mastered/total count", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.goto("/dashboard/roadmap/chapters?subject=math");
  const headers = page.locator("section[aria-labelledby] > div > h2");
  await expect(headers.first()).toBeVisible();
  for (const header of await headers.all()) await expect(header).toHaveText(/· \d+\/\d+ opanowane$/);
});

test("a training started with only “Otwarte” holds only open tasks", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  await sampleHistory(page);
  await page.goto("/dashboard/training/new");
  const bar = page.getByRole("dialog").first();
  await bar.getByRole("button", { name: "Zadania", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Zadania" });
  await dialog.getByRole("button", { name: /^Otwarte/ }).click();
  await dialog.getByRole("button", { name: "Zapisz zadania" }).click();
  const asked = page.waitForRequest((request) => request.url().endsWith("/api/dashboard/questions") && request.method() === "POST");
  const answered = page.waitForResponse((response) => response.url().endsWith("/api/dashboard/questions") && response.request().method() === "POST");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click();
  expect(((await asked).postDataJSON() as { kinds?: string[] }).kinds).toEqual(["open_long"]);
  const response = await answered;
  test.skip(!response.ok(), "the dev bank has no open task for the sample profile's settings");
  const { tasks } = (await response.json()) as { tasks: Array<{ type: string }> };
  expect(tasks.length).toBeGreaterThan(0);
  expect(tasks.every((task) => task.type === "open_long")).toBe(true);
});
