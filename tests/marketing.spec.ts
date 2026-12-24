import { expect, test } from "./fixtures";

const PUBLIC_ROUTES = [
  "/",
  "/pricing",
  "/training",
  "/roadmap",
  "/progress",
  "/simulation",
  "/agents",
  "/math",
  "/polish",
  "/english",
  "/about",
  "/enterprise",
  "/contact",
  "/updates",
  "/legal/privacy",
];

for (const route of PUBLIC_ROUTES) {
  test(`${route} renders`, async ({ page, request }) => {
    /* The server reads this route from Sanity, so a brief network failure must not fail the test; an outage still does. */
    if (route === "/updates") {
      await expect(async () => expect((await request.get(route)).status()).toBe(200)).toPass({ timeout: 45_000, intervals: [2_000, 5_000] });
    }
    const response = await page.goto(route);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveTitle(/Examax/);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  });
}

test("an unknown route shows the 404 page", async ({ page }) => {
  const response = await page.goto("/this-route-does-not-exist");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "404" })).toBeVisible();
});

test("/privacy redirects to the legal page", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page).toHaveURL(/\/legal\/privacy$/);
});

test("the navigation reaches the pricing page", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) await page.locator("header").getByRole("button").last().click();
  await page.getByRole("link", { name: "Cennik", exact: true }).first().click();
  await expect(page).toHaveURL(/\/pricing$/);
});
