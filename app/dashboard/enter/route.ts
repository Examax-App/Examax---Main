import { notFound } from "next/navigation";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/auth/redirect";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";

/*
 * GET /dashboard/enter — where a finished sign-in lands in development (AFTER_SIGN_IN, E4). A route handler, not a page:
 * nothing is painted for it, so the sign-in page's own pending button stays until the destination is decided here on
 * the server. A pending account goes to the onboarding (always); a finished one to `?next=` (a /dashboard path, through
 * safeNext) or Start. A shared training opened before signing in (/t/<code>) comes first: its code waits in a cookie,
 * read here once the account is finished. Signed out: the site's 404.
 * `?notice=verified` and `?notice=email-change` go on to that page, which says it once (DashboardShell).
 */
/** Recent entries per account (F0): a third within 10 s is a loop, answered with the failure screen instead of a redirect. */
const hits = new Map<string, number[]>();
const LOOP_WINDOW_MS = 10_000;
const LOOP_LIMIT = 2;

export async function GET(request: NextRequest) {
  if (!DASHBOARD_ENABLED) notFound();
  const { who, accountEntry, callerKey } = await import("@/lib/dashboard/data/account.server");
  let notice: string | null = null;
  const to = (path: string) => {
    const url = new URL(path, request.nextUrl.origin);
    if (notice) url.searchParams.set("notice", notice);
    return NextResponse.redirect(url, { status: 307, headers: { "cache-control": "no-store" } });
  };
  // Signed out: the site's 404, like any address that never existed.
  const target = await who();
  if (!target) notFound();
  const asked = request.nextUrl.searchParams.get("notice");
  if (asked === "verified") notice = asked;
  else if (asked === "email-change") {
    // One address confirmed and the other still to come, or the change is done: the account itself says which.
    const { accountClient } = await import("@/lib/dashboard/data/accountClient.server");
    const { data } = await (await accountClient()).auth.getUser();
    if (data.user) notice = data.user.new_email ? "email-change-pending" : asked;
  }
  const key = callerKey(target)!;
  const now = Date.now();
  // "Spróbuj ponownie" on the failure screen comes back with ?retry=1: the count starts again.
  const recent = request.nextUrl.searchParams.has("retry") ? [] : (hits.get(key) ?? []).filter((at) => now - at < LOOP_WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  const entry = await accountEntry();
  if (recent.length > LOOP_LIMIT || entry === "failed") {
    // Never back to /login with a valid session: Start shows "Nie udało się wczytać konta." (the layout reads the cookie).
    const response = to("/dashboard");
    response.cookies.set("examax-entry-failed", "1", { httpOnly: true, sameSite: "lax", path: "/dashboard", maxAge: 10 });
    return response;
  }
  if (entry === "pending") {
    const response = to("/dashboard/onboarding");
    response.cookies.delete({ name: "examax-entry-failed", path: "/dashboard" });
    return response;
  }
  const { isShareCode, SHARE_COOKIE, shareCookie } = await import("@/lib/dashboard/data/shares.server");
  const shared = request.cookies.get(SHARE_COOKIE)?.value;
  if (shared !== undefined) {
    const response = to(isShareCode(shared) ? `/t/${shared}` : "/dashboard");
    response.cookies.delete({ name: SHARE_COOKIE, path: shareCookie.path });
    response.cookies.delete({ name: "examax-entry-failed", path: "/dashboard" });
    return response;
  }
  const next = safeNext(request.nextUrl.searchParams.get("next"), "/dashboard");
  const response = to(next.startsWith("/dashboard") && !next.startsWith("/dashboard/enter") ? next : "/dashboard");
  response.cookies.delete({ name: "examax-entry-failed", path: "/dashboard" });
  return response;
}
