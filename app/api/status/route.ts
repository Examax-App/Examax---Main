import { hasSupabaseEnv, supabaseEnv } from "@/lib/supabase/env";

/*
 * GET/HEAD /api/status: for the monitor that tells us when students can't work. 200 when the database answers, 503 when
 * it doesn't. Unlike /api/health, which only says that the network is up. It reads one public row (the list of exams)
 * as a visitor, and one answer serves everyone for 30 seconds, so a flood of requests is at most two reads a minute per
 * server. It says nothing about why: the log does.
 */

const KEEP_MS = 30_000;
const TIMEOUT_MS = 8_000;

let last: { ok: boolean; until: number } | null = null;
let asking: Promise<boolean> | null = null;

async function databaseAnswers(): Promise<boolean> {
  if (!hasSupabaseEnv) return false;
  const { url, publishableKey } = supabaseEnv();
  try {
    const response = await fetch(`${url}/rest/v1/exams?select=code&limit=1`, {
      headers: { apikey: publishableKey },
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const rows: unknown = response.ok ? await response.json() : null;
    if (Array.isArray(rows) && rows.length) return true;
    console.error(`[status] the database answered ${response.status}`);
  } catch (error) {
    console.error(`[status] the database didn't answer: ${error instanceof Error ? error.name : "unknown"}`);
  }
  return false;
}

async function answer() {
  if (!last || last.until <= Date.now()) {
    asking ??= databaseAnswers().finally(() => (asking = null));
    const ok = await asking;
    last = { ok, until: Date.now() + KEEP_MS };
  }
  return Response.json({ ok: last.ok }, { status: last.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}

export const GET = answer;
export const HEAD = answer;
