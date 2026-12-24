import { randomBytes } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { devClient, devStudentEnv } from "@/scripts/cke/env";
import { addPasswordIdentity } from "@/lib/auth/passwordIdentity";
import { expect, test } from "./fixtures";

/**
 * SIGN (19 Dec 2026): "Odłącz" on an account that began with Google and set a password later. The server's half runs on
 * examax-dev with a throwaway user (deleted at the end); the dialog runs on a mocked account, and nothing is sent.
 * A real unlink needs a real Google account and manual linking: on the launch list.
 */

test.skip(({ browserName, isMobile }) => browserName !== "chromium" || isMobile, "one browser is enough");

test("the password is proved on the server before the email identity is added", async () => {
  test.skip(!devStudentEnv(), "examax-dev's keys");
  const { url, publishableKey } = devStudentEnv()!;
  const admin = devClient() as unknown as SupabaseClient;
  const visitor = () => createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const email = `sign-probe-${randomBytes(5).toString("hex")}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const id = data.user.id;
  try {
    const user = (await admin.auth.admin.getUserById(id)).data.user!;
    // What the action sees on such an account: Google's identity alone. The update is watched, and really made.
    const google = { ...user, identities: user.identities!.map((identity) => ({ ...identity, provider: "google" })) };
    const updates: unknown[] = [];
    const watched = { auth: { admin: { updateUserById: (...args: Parameters<typeof admin.auth.admin.updateUserById>) => (updates.push(args), admin.auth.admin.updateUserById(...args)) } } } as unknown as SupabaseClient;

    expect(await addPasswordIdentity({ user: google, password: "Zle-haslo-1", admin: watched, visitor: visitor() })).toEqual({ ok: false, reason: "password" });
    expect(await addPasswordIdentity({ user: { ...google, new_email: "nowy@example.com" }, password, admin: watched, visitor: visitor() })).toEqual({ ok: false, reason: "email_change" });
    expect(await addPasswordIdentity({ user: { ...google, email_confirmed_at: undefined }, password, admin: watched, visitor: visitor() })).toEqual({ ok: false, reason: "unconfirmed" });
    expect(updates).toEqual([]);

    expect(await addPasswordIdentity({ user: google, password, admin: watched, visitor: visitor() })).toEqual({ ok: true });
    expect(updates).toEqual([[id, { email, email_confirm: true }]]);
    // Whatever the unlink does next, the account has the password as a way in.
    const after = (await admin.auth.admin.getUserById(id)).data.user!;
    expect(after.identities!.map((identity) => identity.provider)).toContain("email");
    expect((await visitor().auth.signInWithPassword({ email, password })).error).toBeNull();
  } finally {
    await admin.auth.admin.deleteUser(id);
  }
});

const ACCOUNT = { email: "ala@example.com", pendingEmail: null, hasPassword: true, methods: ["email", "google"], passkeys: [{ id: "p1", name: "Touch ID · Mac", createdAt: "2026-12-01T10:00:00Z", lastUsedAt: null }], soleIdentity: true };

test("one identity and a password: “Odłącz” asks for the password; without a password it stays off", async ({ page }) => {
  let account: object = ACCOUNT;
  await page.route("**/api/dashboard/account", (route) => route.fulfill({ json: account }));
  // Nothing leaves for the account's project or for the server action.
  const sent: string[] = [];
  await page.route(/supabase\.co\/auth/, (route) => (sent.push(route.request().url()), route.abort()));
  await page.route("**/dashboard/settings/security", (route) => (route.request().method() === "POST" ? (sent.push("action"), route.abort()) : route.fallback()));
  // Past the onboarding, as the other dashboard specs do it.
  await page.goto("/dashboard/onboarding");
  const pill = page.getByTitle("Dane podglądu panelu (tylko localhost)");
  if (!(await pill.waitFor({ timeout: 10_000 }).then(() => true, () => false))) await page.keyboard.press("Alt+Shift+D");
  await pill.click();
  await page.getByRole("button", { name: "Wczytaj przykładową historię" }).click();
  await page.waitForURL(/\/dashboard$/);
  await page.waitForTimeout(400);
  await page.goto("/dashboard/settings/security");
  const button = page.getByRole("button", { name: "Odłącz Google" });
  await expect(button).toBeEnabled({ timeout: 20_000 });
  const remove = page.getByRole("button", { name: "Usuń klucz Touch ID · Mac" });
  await expect(remove).toBeVisible();
  const shots = process.env.AI_SHOTS;
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((value) => (document.documentElement.dataset.dashboardTheme = value), theme);
    await page.waitForTimeout(400);
    if (shots) await page.screenshot({ path: `${shots}/sign-page-${theme}.png`, fullPage: true });
    await button.click();
    const dialog = page.getByRole("dialog", { name: "Odłącz konto Google" });
    await expect(dialog.getByLabel("Obecne hasło", { exact: true })).toBeFocused();
    await dialog.getByRole("button", { name: "Odłącz" }).click();
    await expect(dialog.getByText("Wpisz obecne hasło.")).toBeVisible();
    await page.waitForTimeout(400);
    if (shots) await page.screenshot({ path: `${shots}/sign-dialog-${theme}.png` });
    await dialog.getByRole("button", { name: "Anuluj" }).click();
    await expect(dialog).toHaveCount(0);
  }
  expect(sent.filter((entry) => entry === "action" || entry.includes("identities"))).toEqual([]);

  account = { ...ACCOUNT, hasPassword: false, methods: ["google", "passkey"] };
  await page.reload();
  await expect(button).toBeDisabled({ timeout: 20_000 });
  await expect(button).toHaveAttribute("title", "To jedyny sposób logowania na to konto.");
});
