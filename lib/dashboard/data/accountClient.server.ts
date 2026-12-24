import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase/env";

/*
 * The signed-in account's client for the dashboard: its session cookies, like lib/supabase/server.ts, and one refresh
 * for many calls (BE2). proxy.ts doesn't run on /api, so a page that opens with an expired token sends ten calls that
 * would each refresh it; the refresh token may be used once, so they share the first one's answer instead.
 */

/** As long as Supabase itself answers a used refresh token with the same session (its reuse interval, 10 s). */
const SHARED_MS = 10_000;
const refreshes = new Map<string, Promise<Response>>();

/** fetch, with identical token refreshes made once. The key is the refresh token itself, so only its holder gets the answer. */
export async function sharedRefresh(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input);
  if (init?.method !== "POST" || typeof init.body !== "string" || !url.includes("/auth/v1/token?grant_type=refresh_token")) return fetch(input, init);
  const key = init.body;
  let running = refreshes.get(key);
  if (!running) {
    running = fetch(input, init);
    refreshes.set(key, running);
    const forget = () => void refreshes.delete(key);
    // A failed one isn't kept: the next call asks again.
    running.then((response) => (response.ok ? setTimeout(forget, SHARED_MS).unref?.() : forget()), forget);
  }
  return (await running).clone();
}

/**
 * While a page renders, React answers a repeated GET from memory, a failed one too; one with a signal of its own is really
 * sent. For a second try.
 */
const sentAnew: typeof sharedRefresh = (input, init) => sharedRefresh(input, { ...init, signal: init?.signal ?? new AbortController().signal });

export async function accountClient({ anew = false } = {}): Promise<SupabaseClient<Database>> {
  const jar = await cookies();
  const { url, publishableKey } = supabaseEnv();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions,
    global: { fetch: anew ? sentAnew : sharedRefresh },
    cookies: {
      getAll: () => jar.getAll(),
      setAll(changed) {
        try {
          for (const { name, value, options } of changed) jar.set(name, value, options);
        } catch {
          // Called from a Server Component; the proxy keeps the session fresh there.
        }
      },
    },
  }) as unknown as SupabaseClient<Database>;
}
