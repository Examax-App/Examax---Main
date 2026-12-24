import { NextResponse, type NextRequest } from "next/server";
import { clientIp, dashboardOff, notFound } from "@/lib/dashboard/data/http";
import { takeLasting } from "@/lib/lastingLimit.server";

/*
 * GET /t/<code> — a shared training (SHARE-LINK, 23 Dec 2026). It only decides where to go; nothing is started or
 * counted. Signed in: "Nowy trening" with these settings. Signed out, or the onboarding not finished: the code waits in
 * an httpOnly cookie, which /dashboard/enter reads once the student is in. A code that opens nothing: /t, one line.
 * The address never carries a destination, and every place this sends to is written here.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  if (dashboardOff()) return notFound();
  const to = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), { status: 307, headers: { "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } });
  const { code } = await params;
  const { who, callerKey, accountEntry } = await import("@/lib/dashboard/data/account.server");
  const target = await who();
  const user = callerKey(target);
  // Every opening counts, unknown codes too: guessing is stopped long before 65 random bits would be.
  const allowed = (await takeLasting([{ key: `share:open:ip:${clientIp(request)}`, max: 60, windowMs: 60_000 }, ...(user ? [{ key: `share:open:user:${user}`, max: 30, windowMs: 60_000 }] : [])])).ok;
  const { isShareCode, openShare, SHARE_COOKIE, shareCookie } = await import("@/lib/dashboard/data/shares.server");
  if (!allowed || !isShareCode(code)) return to("/t");
  let settings: string | null = null;
  try {
    settings = await openShare(code);
  } catch (error) {
    console.error(`[share] open failed ${(error as { code?: string }).code ?? ""}`);
  }
  if (!settings) return to("/t");

  // The dev tool student has no server-held onboarding (null): its browser keeps the link itself, as older links do.
  if (target && (await accountEntry()) !== "pending") return to(`/dashboard/training/new?t=${settings}`);
  const response = to(target ? "/dashboard/onboarding" : "/login");
  response.cookies.set(SHARE_COOKIE, code, shareCookie);
  return response;
}
