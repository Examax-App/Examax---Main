import { expect, test } from "@playwright/test";
import { test as dashboardTest } from "./fixtures";
import { LINK_RETURN, finishRoundTrip, readRoundTrip, type RoundTrip, type SiteProvider } from "@/lib/auth/siteOAuthFlow";

/*
 * A2 (8 Dec 2026): sign-in and Settings › Połącz through our own /auth/google and /auth/microsoft. The callback's
 * decision runs here with the provider's token endpoint and Supabase mocked; nothing leaves the machine. The real
 * sign-in and link with the user's accounts are the user's walkthrough.
 */

const trip = (mode: RoundTrip["mode"]): RoundTrip => ({ state: "state-abc", verifier: "verifier-xyz", nonce: "nonce-raw", next: "/dashboard/enter", mode });

type Call = { method: "signInWithIdToken" | "linkIdentity"; provider: string; token: string; nonce: string };

/** A mocked token endpoint and Supabase, recording what the callback asked for. */
function harness({ token = "id-token" as string | null, error = null as { code?: string; message: string } | null } = {}) {
  const calls: Call[] = [];
  const exchanges: Array<{ code: string; verifier: string }> = [];
  const answer = (method: Call["method"]) => async (credentials: { provider: string; token: string; nonce: string }) => {
    calls.push({ method, ...credentials });
    return { error };
  };
  return {
    calls,
    exchanges,
    exchange: async (code: string, verifier: string) => {
      exchanges.push({ code, verifier });
      return token;
    },
    auth: async () => ({ signInWithIdToken: answer("signInWithIdToken"), linkIdentity: answer("linkIdentity") }),
    safeNext: (next: string | null) => next ?? "/dashboard/enter",
  };
}

const params = (values: Record<string, string>) => new URLSearchParams(values);

for (const provider of ["google", "microsoft"] as const satisfies readonly SiteProvider[]) {
  const supabaseProvider = provider === "google" ? "google" : "azure";

  test.describe(`${provider}: link mode`, () => {
    test("success: the code becomes the ID token, linked with the trip's nonce, back to Settings with ?linked", async () => {
      const mock = harness();
      const path = await finishRoundTrip({ provider, trip: trip("link"), params: params({ code: "code-1", state: "state-abc" }), ...mock });
      expect(path).toBe(`${LINK_RETURN}?linked=${supabaseProvider}`);
      expect(mock.exchanges).toEqual([{ code: "code-1", verifier: "verifier-xyz" }]);
      expect(mock.calls).toEqual([{ method: "linkIdentity", provider: supabaseProvider, token: "id-token", nonce: "nonce-raw" }]);
    });

    test("a state that doesn't match the cookie: no token asked for, back to Settings with one reason", async () => {
      const mock = harness();
      const path = await finishRoundTrip({ provider, trip: trip("link"), params: params({ code: "code-1", state: "someone-elses" }), ...mock });
      expect(path).toBe(`${LINK_RETURN}?link_error=failed&provider=${provider}`);
      expect(mock.exchanges).toEqual([]);
      expect(mock.calls).toEqual([]);
    });

    test("no session any more: Supabase refuses the link, back to Settings, never /login", async () => {
      const mock = harness({ error: { code: "session_not_found", message: "Auth session missing!" } });
      const path = await finishRoundTrip({ provider, trip: trip("link"), params: params({ code: "code-1", state: "state-abc" }), ...mock });
      expect(path).toBe(`${LINK_RETURN}?link_error=failed&provider=${provider}`);
    });

    test("the provider account is already on another Examax account: the 'taken' reason", async () => {
      const mock = harness({ error: { code: "identity_already_exists", message: "Identity is already linked to another user" } });
      const path = await finishRoundTrip({ provider, trip: trip("link"), params: params({ code: "code-1", state: "state-abc" }), ...mock });
      expect(path).toBe(`${LINK_RETURN}?link_error=taken&provider=${provider}`);
    });

    test("cancelled on the provider's screen: back to Settings quietly", async () => {
      const mock = harness();
      expect(await finishRoundTrip({ provider, trip: trip("link"), params: params({ error: "access_denied" }), ...mock })).toBe(LINK_RETURN);
    });

    test("the token exchange fails: back to Settings with one reason", async () => {
      const mock = harness({ token: null });
      expect(await finishRoundTrip({ provider, trip: trip("link"), params: params({ code: "code-1", state: "state-abc" }), ...mock })).toBe(`${LINK_RETURN}?link_error=failed&provider=${provider}`);
      expect(mock.calls).toEqual([]);
    });
  });

  test.describe(`${provider}: sign-in mode`, () => {
    test("success signs in with the ID token and goes to the trip's next", async () => {
      const mock = harness();
      expect(await finishRoundTrip({ provider, trip: trip("signin"), params: params({ code: "code-1", state: "state-abc" }), ...mock })).toBe("/dashboard/enter");
      expect(mock.calls).toEqual([{ method: "signInWithIdToken", provider: supabaseProvider, token: "id-token", nonce: "nonce-raw" }]);
    });

    test("a reused cookie (already cleared): no trip, so /login, and nothing is asked of the provider", async () => {
      const mock = harness();
      expect(await finishRoundTrip({ provider, trip: readRoundTrip(""), params: params({ code: "code-1", state: "state-abc" }), ...mock })).toBe("/login?error=oauth");
      expect(mock.exchanges).toEqual([]);
    });
  });
}

