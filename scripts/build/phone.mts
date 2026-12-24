/*
 * The dashboard on a phone, against a production build on this Mac (24 Dec 2026): every field's text is 16px or more and
 * isn't cut, the page's last control scrolls clear of the tutor's launcher, and no page is wider than the screen.
 *   REHEARSAL_URL=http://localhost:3200 node --no-warnings --experimental-transform-types --import ./scripts/billing/alias-register.mjs scripts/build/phone.mts [pictures' folder]
 */
import { chromium } from "@playwright/test";
import { BASE, db, removeStudents, student } from "@/scripts/build/student";

const pictures = process.argv[2];
const PAGES = ["", "/training", "/training/history", "/training/scheduled", "/roadmap/chapters", "/roadmap/topics/math.liczby.potegi-i-pierwiastki", "/simulations", "/tutor", "/tutor/agents", "/tutor/memory", "/settings", "/settings/security", "/settings/notifications", "/settings/billing", "/settings/exam"];
let failed = 0;
const browser = await chromium.launch();
try {
  const me = await student();
  const { data } = await db.from("exam_profiles").insert({ user_id: me.id, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 3 }).select("id").single();
  await db.from("profiles").update({ onboarding_state: "done", first_name: "Próba", active_exam_profile_id: data!.id }).eq("id", me.id);
  await db.from("user_settings").upsert({ user_id: me.id, tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }, { onConflict: "user_id" });
  const context = await browser.newContext({ baseURL: BASE, viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await context.addCookies([...me.jar].map(([name, value]) => ({ name, value, url: BASE })));
  const page = await context.newPage();
  for (const path of PAGES) {
    await page.goto(`/dashboard${path}`);
    await page.locator("#main").waitFor().catch(async (error) => {
      if (pictures) await page.screenshot({ path: `${pictures}/phone-fail.png` });
      console.log(`     at ${page.url()}: ${(await page.locator("body").innerText()).slice(0, 300)}`);
      throw error;
    });
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => {
      const main = document.querySelector("#main")!;
      main.scrollTop = main.scrollHeight;
      const shown = (element: Element) => element.getBoundingClientRect().width > 1 && getComputedStyle(element).visibility !== "hidden";
      const fields = [...document.querySelectorAll<HTMLInputElement>("input:not([type=checkbox], [type=radio], [type=file], [type=range]), textarea, select")].filter(shown);
      const face = [...document.querySelectorAll("div.fixed button")].find((button) => button.className.includes("size-14"))?.getBoundingClientRect();
      const covered = face ? [...main.querySelectorAll("button, a, input, [role=switch]")].filter(shown).filter((element) => {
        const box = element.getBoundingClientRect();
        return box.bottom > face.top && box.top < face.bottom && box.right > face.left && box.left < face.right;
      }) : [];
      const name = (element: Element) => (element.getAttribute("aria-label") ?? element.getAttribute("placeholder") ?? element.textContent ?? "").trim().slice(0, 40);
      return {
        launcher: !!face,
        small: fields.filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16).map(name),
        cut: fields.filter((field) => field.clientHeight < 24 || (field.tagName !== "TEXTAREA" && field.scrollHeight > field.clientHeight + 1)).map((field) => `${name(field)} ${field.clientHeight}/${field.scrollHeight}`),
        heights: fields.map((field) => field.offsetHeight),
        covered: covered.map(name),
        wide: [...main.querySelectorAll("*")].filter((element) => element.getBoundingClientRect().right > innerWidth + 1 && shown(element) && !element.closest(".overflow-x-auto, .overflow-hidden, .truncate, .sr-only")).slice(0, 3).map(name),
      };
    });
    const bad = seen.small.length + seen.cut.length + seen.covered.length + seen.wide.length;
    if (bad) failed++;
    console.log(`${bad ? "FAIL" : "ok  "} /dashboard${path} ${JSON.stringify(bad ? seen : { launcher: seen.launcher, fields: seen.heights })}`);
    if (pictures) await page.screenshot({ path: `${pictures}/phone${path.replaceAll("/", "-") || "-start"}.png` });
  }
} finally {
  await browser.close();
  await removeStudents();
}
console.log(failed ? `${failed} pages failed` : "All pages passed");
process.exit(failed ? 1 : 0);
