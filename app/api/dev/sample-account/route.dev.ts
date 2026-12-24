import { headers } from "next/headers";
import { clientIp, devOnly, fail, notFound, sameOrigin } from "@/lib/dashboard/data/http";
import { DEV_AS_COOKIE, DEV_STUDENT_COOKIE } from "@/lib/dashboard/data/account.server";
import { take } from "@/lib/rateLimit";

/*
 * The dev panel's sample account (brief D2, 9 Dec 2026; development and localhost only, absent from the production
 * build as a .dev.ts route).
 * POST   — opens it: `examax-dev-student=1` with `examax-dev-as=sample`, so the dashboard and the Stripe routes act for
 *          the sample account (account.server.ts `who()` puts it before the Main session). 204.
 * DELETE — closes it: both cookies cleared. 204.
 * Main's own cookies (sb-*) are never read or touched: a signed-in account is back as it was once the sample closes.
 * The cookies are readable by the page (not HttpOnly): session.ts and RailMenus.tsx check the first in the browser.
 */

const COOKIE = "Path=/; SameSite=Lax";

async function refused(request: Request) {
  if (devOnly()) return notFound();
  const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
  if (host !== "localhost" && host !== "127.0.0.1") return notFound();
  if (!sameOrigin(request)) return fail({ code: "EX403", message: "cross_origin" });
  if (!take([{ key: `dev:sample-account:${clientIp(request)}`, max: 20, windowMs: 60_000 }]).ok) return fail({ code: "EX429", message: "rate_limited" });
  return null;
}

function answer(cookies: string[]) {
  const response = new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

const cleared = (name: string) => `${name}=; ${COOKIE}; Max-Age=0`;

export async function POST(request: Request) {
  return (await refused(request)) ?? answer([`${DEV_STUDENT_COOKIE}=1; ${COOKIE}`, `${DEV_AS_COOKIE}=sample; ${COOKIE}`]);
}

export async function DELETE(request: Request) {
  return (await refused(request)) ?? answer([cleared(DEV_STUDENT_COOKIE), cleared(DEV_AS_COOKIE)]);
}