test("the mode comes only from the cookie: a trip without one is refused", () => {
  expect(readRoundTrip(JSON.stringify({ state: "s", verifier: "v", nonce: "n", next: "/" }))).toBeNull();
  expect(readRoundTrip(JSON.stringify({ ...trip("link") }))?.mode).toBe("link");
  expect(readRoundTrip("not json")).toBeNull();
});

/* Against the dev server: the routes' own answers, with no provider involved. */
test.describe("the routes", () => {
  test.skip(Boolean(process.env.E2E_BASE_URL), "local dev server only");

  for (const provider of ["google", "microsoft"] as const) {
    test(`${provider} callback with no round-trip cookie lands on /login`, async ({ request }) => {
      const response = await request.get(`/auth/${provider}/callback?code=x&state=y`, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(new URL(response.headers().location!, "http://localhost").pathname + new URL(response.headers().location!, "http://localhost").search).toBe("/login?error=oauth");
    });

    test(`${provider} link signed out never reaches the provider`, async ({ request }) => {
      const response = await request.get(`/auth/${provider}?mode=link`, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      const location = new URL(response.headers().location!, "http://localhost");
      expect(location.hostname).toBe("localhost");
      expect(location.pathname).toBe(LINK_RETURN);
    });
  }
});

/* Settings › Bezpieczeństwo after an unfinished link: one calm line under the accounts, from the address. */
dashboardTest.describe("the line in Settings", () => {
  dashboardTest.skip(Boolean(process.env.E2E_BASE_URL), "/dashboard only runs on the local dev server");
  dashboardTest.beforeEach(async ({ page }) => {
    // A student past the onboarding, so Settings opens.
    await page.addInitScript(() => window.localStorage.setItem("examax:dashboard:v1", JSON.stringify({ onboarding: "done", tour: "done", passkeyPrompt: "done", plan: "free", planKnown: true })));
  });

  for (const [reason, provider, line] of [
    ["taken", "google", "To konto Google jest już połączone z innym kontem Examax."],
    ["failed", "microsoft", "Nie udało się połączyć konta Microsoft."],
    ["unavailable", "google", "Łączenie kont jest teraz niedostępne."],
  ] as const) {
    dashboardTest(`?link_error=${reason}&provider=${provider} shows "${line}"`, async ({ page }) => {
      await page.goto(`${LINK_RETURN}?link_error=${reason}&provider=${provider}`);
      await expect(page.locator("p[role=alert]")).toHaveText(line, { timeout: 30_000 });
    });
  }

  dashboardTest("no reason in the address: no line", async ({ page }) => {
    await page.goto(LINK_RETURN);
    await expect(page.getByText("Połączone konta")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("p[role=alert]")).toHaveCount(0);
  });
});
