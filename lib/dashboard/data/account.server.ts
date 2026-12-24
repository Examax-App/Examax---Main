import "server-only";

import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isAuthError, type SupabaseClient } from "@supabase/supabase-js";
import { accountClient } from "@/lib/dashboard/data/accountClient.server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { type Budget, fail, limitsOf, rateLimited, sameOrigin } from "@/lib/dashboard/data/http";
import { takeLasting } from "@/lib/lastingLimit.server";
import { errorLabel } from "@/lib/errorLabel";
import { hasSupabaseEnv } from "@/lib/supabase/env";

/*
 * Who the dashboard acts for, and the two ways to the data (E4; BE2, 24 Dec 2026). Every route and page asks here.
 *
 *   studentDb()  the student's own client: RLS keeps every row to auth.uid()
 *   serviceDb()  the service role, only for what the student's client can't do; every query on a student's rows filters
 *                on the id studentDb() gave
 *
 * In production the student is the signed-in account on the app's own database, and the id comes from its verified
 * token alone: no cookie, header or body can name anyone else. Under `next dev` the signed-in Main account maps to its
 * own student on examax-dev, an auth user with the SAME id (devBridge.server.ts); Main is only read there, never
 * written. A production build drops the bridge's branches, and the bridge with them.
 *
 * In development, on localhost only, the cookie `examax-dev-student=1` keeps the fixed dev test student
 * (scripts/cke/dev-student.mts) as a tool: the Playwright fixture uses it. With `examax-dev-as=sample` beside it, the
 * dev panel's sample account is open (23 Dec 2026): an account like any other, with one fixed id.
 */

type Db = SupabaseClient<Database>;

export const DEV_STUDENT_COOKIE = "examax-dev-student";

/** Which dev tool student: the fixed dev student, or the sweeps' student (E4c's checkout proofs, never the user's own tests). */
export type DevStudent = "dev" | "sweep";
/** Only alongside `examax-dev-student=1` (which proxy.ts already lets through): `sweep` acts as the sweep student, `sample` as the sample account. */
export const DEV_AS_COOKIE = "examax-dev-as";
/** The dev panel's sample account: nobody on Main has this id, and no mail goes to its reserved address. */
const SAMPLE_ACCOUNT = { id: "5a3b1e00-0000-4000-8000-000000000001", email: "sample-student@examax.test" };

export type Who = { kind: "dev"; student: DevStudent } | { kind: "account"; id: string; email: string | null };

/** A dev tool student or the sample account: development only, on localhost only, and only when the browser asked for it. */
export async function wantsDevStudent(): Promise<DevStudent | "sample" | false> {
  if (process.env.NODE_ENV === "development") {
    const host = ((await headers()).get("host") ?? "").replace(/:\d+$/, "");
    if (host !== "localhost" && host !== "127.0.0.1") return false;
    const jar = await cookies();
    if (jar.get(DEV_STUDENT_COOKIE)?.value !== "1") return false;
    const as = jar.get(DEV_AS_COOKIE)?.value;
    return as === "sweep" || as === "sample" ? as : "dev";
  }
  return false;
}

/** The signed-in Main account (its verified token's claims), or null. */
export async function signedInAccount(): Promise<{ id: string; email: string | null } | null> {
  try {
    const { data } = await (await accountClient()).auth.getClaims();
    const sub = data?.claims?.sub;
    return typeof sub === "string" && /^[0-9a-f-]{36}$/.test(sub) ? { id: sub, email: typeof data?.claims?.email === "string" ? data.claims.email : null } : null;
  } catch {
    return null;
  }
}

/**
 * The session asked about at Main's server, once per request (24 Dec 2026). `there`: it has a user; `gone`: the account was
 * deleted; `none`: nobody, or a bad token; `unreachable`: it couldn't be asked, twice, though the verified token names an
 * account. The last says nothing about the session, so the student is told the account didn't load, never shown the 404.
 */
export const mainSession = cache(async (): Promise<"there" | "gone" | "none" | "unreachable"> => {
  const ask = async (anew: boolean) => {
    const client = await accountClient({ anew });
    try {
      const { data, error } = await client.auth.getUser();
      if (data.user) return "there";
      return failedOnTheWay(error) ? "failed" : error?.code === "user_not_found" ? "gone" : "none";
    } catch (error) {
      return failedOnTheWay(error) ? "failed" : "none";
    }
  };
  const first = await ask(false);
  if (first !== "failed") return first;
  await new Promise((resolve) => setTimeout(resolve, 500));
  const second = await ask(true);
  if (second !== "failed") return second;
  return (await signedInAccount()) ? "unreachable" : "none";
});

