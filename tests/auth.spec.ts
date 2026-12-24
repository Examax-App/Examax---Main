import { expect, test } from "./fixtures";

/* These only render the forms. Nothing is submitted, so Supabase and Turnstile are never called. */
for (const route of ["/login", "/signup"]) {
  test(`${route} shows the e-mail field`, async ({ page }) => {
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page.locator('input[type="email"]')).toBeVisible();
  });
}
