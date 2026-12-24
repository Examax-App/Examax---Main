import type { SupabaseClient, User } from "@supabase/supabase-js";

/*
 * Disconnecting Google or Microsoft from an account that began there and set a password later (SIGN, 19 Dec 2026).
 * Supabase gives such an account no "email" identity, and refuses to unlink the only identity it counts, even though
 * the password works. Once the password has been proved here, on the server, the missing identity is added: an admin
 * update to the same address. The two clients are passed in: `admin` with the secret key, `visitor` without a session,
 * so nothing of the sign-in that proves the password reaches the browser.
 */

export type PasswordIdentityResult = { ok: true } | { ok: false; reason: "unconfirmed" | "email_change" | "password" | "failed"; error?: { code?: string; status?: number } };

export async function addPasswordIdentity({ user, password, captchaToken, admin, visitor }: { user: User; password: string; captchaToken?: string; admin: SupabaseClient; visitor: SupabaseClient }): Promise<PasswordIdentityResult> {
  if (!user.email || !user.email_confirmed_at) return { ok: false, reason: "unconfirmed" };
  // The admin update clears pending links, so an address change on its way must finish first.
  if (user.new_email) return { ok: false, reason: "email_change" };

  const proved = await visitor.auth.signInWithPassword({ email: user.email, password, options: { captchaToken } });
  if (proved.error) return proved.error.code === "invalid_credentials" ? { ok: false, reason: "password" } : { ok: false, reason: "failed", error: { code: proved.error.code, status: proved.error.status } };
  await visitor.auth.signOut({ scope: "local" });
  if (proved.data.user?.id !== user.id) return { ok: false, reason: "password" };

  if (user.identities?.some((identity) => identity.provider === "email")) return { ok: true };
  const { error } = await admin.auth.admin.updateUserById(user.id, { email: user.email, email_confirm: true });
  return error ? { ok: false, reason: "failed" } : { ok: true };
}