/** No status, 0, 429 or 5xx: the question failed on its way. Any other status is an answer. */
const failedOnTheWay = (error: unknown) => !!error && (!isAuthError(error) || !error.status || error.status === 429 || error.status >= 500);

/** Who this request acts for: the dev tool's student or sample account, the signed-in account, or nobody (null). */
export async function who(): Promise<Who | null> {
  const student = await wantsDevStudent();
  if (student === "sample") return { kind: "account", ...SAMPLE_ACCOUNT };
  if (student) return { kind: "dev", student };
  const account = await signedInAccount();
  return account ? { kind: "account", ...account } : null;
}

/**
 * The address the dashboard shows as "Zalogowano jako" (F2): the signed-in account's own, from its verified token, or
 * the dev tool student's reserved test address. Null when nobody is signed in or the token carries none (the line then
 * isn't shown). Never a demo value.
 */
export async function accountEmail(): Promise<string | null> {
  const target = await who();
  if (process.env.NODE_ENV !== "production" && target?.kind === "dev") return (await import("@/lib/dashboard/data/devBridge.server")).devStudentEmail(target.student);
  return target?.kind === "account" ? target.email : null;
}

/** Accounts whose rows this server has already made sure of (ensure_profile). */
const ensured = new Set<string>();

/** This request's student: their own client and their id. Throws NoAccount when nobody is signed in. */
export async function studentDb(): Promise<{ db: Db; userId: string }> {
  if (process.env.NODE_ENV === "production") {
    const account = await signedInAccount();
    if (!account) throw new NoAccount();
    const db = await accountClient();
    // An account older than the student tables, or whose rows were lost, gets them here; a failure is met by the call itself.
    if (!ensured.has(account.id) && !(await db.rpc("ensure_profile")).error) ensured.add(account.id);
    return { db, userId: account.id };
  } else {
    const target = await who();
    if (!target) throw new NoAccount();
    return (await import("@/lib/dashboard/data/devBridge.server")).devStudentDb(target);
  }
}

/** The service role on the database studentDb() reads: the app's own in production, examax-dev anywhere else. */
export async function serviceDb(): Promise<Db> {
  if (process.env.NODE_ENV === "production") return createAdminClient() as unknown as Db;
  else return (await import("@/lib/dashboard/data/devBridge.server")).devServiceDb();
}

/** Whether there is a database to ask at all. */
export async function bankReady(): Promise<boolean> {
  if (process.env.NODE_ENV === "production") return hasSupabaseEnv && Boolean(process.env.SUPABASE_SECRET_KEY);
  else return (await import("@/lib/dashboard/data/devBridge.server")).devReady();
}

/** The student's rows turned out to be missing (staleSessionError): the next studentDb() makes them again. */
export async function renewStudent(userId: string) {
  if (process.env.NODE_ENV === "production") ensured.delete(userId);
  else (await import("@/lib/dashboard/data/devBridge.server")).dropDevSession(userId);
}

/**
 * A0 (7 Dec 2026): in development a cached session can outlive its student (deleted on
 * examax-dev while `next dev` runs). A JWT stays valid until it expires, so its writes then fail on a foreign key to
 * the gone user (23503 on a `…user_id_fkey`/`profiles_id_fkey`), or the token itself is refused (PGRST301/PGRST303,
 * a 401). Such an error means the session is stale, never that the op was wrong.
 */
export function staleSessionError(code: string | undefined, message: string | undefined) {
  if (code === "PGRST301" || code === "PGRST303") return true;
  return code === "23503" && /_user_id_fkey|profiles_id_fkey/.test(message ?? "");
}

/** Nobody signed in (and no dev student asked for): the routes answer an empty 404. */
export class NoAccount extends Error {
  constructor() {
    super("not_signed_in");
  }
}

/** Nobody to act for: the dashboard's routes answer an empty 404 before touching the database. */
export async function signedOut() {
  return !(await who());
}

/** What the dashboard's routes answer when nobody is signed in: an empty 404, so the API's existence isn't revealed (E4). */
export const notSignedIn = () => Response.json({}, { status: 404, headers: { "cache-control": "no-store" } });

/**
 * The signed-in account's onboarding state, read once per request (E4): the pages a sign-in lands on
 * decide on the server, before any paint, whether the student goes to the onboarding or to Start. Null for the dev
 * tool student (its browser-held state decides, as before) and when nobody is signed in.
 */
