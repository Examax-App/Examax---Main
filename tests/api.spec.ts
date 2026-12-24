import { expect, test } from "@playwright/test";

/* /api/contact sends real e-mail, so only requests it refuses before sending belong here. */
test.describe("/api/contact", () => {
  test("refuses a POST from another site", async ({ request }) => {
    const response = await request.post("/api/contact", { headers: { origin: "https://example.com" } });
    expect(response.status()).toBe(403);
  });

  test("does not answer GET", async ({ request }) => {
    const response = await request.get("/api/contact");
    expect(response.status()).toBe(405);
  });
});

test("pages send the security headers", async ({ request }) => {
  const response = await request.get("/");
  const headers = response.headers();
  expect(response.status()).toBe(200);
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
});

test("robots.txt and the sitemap are served", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap:");

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("<urlset");
});
