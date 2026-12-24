import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests. `pnpm test` reuses a dev server already running on :3000,
 * or starts one. Set E2E_BASE_URL to test somewhere else (another local port,
 * a Vercel preview); Playwright then starts nothing.
 *
 * The tests run against `next dev`, not a production build, because /dashboard
 * only exists in development (app/dashboard/layout.tsx).
 */
const externalBaseURL = process.env.E2E_BASE_URL;
const baseURL = externalBaseURL ?? "http://localhost:3000";
const isCI = Boolean(process.env.CI);
const apiTests = /api\.spec\.ts$/;
/* The write-through to examax-dev (sync.spec): one dev student for every browser, so it runs on its own (below). */
const syncTests = /sync\.spec\.ts$/;
const BROWSERS = ["chromium", "firefox", "webkit", "mobile-chrome", "mobile-safari"];

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  /* `next dev` compiles each route on its first visit, and the Mac has 16 GB: two workers at most. */
  workers: 2,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: isCI ? [["github"], ["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL,
    locale: "pl-PL",
    timezoneId: "Europe/Warsaw",
    navigationTimeout: 45_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    /* HTTP-only checks: no browser involved, so they run once. */
    { name: "api", testMatch: apiTests },
    { name: "chromium", testIgnore: [apiTests, syncTests], use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", testIgnore: [apiTests, syncTests], use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testIgnore: [apiTests, syncTests], use: { ...devices["Desktop Safari"] } },
    { name: "mobile-chrome", testIgnore: [apiTests, syncTests], use: { ...devices["Pixel 7"] } },
    { name: "mobile-safari", testIgnore: [apiTests, syncTests], use: { ...devices["iPhone 15"] } },
    /*
     * The dev student's rows on examax-dev, written for real: once, in Chromium, after every browser project has
     * finished, so no other test reads the same student's routes meanwhile (run together, the dev routes stalled and
     * both sides timed out, 25 Nov 2026). The spec itself is serial. If a browser project fails, this one is skipped.
     */
    { name: "sync", testMatch: syncTests, dependencies: BROWSERS, fullyParallel: false, use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: externalBaseURL
    ? undefined
    : {
        command: "pnpm dev --port 3000",
        // The tests compile what they open; the dashboard warm-up (scripts/dev/run.mjs) would only compete with them.
        env: { EXAMAX_NO_WARM: "1" },
        url: baseURL,
        reuseExistingServer: !isCI,
        timeout: 180_000,
      },
});