const accountProfile = cache(async (): Promise<{ id: string; onboarding_state: string; first_name: string | null; onboarding_draft: unknown; appearance: string | null } | "failed" | null> => {
  const target = await who();
  // The sweep student stands in for a real account (E4c's checkout proofs): its onboarding is held on the server too.
  if (target?.kind !== "account" && !(target?.kind === "dev" && target.student === "sweep")) return null;
  try {
    const { db, userId } = await studentDb();
    // The theme beside it, for the arrival screen (accountAppearance): without it the browser's cookie decides.
    // A signal of its own, or React would answer the second read with the first one's failure (accountClient.server.ts).
    const read = () =>
      Promise.all([
        db.from("profiles").select("onboarding_state, first_name, onboarding_draft").eq("id", userId).abortSignal(new AbortController().signal).maybeSingle(),
        db.from("user_settings").select("appearance").eq("user_id", userId).abortSignal(new AbortController().signal).maybeSingle(),
      ]);
    let [{ data, error }, settings] = await read();
    // One failed query isn't a failed account: asked once more (24 Dec 2026).
    if (error) {
      await new Promise((resolve) => setTimeout(resolve, 300));
      [{ data, error }, settings] = await read();
    }
    if (error) throw new Error(`profile read failed: ${error.code}`, { cause: error });
    const row = (data as { onboarding_state: string; first_name: string | null; onboarding_draft: unknown } | null) ?? { onboarding_state: "pending", first_name: null, onboarding_draft: null };
    return { id: userId, ...row, appearance: (settings.data as { appearance: string } | null)?.appearance ?? null };
  } catch (error) {
    // The Main session is valid but its student couldn't be loaded: the shell's calm failure screen, never /login (F0).
    console.warn(`[account] student not loaded for ${callerKey(target)!.slice(0, 8)}: ${errorLabel(error)}`);
    return "failed";
  }
});

/**
 * What the dashboard opens on, decided on the server (F0, 2 Dec 2026): the account's onboarding state, "failed" when a
 * valid session's student couldn't be loaded, or null for the dev tool student (its browser copy decides) and nobody.
 */
export const accountEntry = cache(async (): Promise<"pending" | "done" | "skipped" | "failed" | null> => {
  const profile = await accountProfile();
  if (profile === "failed") return "failed";
  return accountOnboarding();
});

export const accountOnboarding = cache(async (): Promise<"pending" | "done" | "skipped" | null> => {
  const profile = await accountProfile();
  if (!profile || profile === "failed") return null;
  const state = profile.onboarding_state;
  return state === "done" || state === "skipped" ? state : "pending";
});

/** Settings › Wygląd as the account has it, for the arrival screen's first paint (24 Dec 2026); null when it isn't known here. */
export const accountAppearance = cache(async (): Promise<string | null> => {
  const profile = await accountProfile();
  return profile && profile !== "failed" ? profile.appearance : null;
});

/**
 * An onboarding the signed-in account left mid-way (E4 state 3): its stored draft (raw: the page parses it) and the
 * first name saved with it, read in the same query as the onboarding state. Null for the dev tool student, whose
 * onboarding lives in its browser, and when nobody is signed in.
 */
export const accountOnboardingResume = cache(async (): Promise<{ id: string; firstName: string; draft: unknown } | null> => {
  const profile = await accountProfile();
  return profile && profile !== "failed" ? { id: profile.id, firstName: profile.first_name ?? "", draft: profile.onboarding_draft } : null;
});

/** A route's first check after dashboardOff (E4): signed out, the empty 404, before any input is read or validated. */
export async function hideSignedOut() {
  return (await signedOut()) ? notSignedIn() : null;
}

/** The key a student's own budget counts under (F3): "dev" for the dev tool student, else the account id; null signed out. */
export const callerKey = (target: Who | null) => (target ? (target.kind === "dev" ? target.student : target.id) : null);

/**
 * A dashboard route's first checks after dashboardOff (E4 + F3): signed out, the empty 404, before anything else; then
 * same-origin, and the route's budget per IP and per student. Null to go on.
 */
export async function admit(request: Request, route: string, budget: Budget) {
  const target = await who();
  if (!target) return notSignedIn();
  if (!sameOrigin(request)) return fail({ code: "EX403", message: "cross_origin" });
  const verdict = await takeLasting(limitsOf(request, route, budget, callerKey(target)));
  return verdict.ok ? null : rateLimited(verdict.retryAfter);
}
