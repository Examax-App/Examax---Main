"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { take } from "@/lib/rateLimit";
import { createClient as createSessionlessClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import { GENERIC_ERROR, authErrorMessage } from "@/lib/auth/errors";
import { addPasswordIdentity } from "@/lib/auth/passwordIdentity";
import { billingBeforeDeletion, endAfterDeletion } from "@/lib/billing/deletion.server";
import { billingDbEnabled } from "@/lib/billing/store.server";
import { removeStudentFiles } from "@/lib/storage/removeStudentFiles";

/*
 * The account actions that run on our server rather than in the browser:
 * signing out (so the cookies are cleared where they are set), and deleting
 * an account or keeping its password as a way in, which need the secret key. Everything else goes straight to
 * Supabase from the browser (see lib/supabase/client.ts for why).
 */

export async function signOut() {
  const supabase = await createClient();
  // "local": this browser only; other devices stay signed in until they expire.
  await supabase.auth.signOut({ scope: "local" });
  redirect("/");
}

/**
 * Records that the signed-in account now has a password — for accounts that
 * began with Google or Microsoft, which Supabase gives no "email" identity
 * when they set one. Stored in app_metadata, which only the server can
 * write, and read by /welcome to show "Zmień" instead of "Ustaw".
 */
export async function markPasswordSet() {
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    { data: claims },
  ] = await Promise.all([supabase.auth.getUser(), supabase.auth.getClaims()]);
  if (!user || user.app_metadata?.has_password === true) return;
  // Only a session opened from an e-mail link — the password-reset link that
  // just set the password (Supabase records reset and sign-in links alike as
  // "otp") — may set the flag; a password or OAuth session cannot. The flag
  // only decides whether /welcome offers "Zmień" or "Ustaw".
  const methods = ((claims?.claims?.amr as Array<{ method?: string }> | undefined) ?? []).map((entry) => entry.method);
  if (!methods.includes("otp")) return;
  await createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: { has_password: true } });
}

export type KeepPasswordResult = { ok: true } | { ok: false; field?: "password"; message: string };

/**
 * Before "Odłącz" on an account whose only identity is Google or Microsoft: proves the current password and gives the
 * account the "email" identity it lacks (lib/auth/passwordIdentity.ts), so the browser may then unlink the provider.
 * Whose account it is comes from the session; the password is always checked here, never taken as checked.
 */
export async function keepPasswordSignIn(input: { password: string; captchaToken: string }): Promise<KeepPasswordResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Twoja sesja wygasła. Zaloguj się ponownie." };
  if (typeof input?.password !== "string" || !input.password || typeof input.captchaToken !== "string") return { ok: false, field: "password", message: "Wpisz obecne hasło." };

  const limit = take([{ key: `keep-password:${user.id}`, max: 5, windowMs: 15 * 60_000 }]);
  if (!limit.ok) return { ok: false, message: "Za dużo prób. Odczekaj chwilę i spróbuj ponownie." };

  const { url, publishableKey } = supabaseEnv();
  const visitor = createSessionlessClient(url, publishableKey, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const result = await addPasswordIdentity({ user, password: input.password, captchaToken: input.captchaToken, admin: createAdminClient(), visitor });
  if (result.ok) return { ok: true };
  if (result.reason === "password") return { ok: false, field: "password", message: "Nieprawidłowe hasło." };
  if (result.reason === "unconfirmed") return { ok: false, message: "Najpierw potwierdź swój adres e-mail." };
  if (result.reason === "email_change") return { ok: false, message: "Najpierw dokończ zmianę adresu e-mail." };
  return { ok: false, message: authErrorMessage(result.error) };
}

export type DeleteAccountResult = { ok: true } | { ok: false; message: string };

/**
 * Deletes the signed-in user's account for good. Four gates, in order: a
 * valid session (checked against Supabase, not just the cookie), the address
 * typed back as confirmation, a per-user rate limit, and, with billing on, no
 * subscription that Stripe would charge again. If Stripe can't be asked, the
 * account stays. Rows that belong to the user reference auth.users with ON
 * DELETE CASCADE, so deleting the user removes them too.
 */
export async function deleteAccount(input: { confirmation: string }): Promise<DeleteAccountResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Twoja sesja wygasła. Zaloguj się ponownie." };

  if (!user.email || input.confirmation.trim().toLowerCase() !== user.email.toLowerCase()) {
    return { ok: false, message: "Wpisz swój adres e-mail, aby potwierdzić." };
  }

  const limit = take([{ key: `delete-account:${user.id}`, max: 5, windowMs: 15 * 60_000 }]);
  if (!limit.ok) return { ok: false, message: "Za dużo prób. Odczekaj chwilę i spróbuj ponownie." };

  let toEnd: string[] = [];
  if (billingDbEnabled()) {
    try {
      // Cancelled and only running to the end of the paid period: nothing more is charged, so it may go.
      const check = await billingBeforeDeletion({ id: user.id, email: user.email });
      if (check.block !== null) return { ok: false, message: check.block === "renews" ? "Najpierw zakończ subskrypcję, potem usuń konto." : "Płatność jest w toku. Spróbuj usunąć konto za chwilę." };
      toEnd = check.toEnd;
    } catch {
      console.error("[account] not deleted: the subscription check failed");
      return { ok: false, message: GENERIC_ERROR };
    }
  }

  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) return { ok: false, message: GENERIC_ERROR };
  // The database's rows go with the account; the photo and other files don't, so they are removed here.
  await removeStudentFiles(admin, user.id);
  await endAfterDeletion(toEnd);

  // The user is gone; drop this browser's now-useless session cookies.
  await supabase.auth.signOut({ scope: "local" });
  return { ok: true };
}
