import { sweepStudentEnv } from "@/scripts/cke/env";
import { expect, test } from "./fixtures";
import { asSweep, db, sweep, sweepTutor } from "./sweepTutor";

/*
 * Five published Polish ordering tasks have a single space as a gap's label (23 Dec 2026). A blank label is no label: its
 * row is numbered. One of the five in a training, and a blank label on an exam sheet.
 */

const PAPER = "e8-2024-05-pol";
const NUMBER = "6";
const SAT = "e8-2025-05-pol";

test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
test.describe.configure({ mode: "serial" });
test.use({ serverSync: true, viewport: { width: 1440, height: 900 } });
sweepTutor();

let taskId = "";
test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000);
  const { data } = await db().from("tasks").select("id, papers!inner(slug)").eq("papers.slug", PAPER).eq("number", NUMBER).eq("status", "published").single();
  taskId = data!.id as string;
  await db().from("training_sessions").delete().eq("user_id", sweep.id);
  // The papers are E8 ones.
  await db().from("profiles").update({ active_exam_profile_id: sweep.secondId }).eq("id", sweep.id);
  await asSweep(page);
});

test("in a training every gap row has its number", async ({ page }) => {
  await page.route("**/api/dashboard/questions", async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}");
    await route.continue({ postData: JSON.stringify({ ...body, subject: "polish", topicKeys: [], difficulty: "mixed", mode: "learning", count: 1, taskIds: [taskId] }) });
  });
  await page.goto("/dashboard/training/new");
  await page.getByRole("button", { name: /Rozpocznij trening/ }).click({ timeout: 60_000 });
  const rows = page.getByRole("region", { name: "Pytanie 1" }).getByRole("radiogroup");
  await expect(rows.first()).toBeVisible({ timeout: 60_000 });
  const names = await rows.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? ""));
  expect(names.length).toBeGreaterThan(1);
  for (const name of names) expect(name).toMatch(/^Luka \S/);
  expect(names[0]).toBe("Luka 1.");
});

test("on an exam sheet too", async ({ page }) => {
  // None of the five papers can be sat (only 2025 and 2026 can): the 2025 sheet, its gaps' first labels blanked on the way here.
  let blanked = 0;
  await page.route(`**/api/dashboard/papers/${SAT}/start`, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as { tasks?: Array<{ answerSpec?: { gaps?: Array<{ label?: string }> } }> };
    for (const task of body.tasks ?? []) {
      const [gap] = task.answerSpec?.gaps ?? [];
      if (gap) {
        gap.label = " ";
        blanked += 1;
      }
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/dashboard/simulations?paper=${SAT}`);
  const through = page.getByRole("button", { name: "Przejdź do arkusza" });
  await through.waitFor({ timeout: 60_000 });
  await through.dispatchEvent("click");
  const start = page.getByRole("button", { name: "Rozpocznij egzamin" }).first();
  await start.waitFor({ timeout: 60_000 });
  await start.dispatchEvent("click");
  await expect(page.getByRole("button", { name: /^Oddaj/ }).first()).toBeVisible({ timeout: 60_000 });
  expect(blanked).toBeGreaterThan(0);
  const names = await page.locator('[role=radiogroup][aria-label*=": luka"]').evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-label") ?? ""));
  expect(names.filter((name) => /: luka 1\.$/.test(name)).length).toBeGreaterThanOrEqual(blanked);
  for (const name of names) expect(name).toMatch(/: luka \S/);
});
