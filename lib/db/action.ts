/*
 * DORMANT until the schema in supabase/migrations is applied to the project
 * auth uses (production; the user's decision). Not to be imported by any
 * route or component before then. Reads supabaseEnv() from lib/supabase/env.ts
 * by import only, so it always talks to the same project as auth.
 */

import "server-only";

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase/env";

/*
 * The typed Supabase client for Server Actions (docs/database/SCHEMA.md §12).
 * An action may write cookies, so a refreshed session is saved here rather
 * than swallowed as in a Server Component. Every write that grades or
 * reveals goes through an RPC (submit_attempt, finish_session, get_hint, …);
 * RLS and the RPCs' own auth.uid() checks decide what the student may do.
 */
export async function createActionDb() {
  const cookieStore = await cookies();
  const { url, publishableKey } = supabaseEnv();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
      },
    },
  });
}

/** The signed-in student's id and a client acting as them; throws when nobody is signed in. */
export async function requireStudent() {
  const db = await createActionDb();
  const { data, error } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) throw new Error("not_signed_in");
  const { error: profileError } = await db.rpc("ensure_profile");
  if (profileError) throw new Error(`ensure_profile failed: ${profileError.code} ${profileError.message}`);
  return { db, userId };
}
