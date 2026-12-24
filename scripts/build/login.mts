/*
 * The dashboard when Supabase can't say who is signed in (24 Dec 2026), against a production build on this Mac whose server
 * was started with NODE_OPTIONS="--import <repo>/scripts/build/login-fault.mjs" and LOGIN_FAULT_FILE. A moment's failure
 * opens Start, a lasting one says so, and only a real "nobody" is the 404.
 *   LOGIN_FAULT_FILE=… REHEARSAL_URL=http://localhost:3200 node --no-warnings --experimental-transform-types --import ./scripts/billing/alias-register.mjs scripts/build/login.mts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { BASE, db, header, type Jar, removeStudents, student } from "@/scripts/build/student";

const file = process.env.LOGIN_FAULT_FILE!;
const fault = (times: number, status = 0, path = "/auth/v1/user") => writeFileSync(file, `${times} ${status} ${path}`);
const left = () => Number(readFileSync(file, "utf8").split(" ")[0]);
let failed = 0;
const check = (name: string, ok: boolean, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${more ? `: ${more}` : ""}`);
};
fault(0);
const browser = await chromium.launch();
try {
  const me = await student();
  const NAME = "Zdzisława-Próba";
  const { data } = await db.from("exam_profiles").insert({ user_id: me.id, exam_kind: "matura", level: "basic", subjects: ["math", "polish", "english"], exam_date: "2027-05-04", pace: 5, confidence: 1 }).select("id").single();
  const settle = (state: string) => db.from("profiles").update({ onboarding_state: state, first_name: NAME, active_exam_profile_id: data!.id }).eq("id", me.id);
  await settle("done");
  await db.from("user_settings").upsert({ user_id: me.id, tour_state: "done", passkey_prompt_state: "done", ai_intro_state: "done" }, { onConflict: "user_id" });
  const open = async (jar: Jar, path = "/dashboard") => {
    const context = await browser.newContext({ baseURL: BASE });
    await context.addCookies([...jar].map(([name, value]) => ({ name, value, url: BASE })));
    const page = await context.newPage();
    const response = (await page.goto(path))!;
    return { page, status: response.status(), html: await response.text().catch(() => "") };
  };
  const start = (page: import("@playwright/test").Page) => page.getByRole("heading", { name: /Dzień dobry|Dobry wieczór/ }).first().waitFor({ timeout: 30_000 }).then(() => true, () => false);
  const broken = (page: import("@playwright/test").Page) => page.getByRole("heading", { name: "Nie udało się wczytać konta." }).waitFor({ timeout: 15_000 }).then(() => true, () => false);

  for (const status of [0, 429, 500, 503]) {
    fault(1, status);
    const once = await open(me.jar);
    check(`fails once (${status || "lost connection"}): Start`, once.status === 200 && (await start(once.page)) && left() === 0);
    await once.page.context().close();
    fault(1000, status);
    // The page alone, no browser: the app's own calls after it ask too.
    await fetch(`${BASE}/dashboard`, { headers: { cookie: header(me.jar) } }).then((response) => response.text());
    const asked = 1000 - left();
    const always = await open(me.jar);
    const shown = await broken(always.page);
    check(`fails always (${status || "lost connection"}): the failure screen, asked twice`, always.status === 200 && shown && asked === 2, `status ${always.status}, asked ${asked}x`);
    check("  nothing of the student's in the answer", !always.html.includes(me.email) && !always.html.includes(NAME));
    fault(0);
    await always.page.getByRole("button", { name: "Spróbuj ponownie" }).click();
    check("  its button opens Start once it works", await start(always.page));
    await always.page.context().close();
  }
  // The student's own profile, read next: the same two tries.
  fault(1, 503, "/rest/v1/profiles");
  check("the profile read fails once: Start", (await start((await open(me.jar)).page)) && left() === 0);
  fault(1000, 503, "/rest/v1/profiles");
  check("the profile read fails always: the failure screen", await broken((await open(me.jar)).page));
  await settle("pending");
  fault(1000, 503);
  const onboarding = await open(me.jar, "/dashboard/onboarding");
  check("the onboarding too, with none of its answers", (await broken(onboarding.page)) && !onboarding.html.includes(NAME) && !onboarding.html.includes(me.email));
  await settle("done");

  for (const always of [false, true]) {
    fault(always ? 1000 : 0, 503);
    const when = always ? " while it can't be asked" : "";
    check(`signed out${when}: 404`, (await open(new Map())).status === 404);
    const bad: Jar = new Map([...me.jar].map(([name, value]) => [name, `${value.slice(0, 40)}x${value.slice(41)}`]));
    check(`an invalid token${when}: 404`, (await open(bad)).status === 404);
  }
  fault(0);
  const gone = await student();
  const context = await browser.newContext({ baseURL: BASE });
  await context.addCookies([...gone.jar].map(([name, value]) => ({ name, value, url: BASE })));
  await db.auth.admin.deleteUser(gone.id);
  const page = await context.newPage();
  const hops: string[] = [];
  page.on("request", (request) => request.isNavigationRequest() && hops.push(new URL(request.url()).pathname));
  await page.goto("/dashboard").catch(() => {});
  await page.waitForTimeout(2_000);
  check("a deleted account: /auth/deleted", hops.includes("/auth/deleted"), hops.join(" > "));
} finally {
  fault(0);
  await browser.close();
  await removeStudents();
}
console.log(failed ? `${failed} failed` : "All checks passed");
process.exit(failed ? 1 : 0);
