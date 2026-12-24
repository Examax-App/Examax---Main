import { expect, test } from "./fixtures";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

/*
 * POL 7 (16 Dec 2026): a pending account that types /dashboard gets one arrival. The shell's arrival screen paints
 * while the layout streams; the page's redirect then lands and the onboarding's own screen (onboarding/loading.tsx)
 * takes over. That second screen must continue the first one's animation, not hide for 200 ms and stack the mark again
 * (components/dashboard/EntryScreen.tsx). Each screen's animation start on the document timeline is recorded: one
 * arrival means they all share the first one's.
 *
 * The sweep student (`examax-dev-as=sweep`), its onboarding set to pending for the test and put back afterwards.
 */

test.skip(!sweepStudentEnv() || Boolean(process.env.E2E_BASE_URL), "the sweep student on the local dev server");
const db = () => devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;
let sweepId = "";
let before: string | null = null;

test.beforeAll(async () => {
  const { data } = await db().auth.admin.listUsers({ perPage: 1000 });
  sweepId = data.users.find((user) => user.email === sweepStudentEnv()!.email)!.id;
  before = ((await db().from("profiles").select("onboarding_state").eq("id", sweepId).single()).data as { onboarding_state: string }).onboarding_state;
  await db().from("profiles").update({ onboarding_state: "pending" }).eq("id", sweepId);
});

test.afterAll(async () => {
  if (sweepId && before) await db().from("profiles").update({ onboarding_state: before }).eq("id", sweepId);
});

test("a pending account typing /dashboard sees one arrival, then the onboarding", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "timeline timing checked once");
  await page.context().addCookies([{ name: "examax-dev-as", value: "sweep", url: "http://localhost:3000" }]);
  await page.addInitScript(() => {
    const starts: number[] = [];
    (window as unknown as { __arrivals: number[] }).__arrivals = starts;
    const record = (screen: Element) =>
      requestAnimationFrame(() => {
        const animation = screen.querySelector("path")?.getAnimations()[0];
        // Where the animation stands: its start on the timeline plus its delay (a continued screen's delay is negative).
        if (animation?.currentTime != null) starts.push(Number(document.timeline.currentTime) - Number(animation.currentTime) + Number(animation.effect?.getTiming().delay ?? 0));
      });
    new MutationObserver((records) => {
      for (const { addedNodes } of records)
        for (const node of addedNodes) {
          if (!(node instanceof Element)) continue;
          if (node.matches(".entry-screen")) record(node);
          node.querySelectorAll(".entry-screen").forEach(record);
        }
    }).observe(document, { childList: true, subtree: true });
  });

  await page.goto("/dashboard");
  await page.waitForURL(/\/dashboard\/onboarding/, { timeout: 60_000 });
  await expect(page.getByRole("status", { name: "Wczytywanie" })).toHaveCount(0, { timeout: 60_000 });

  const starts = await page.evaluate(() => (window as unknown as { __arrivals: number[] }).__arrivals);
  expect(starts.length).toBeGreaterThan(0);
  // Every screen shown continues the first one's animation (a replay would start hundreds of ms later).
  expect(Math.max(...starts) - Math.min(...starts)).toBeLessThan(120);
});
