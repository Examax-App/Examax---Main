import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

/*
 * SIT (16 Dec 2026): a saved sitting whose paper this browser doesn't know yet is hidden, never dropped
 * (lib/dashboard/store.ts hiddenSittings). An unrelated save writes it back; when its paper registers (Symulacje
 * loads the bank's list) it shows again, and its report opens.
 */

const KEY = "examax:dashboard:v1";
const BANK_KEY = "examax:bank-papers:v1";
const SITTING = "sim_sitkeep";

/** Loads the preview's sample history through the dev "Dane" pill (dashboard.spec.ts does the same). */
async function sampleHistory(page: Page) {
  await page.goto("/dashboard/onboarding");
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  const shown = await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false);
  if (!shown) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await page.waitForURL(/\/dashboard$/);
}

/** One CKE task as the browser keeps it (examax:cke:v1), so the report can draw it. */
const entry = (id: string, slug: string) => [
  id,
  {
    subject: "math",
    sessionId: "s_sitkeep",
    task: {
      id, sessionTaskId: `st_${id}`, number: "1", type: "closed_single", contentMd: "Ile to jest $2 + 2$?", maxPoints: 1, difficulty: "easy", topicKeys: [],
      choices: [{ key: "A", md: "$4$" }, { key: "B", md: "$5$" }], answerSpec: null,
      source: { paperSlug: slug, page: 1, kind: "exam", ckeCode: "MMAP-P0-100-TEST", year: 2099 }, group: null, assets: [],
    },
    reveal: { answer: { choice: "A" }, criteria: null, officialSolutionMd: null, steps: ["$2 + 2 = 4$."], explanationMd: null, hints: ["a", "b", "c"], mistakes: [] },
  },
];

test("a sitting whose paper isn't known yet is kept, written back, and shown once the paper registers", async ({ page, isMobile }) => {
  test.skip(isMobile, "the dev toolbar that loads the sample history folds away on phones");
  test.setTimeout(180_000);

  // A real CKE paper from the bank, so Symulacje's list registers it.
  const papers = (await (await page.request.get("/api/dashboard/papers?exam=matura", { headers: { origin: "http://localhost:3000" } })).json()) as Array<{ slug: string; source: string; simulation: boolean }>;
  const paper = papers.find((candidate) => candidate.source === "cke" && candidate.simulation);
  test.skip(!paper, "no CKE simulation paper on examax-dev");
  const slug = paper!.slug;

  await sampleHistory(page);
  // Off the dashboard first, so the store's own save on leaving can't overwrite the seed below.
  await page.goto("/robots.txt");
  // The copy the store keeps: the unowned key, or the signed-in student's own (examax:dashboard:v1:<id>).
  const key = await page.evaluate((base) => {
    const keys = Object.keys(localStorage).filter((name) => name === base || name.startsWith(`${base}:`));
    return keys.find((name) => (JSON.parse(localStorage.getItem(name) ?? "{}") as { simulations?: unknown[] }).simulations?.length) ?? keys[0];
  }, KEY);
  expect(key, "the sample history is stored").toBeTruthy();
  // The sitting and its Historia line, saved; the paper forgotten by this browser (a new or cleared browser).
  await page.evaluate(
    ({ key, bankKey, id, slug, cke }) => {
      localStorage.setItem("examax:cke:v1", JSON.stringify([cke]));
      localStorage.setItem(bankKey, "[]");
      const state = JSON.parse(localStorage.getItem(key)!);
      const now = new Date().toISOString();
      const task = cke[0] as string;
      state.simulations.push({ id, profileId: state.activeProfileId, paperId: slug, questionIds: [task], startedAt: new Date(Date.now() - 3_600_000).toISOString(), deadline: now, status: "completed", finishedAt: now, current: 0, flagged: [], timeMs: { [task]: 60_000 }, answers: { [task]: { value: "A", correct: true, points: 1, hints: 0, ai: false, at: now, ms: 60_000 } } });
      state.activity.unshift({ id: "act_sitkeep", profileId: state.activeProfileId, at: now, kind: "simulation_completed", title: "Ukończono symulację", detail: "1/1 pkt · 100%", href: `/dashboard/simulations/attempt/${id}/report`, subject: "math" });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key, bankKey: BANK_KEY, id: SITTING, slug, cke: entry("cke-sitkeep-1", slug) },
  );

  // A page that doesn't read the papers: the sitting is hidden there. Then a save that has nothing to do with it.
  await page.goto("/dashboard/settings/appearance");
  const motion = page.getByRole("switch", { name: "Ogranicz animacje" });
  await motion.click();
  await expect
    .poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).settings.reduceMotion, key))
    .toBe(true);

  // Written back as it was: the sitting and its line are still in the stored copy.
  const raw = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!) as { simulations: Array<{ id: string }>; activity: Array<{ id: string }> }, key);
  expect(raw.simulations.some((attempt) => attempt.id === SITTING)).toBe(true);
  expect(raw.activity.some((event) => event.id === "act_sitkeep")).toBe(true);

  // Symulacje loads the bank's list, the paper registers, and the sitting is back in its history.
  await page.getByRole("link", { name: "Symulacje" }).first().click();
  await page.waitForURL(/\/dashboard\/simulations$/);
  await expect(page.locator(`a[href*="/attempt/${SITTING}"]`).first()).toBeVisible({ timeout: 30_000 });

  // Its report opens.
  await page.goto(`/dashboard/simulations/attempt/${SITTING}/report`);
  await expect(page.getByRole("heading", { name: /^Wynik: / })).toBeVisible({ timeout: 30_000 });

  // Put back.
  await page.goto("/dashboard/settings/appearance");
  await page.getByRole("switch", { name: "Ogranicz animacje" }).click();
});
