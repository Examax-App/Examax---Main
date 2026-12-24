import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { dashboardOff, guard, json, notFound, overBudget } from "@/lib/dashboard/data/http";

/*
 * GET → { userId }: who the dashboard acts for right now (E4). The tab's watcher (lib/dashboard/session.ts) asks it
 * when the tab comes back into view: a 401 `account_deleted` (the account is gone on Main) or `not_signed_in` (the
 * session expired or was ended in another tab) sends the tab on. Main is asked with getUser, so a deleted account is
 * seen even while its token is still valid. Same-origin; development only. The id is the caller's own.
 */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  // A per-IP budget before Main is asked anything (F3): the watcher asks on focus and visibility only, so 300 a minute
  // is never met by a student; then 60 a minute per student once known.
  const busy = overBudget(request, "session:ip", { perIp: 300 });
  if (busy) return busy;
  const { wantsDevStudent, studentDb } = await import("@/lib/dashboard/data/account.server");
  const noStore = { "cache-control": "no-store" };
  const student = await wantsDevStudent();
  if (student) return guard(request, "session", { perIp: 300, perUser: 60 }, student) ?? json({ userId: (await studentDb()).userId });
  const { accountClient } = await import("@/lib/dashboard/data/accountClient.server");
  const { data, error } = await (await accountClient()).auth.getUser();
  if (!data.user) {
    if (error?.code === "user_not_found") return Response.json({ code: "EX401", message: "account_deleted" }, { status: 401, headers: noStore });
    // Main didn't answer (network, 5xx): not a sign-out. The tab stays; a valid session is never sent to /login (F0).
    if (error && (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500)) return Response.json({}, { status: 503, headers: noStore });
    return Response.json({}, { status: 404, headers: noStore });
  }
  // Same-origin only once signed in: a signed-out request learns nothing, not even that this route exists (E4).
  const refused = guard(request, "session", { perIp: 300, perUser: 60 }, data.user.id);
  if (refused) return refused;
  return Response.json({ userId: data.user.id }, { headers: noStore });
}
