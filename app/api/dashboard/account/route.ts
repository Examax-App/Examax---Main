import { dashboardOff, guard, notFound, overBudget } from "@/lib/dashboard/data/http";

/*
 * GET → the signed-in account as Settings shows it (E4): its address, an e-mail change waiting for confirmation,
 * whether it has a password, how it signs in, its passkeys. The same facts /welcome reads, from Main with the
 * visitor's own session (getUser, then passkey.list). Null for the dev tool student (no Main account: Settings keeps
 * its preview). Same-origin, rate limited, no-store.
 */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  // 300 a minute per IP before Main is asked (F3), then 30 per account.
  const busy = overBudget(request, "account:read", { perIp: 300 });
  if (busy) return busy;
  const noStore = { "cache-control": "private, no-store" };
  const { wantsDevStudent } = await import("@/lib/dashboard/data/account.server");
  if (await wantsDevStudent()) return Response.json(null, { headers: noStore });
  const { accountClient } = await import("@/lib/dashboard/data/accountClient.server");
  const supabase = await accountClient();
  const { data, error } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return error?.code === "user_not_found" ? Response.json({ code: "EX401", message: "account_deleted" }, { status: 401, headers: noStore }) : Response.json({}, { status: 404, headers: noStore });
  // Same-origin only once signed in: a signed-out request learns nothing, not even that this route exists (E4).
  const refused = guard(request, "account:read:user", { perIp: 300, perUser: 30 }, user.id);
  if (refused) return refused;
  const providers = [...new Set((user.identities ?? []).map((identity) => identity.provider))];
  const { data: rows } = await supabase.auth.passkey.list();
  const passkeys = (rows ?? []).map((passkey) => ({ id: passkey.id, name: passkey.friendly_name || "Klucz dostępu", createdAt: passkey.created_at, lastUsedAt: passkey.last_used_at ?? null }));
  const hasPassword = providers.includes("email") || user.app_metadata?.has_password === true;
  return Response.json(
    {
      email: user.email ?? "",
      pendingEmail: user.new_email ?? null,
      hasPassword,
      methods: [...(hasPassword ? ["email"] : []), ...providers.filter((provider) => provider === "google" || provider === "azure"), ...(passkeys.length ? ["passkey"] : [])],
      passkeys,
      soleIdentity: (user.identities ?? []).length <= 1,
    },
    { headers: noStore },
  );
}
