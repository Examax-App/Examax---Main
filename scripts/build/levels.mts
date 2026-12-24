/*
 * A topic with no published task at the student's usual level still starts, at the mixed one (24 Dec 2026), against a
 * production build on this Mac: the topic's popup in Roadmapa, the lesson's "Sprawdź się" and the subject's next step.
 *   REHEARSAL_URL=http://localhost:3200 node --no-warnings --experimental-transform-types --import ./scripts/billing/alias-register.mjs scripts/build/levels.mts
 */
import { chromium, type Page } from "@playwright/test";
import { BASE, db, removeStudents, student } from "@/scripts/build/student";

const must = async <T,>(query: PromiseLike<{ data: T; error: { message: string } | null }>) => {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data;
};
let failed = 0;
const browser = await chromium.launch();
try {
  const me = await student();
  const exam = (await must(db.from("exam_profiles").insert({ user_id: me.id, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single())) as { id: string };
  await must(db.from("profiles").update({ onboarding_state: "done", first_name: "Próba", active_exam_profile_id: exam.id }).eq("id", me.id).select("id"));
  await must(db.from("user_settings").upsert({ user_id: me.id, difficulty: "easy", tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }, { onConflict: "user_id" }).select("user_id"));
  // Every subject's diagnostic behind them, so a subject's next step can be its mixed training.
  const now = new Date().toISOString();
  for (const subject of (await must(db.from("subjects").select("id, code").in("code", ["math", "polish", "english"]))) as Array<{ id: string }>)
    await must(db.from("training_sessions").insert({ user_id: me.id, subject_id: subject.id, exam_profile_id: exam.id, kind: "diagnostic", mode: "learning", status: "completed", origin: "diagnostic", started_at: now, finished_at: now }).select("id"));
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(45_000);
  await context.addCookies([...me.jar].map(([name, value]) => ({ name, value, url: BASE })));

  const check = async (name: string, path: string, press: (page: Page) => Promise<unknown>, { empty = false } = {}) => {
    const page = await context.newPage();
    const asked: string[] = [];
    try {
      page.on("response", (response) => {
        if (response.url().endsWith("/api/dashboard/questions")) asked.push(`${(response.request().postDataJSON() as { difficulty: string }).difficulty} ${response.status()}`);
      });
      // A whole subject always has easy tasks: the bank's empty answer is played for it.
      if (empty) await page.route("**/api/dashboard/questions", (route) => ((route.request().postDataJSON() as { difficulty: string }).difficulty === "easy" ? route.fulfill({ status: 404, json: { code: "EX404", message: "no_tasks" } }) : route.continue()));
      await page.goto(path);
      await page.waitForTimeout(3_000);
      await press(page);
      await page.getByRole("region", { name: "Pytanie 1" }).waitFor();
      const ok = asked.join() === "easy 404,mixed 200";
      if (!ok) failed++;
      console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${asked.join(", ")}, question 1 shown`);
    } catch (error) {
      failed++;
      console.log(`FAIL ${name}: ${asked.join(", ")} ${String((error as Error).message).split("\n")[0]} | ${(await page.locator("body").innerText()).slice(0, 500).replace(/\n/g, " ")}`);
    }
    await page.close();
  };
  await check("the topic's popup", "/dashboard/roadmap/chapters?subject=math", async (page) => {
    await page.locator("main").getByRole("button", { name: "Opcje: Procenty" }).click();
    await page.getByRole("menuitem", { name: "Ćwicz ten temat" }).click();
    await page.getByRole("dialog").getByRole("radio", { name: /Trening/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^Rozpocznij/ }).click();
  });
  await check("the lesson's button", "/dashboard/roadmap/topics/math.liczby.procenty", async (page) => {
    const button = page.getByRole("button", { name: /Sprawdź się/ });
    if (!(await button.isVisible())) await page.locator("main").getByText("Lekcja", { exact: true }).first().click();
    await button.click();
  });
  await check("the subject's next step", "/dashboard/subjects/polish", (page) => page.getByRole("region", { name: "Następny krok" }).getByRole("button", { name: /Zacznij|Rozpocznij/ }).click(), { empty: true });
} finally {
  await browser.close();
  await removeStudents();
}
console.log(failed ? `${failed} failed` : "All checks passed");
process.exit(failed ? 1 : 0);
