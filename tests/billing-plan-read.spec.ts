import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";

/*
 * Subskrypcja when the plan read fails (nit 2, 7 Dec 2026): the plan has one reader, /me?parts=ai (E5). A failed read with
 * no plan known shows the quiet error line in the skeleton's place, never a default Free; "Spróbuj ponownie" reads again
 * and the server's plan follows. /dashboard only runs on the local dev server.
 */
test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const PLAN_READ = "**/api/dashboard/me?parts=ai";

test("a failed plan read shows the error line, and Spróbuj ponownie brings the server's plan", async ({ page }) => {
  // A student past the onboarding whose plan isn't known yet in this browser.
  await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done" })));
  let failing = true;
  // Registered after the fixture's own mock, so it answers first. The second answer is the server's plan, mocked: one
  // shared dev student can't hold a plan for every test (fixtures.ts), and it may have no user_plans row at all.
  await page.route(PLAN_READ, (route) => (failing ? route.fulfill({ status: 500, json: { error: "x" } }) : route.fulfill({ json: { plan: "pro", ai: null } })));

  await page.goto("/dashboard/settings/billing");
  const retry = page.getByRole("button", { name: "Spróbuj ponownie" });
  await expect(page.getByRole("alert").filter({ hasText: "Nie udało się wczytać." })).toBeVisible({ timeout: 30_000 });
  await expect(retry).toHaveCount(1);
  // Never a default plan in place of the real one.
  await expect(page.getByRole("heading", { name: /^Plan / })).toHaveCount(0);

  failing = false;
  await retry.click();
  await expect(page.getByRole("heading", { name: "Plan Pro" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Nie udało się wczytać.")).toHaveCount(0);
});
