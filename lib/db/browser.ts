"use client";

/*
 * DORMANT until the schema in supabase/migrations is applied to the project
 * auth uses (production; the user's decision). Not to be imported by any
 * route or component before then. Reads supabaseEnv() from lib/supabase/env.ts
 * by import only, so it always talks to the same project as auth.
 */

import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase/env";

/*
 * The learning platform's typed Supabase client in the browser
 * (docs/database/SCHEMA.md §12). It shares the session cookies of the auth
 * client in lib/supabase/client.ts, which stays as it is. RLS decides what it
 * may read; the locked rows (solutions, explanations) are reachable only
 * through the RPCs, and students write nothing that grades them.
 */
export function createBrowserDb() {
  const { url, publishableKey } = supabaseEnv();
  return createBrowserClient<Database>(url, publishableKey, { cookieOptions: sessionCookieOptions });
}
