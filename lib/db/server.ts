/*
 * DORMANT until the schema in supabase/migrations is applied to the project
 * auth uses (production; the user's decision). Not to be imported by any
 * route or component before then. Reads supabaseEnv() from lib/supabase/env.ts
 * by import only, so it always talks to the same project as auth.
 */

import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/supabase/database.types";
import { sessionCookieOptions, supabaseEnv } from "@/lib/supabase/env";

/*
 * The learning platform's typed Supabase client on the server — Server
 * Components and Route Handlers — acting as the signed-in student through
 * their session cookies (docs/database/SCHEMA.md §12). One per request, never
 * shared. The auth flow's own clients (lib/supabase/) are not changed.
 *
 * A Server Component cannot write cookies, so `setAll` swallows that error:
 * the proxy (proxy.ts) refreshes the session. Server Actions use
 * lib/db/action.ts, which can.
 */
export async function createServerDb() {
  const cookieStore = await cookies();
  const { url, publishableKey } = supabaseEnv();
  return createServerClient<Database>(url, publishableKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Called from a Server Component; the proxy keeps the session fresh.
        }
      },
    },
  });
}

export type Db = Awaited<ReturnType<typeof createServerDb>>;

export type Student = {
  db: Db;
  userId: string;
  profile: Database["public"]["Tables"]["profiles"]["Row"];
};

/**
 * The signed-in student for this request, or null. The session is verified
 * with getClaims() (never getSession() on the server). The first time a
 * request resolves the student, ensure_profile() creates a profile the
 * sign-up trigger could not — so "first login" always ends with one, without
 * touching the auth flow's files.
 */
export const getStudent = cache(async (): Promise<Student | null> => {
  const db = await createServerDb();
  const { data, error } = await db.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return null;
  const { data: profile, error: profileError } = await db.rpc("ensure_profile");
  if (profileError) throw new Error(`ensure_profile failed: ${profileError.code} ${profileError.message}`);
  return { db, userId, profile };
});
