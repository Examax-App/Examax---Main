import { API_ERROR_STATUS, type ApiError } from "@/lib/dashboard/data/contract";
import { DASHBOARD_ENABLED } from "@/lib/dashboard/enabled";
import { take, type Limit } from "@/lib/rateLimit";

/*
 * The dashboard routes' shared edges (app/api/dashboard/*): with the dashboard
 * off they answer 404 before anything is read, as /dashboard does; bodies are
 * capped before they are parsed; every refusal is an `ApiError` with its status. Nothing here is
 * cached.
 */

const MAX_BODY = 16 * 1024;
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

/** A dashboard route's first check: the dashboard isn't part of this build (lib/dashboard/enabled.ts). */
export const dashboardOff = () => !DASHBOARD_ENABLED;
/** A dev tool's first check (/api/dev, account/forget): never in a production build, whatever the switch says. */
export const devOnly = () => process.env.NODE_ENV === "production";
export const notFound = () => new Response("Not found", { status: 404, headers: HEADERS });

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: HEADERS });
export const fail = (error: ApiError) => json(error, API_ERROR_STATUS[error.code]);

/**
 * The body's bytes, or null as soon as they pass `max` bytes (F3): the stream is read chunk by chunk and cancelled at
 * the cap, so a chunked body with no Content-Length is never held whole first.
 */
export async function readCapped(request: Request, max: number): Promise<Uint8Array | null> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return bytes;
}

/** The request's JSON body, or an `ApiError`: not JSON (EX422), or over 16 KB in bytes (EX413), declared or streamed. */
export async function readBody(request: Request): Promise<{ ok: true; value: unknown } | { ok: false; error: ApiError }> {
  if (!request.headers.get("content-type")?.includes("application/json")) return { ok: false, error: { code: "EX422", message: "Send JSON." } };
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY) return { ok: false, error: { code: "EX413", message: "Body over 16 KB." } };
  const bytes = await readCapped(request, MAX_BODY);
  if (!bytes) return { ok: false, error: { code: "EX413", message: "Body over 16 KB." } };
  try {
    return { ok: true, value: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) };
  } catch {
    return { ok: false, error: { code: "EX422", message: "Body is not valid JSON." } };
  }
}

/**
 * The request came from the app's own pages: its Origin is this host, or (a GET, which browsers send without an Origin)
 * the browser marks it same-origin. A request with neither (curl, another site) is refused.
 */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin && request.method === "GET") return request.headers.get("sec-fetch-site") === "same-origin";
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return !!origin && !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** The caller's address, for per-IP rate limits. */
export const clientIp = (request: Request) => request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";

/**
 * A route's budget (F3): requests per window from one IP and, once the caller is known, from one student. Counted for
 * every server in admit() (lib/lastingLimit.server.ts); before the caller is known, in this instance's memory.
 */
export type Budget = { perIp: number; perUser?: number; windowMs?: number };

/** The counters one request takes from. */
export function limitsOf(request: Request, route: string, { perIp, perUser, windowMs = 60_000 }: Budget, user?: string | null): Limit[] {
  const limits: Limit[] = [{ key: `${route}:ip:${clientIp(request)}`, max: perIp, windowMs }];
  if (user && perUser) limits.push({ key: `${route}:user:${user}`, max: perUser, windowMs });
  return limits;
}

export const rateLimited = (retryAfter: number) => Response.json({ code: "EX429", message: "rate_limited" } satisfies ApiError, { status: 429, headers: { ...HEADERS, "retry-after": String(retryAfter) } });

/** The budget's verdict: null to go on, or the EX429 with Retry-After. `user` is the caller's key ("dev" or the account id). */
export function overBudget(request: Request, route: string, budget: Budget, user?: string | null) {
  const verdict = take(limitsOf(request, route, budget, user));
  return verdict.ok ? null : rateLimited(verdict.retryAfter);
}

/** Same-origin, then the budget (F3): a route's checks once the caller is known to be signed in. */
export function guard(request: Request, route: string, budget: Budget, user?: string | null) {
  if (!sameOrigin(request)) return fail({ code: "EX403", message: "cross_origin" });
  return overBudget(request, route, budget, user);
}
