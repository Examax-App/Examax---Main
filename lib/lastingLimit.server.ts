import "server-only";

import { createHmac } from "node:crypto";
import { errorLabel } from "@/lib/errorLabel";
import { take, type Limit } from "@/lib/rateLimit";

/*
 * Request limits that hold on every server (BE2 step 5; 20261224120000_lasting_limits, take_request): what costs money
 * or can be abused. This process's own counter comes first, so a burst is stopped without asking the database.
 */

/** `unread`: the shared counter couldn't be asked. The tutor and checkout then refuse; everything else goes on. */
export type LastingVerdict = { ok: true; unread?: true } | { ok: false; retryAfter: number };

const WAIT_MS = 2000;

/**
 * An address or account id is never stored: its key is an HMAC with a secret only the server has (a bare hash of an IPv4
 * address could be found by trying them all). A changed secret only starts the windows afresh.
 */
function hidden(key: string) {
  const secret = process.env.SUPABASE_SECRET_KEY || (process.env.NODE_ENV === "production" ? "" : "development");
  if (!secret) throw new Error("no_secret");
  return createHmac("sha256", secret).update(`request-window:${key}`).digest("hex");
}

export async function takeLasting(limits: Limit[]): Promise<LastingVerdict> {
  const here = take(limits);
  if (!here.ok) return here;
  try {
    const { bankReady, serviceDb } = await import("@/lib/dashboard/data/account.server");
    // `next dev` without examax-dev: one process is all there is.
    if (process.env.NODE_ENV !== "production" && !(await bankReady())) return { ok: true };
    const rows = limits.map(({ key, max, windowMs }) => ({ key: hidden(key), max, seconds: Math.ceil(windowMs / 1000) }));
    const { data, error } = await (await serviceDb()).rpc("take_request" as never, { p_limits: rows } as never).abortSignal(AbortSignal.timeout(WAIT_MS));
    if (error) throw error;
    const wait = Number(data);
    return wait > 0 ? { ok: false, retryAfter: wait } : { ok: true };
  } catch (error) {
    console.error("[limits] shared counter not read", errorLabel(error));
    return { ok: true, unread: true };
  }
}
