import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";
import { failedOnTheWay, hasSessionCookie, noConnection } from "@/lib/dashboard/noConnection";
import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { updateSession } from "@/lib/supabase/proxy";
import { hasSupabaseEnv, sessionCookieOptions, supabaseEnv } from "@/lib/supabase/env";
import { providerErrorReason } from "@/lib/auth/redirect";

/**
 * How long /dashboard waits for the sign-in service in development, where Supabase's own client would try a refresh again
 * for about 30 seconds. Never in production: an answer that left before a slow refresh ended would go without the new
 * session, and the browser would keep a used refresh token.
 */
const ANSWER_WITHIN = 5000;

/**
 * Runs before the account pages only (and /dashboard, an account page in
 * development; in production it only refreshes the session there, as
 * /dashboard is notFound until the Main rollout): it refreshes the Supabase session and
 * sends visitors to the right side of the sign-in wall (lib/supabase/proxy.ts).
 * The marketing site never reads a session, so it stays static and untouched.
 *
 * The homepage is matched for the cases where Supabase falls back to the
 * Site URL: a return address not on its Redirect URLs list arrives with the
 * OAuth `?code=`, which is passed on to /auth/callback; a sign-in that took
 * longer than Supabase allows (its state lasts about five minutes) arrives
 * with `?error=`, which goes to /login with a message. Any other visit to
 * "/" goes straight through.
 */
export async function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (pathname === "/") {
    if (searchParams.has("code")) {
      const callback = request.nextUrl.clone();
      callback.pathname = "/auth/callback";
      return NextResponse.redirect(callback);
    }
    if (searchParams.has("error") && searchParams.has("error_description")) {
      const reason = providerErrorReason(searchParams.get("error"), searchParams.get("error_code"), searchParams.get("error_description") ?? "");
      return NextResponse.redirect(new URL(`/login?error=${reason}`, request.nextUrl.origin));
    }
    return NextResponse.next();
  }

  // A browser holding a session gets the calm "no connection" page when the check fails on its way (27 Dec 2026): that
  // says nothing about the session, which stays as it is. Everything else goes as before.
  if (DASHBOARD_ENABLED && pathname.startsWith("/dashboard") && hasSessionCookie(request)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (process.env.NODE_ENV !== "development") return await check(request);
      const tooLate = new Promise<NextResponse>((resolve) => (timer = setTimeout(() => resolve(noConnection(request)), ANSWER_WITHIN)));
      return await Promise.race([check(request), tooLate]);
    } catch (error) {
      if (failedOnTheWay(error)) return noConnection(request);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
  return check(request);
}

async function check(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const response = await updateSession(request);
  // Where the dashboard is on (E4): /dashboard without a session is the site's own 404, as an address that never existed. Nothing of
  // the dashboard streams (its loading screens render alongside its layout, so the layout alone can't hide them). The
  // dev tool student's cookie counts in development on localhost only. Switched off, /dashboard is notFound anyway.
  if (DASHBOARD_ENABLED && pathname.startsWith("/dashboard") && !response.headers.has("location")) {
    const host = request.nextUrl.hostname;
    const devStudent = process.env.NODE_ENV === "development" && (host === "localhost" || host === "127.0.0.1") && request.cookies.get("examax-dev-student")?.value === "1";
    const session = devStudent ? "valid" : await signedIn(request);
    if (session === "unknown" && hasSessionCookie(request)) {
      const screen = noConnection(request);
      // A session refreshed a moment ago must still reach the browser.
      for (const cookie of response.cookies.getAll()) screen.cookies.set(cookie);
      return screen;
    }
    if (session !== "valid") return NextResponse.rewrite(new URL("/_dashboard-not-found", request.url));
  }
  return response;
}

/** The request's session, read after updateSession refreshed it onto the request's cookies; `unknown`: the question failed on its way. */
async function signedIn(request: NextRequest): Promise<"valid" | "none" | "unknown"> {
  if (!hasSupabaseEnv) return "none";
  const { url, publishableKey } = supabaseEnv();
  const supabase = createServerClient(url, publishableKey, { cookieOptions: sessionCookieOptions, cookies: { getAll: () => request.cookies.getAll(), setAll: () => {} } });
  const { data, error } = await supabase.auth.getClaims();
  return data?.claims ? "valid" : failedOnTheWay(error) ? "unknown" : "none";
}

export const config = {
  matcher: ["/", "/welcome/:path*", "/reset-password/:path*", "/login/:path*", "/signup/:path*", "/verify/:path*", "/auth/:path*", "/dashboard/:path*"],
};
