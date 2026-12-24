import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { devClient, devStudentEnv, sweepStudentEnv } from "@/scripts/cke/env";
import { callerKey, type DevStudent, type Who } from "@/lib/dashboard/data/account.server";
import type { Database } from "@/lib/supabase/database.types";

/*
 * The local bridge to examax-dev (BE2, 24 Dec 2026: taken out of account.server.ts). Loaded only by account.server.ts,
 * through a dynamic import in a branch a production build drops, so neither this file nor scripts/cke/env is ever part
 * of one. In production the same student is simply the signed-in account on the app's own database.
 *
 * The student's session on examax-dev comes from the server alone: admin.generateLink (magic link) and verifyOtp with
 * its token hash, in this module; the token stays in server memory until shortly before it expires. Nothing reaches the
 * client, and no id ever comes from it. Main's e-mail is copied to the student only for accounts that sign in locally.
 */
if (process.env.NODE_ENV === "production") throw new Error("devBridge.server is for development only.");

type Db = SupabaseClient<Database>;
type Session = { token: string; expiresAt: number; userId: string };

/** The dev tool student's sign-in, by which one. */
const studentEnv = (student: DevStudent) => (student === "sweep" ? sweepStudentEnv() : devStudentEnv());

const NO_SESSION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } as const;

/** The dev tool student's reserved address. */
export const devStudentEmail = (student: DevStudent) => studentEnv(student)?.email ?? null;

/** Whether examax-dev is set up (.env.cke.local); without it the routes keep the sample bank. */
export function devReady() {
  try {
    return devStudentEnv() !== null;
  } catch {
    return false;
  }
}

/** examax-dev's service role (scripts/cke/env refuses any other project). */
export const devServiceDb = (): Db => devClient();

/** The account's examax-dev student, made with the same id when missing; its e-mail follows Main's. Returns the address to sign in with. */
async function ensureStudent(account: { id: string; email: string | null }) {
  const admin = devClient().auth.admin;
  const found = await admin.getUserById(account.id);
  const current = found.data.user;
  if (current) {
    if (account.email && current.email !== account.email) {
      const { error } = await admin.updateUserById(account.id, { email: account.email, email_confirm: true });
      if (error) throw new Error(`examax-dev student update failed: ${error.code ?? error.message}`, { cause: error });
      return account.email;
    }
    return current.email!;
  }
  // A provider that gave no e-mail still needs one to sign in with: a reserved address no mail goes to.
  const email = account.email ?? `${account.id}@account.examax.test`;
  const { error } = await admin.createUser({ id: account.id, email, email_confirm: true, user_metadata: { main_account: true } });
  if (error) throw new Error(`examax-dev student create failed: ${error.code ?? error.message}`, { cause: error });
  return email;
}

/** A fresh examax-dev session for the account's student: a magic link made and verified on the server. */
async function signInAccount(account: { id: string; email: string | null }): Promise<Session> {
  const env = devStudentEnv();
  if (!env) throw new Error("examax-dev isn't set up (.env.cke.local).");
  const email = await ensureStudent(account);
  const { data: link, error: linkError } = await devClient().auth.admin.generateLink({ type: "magiclink", email });
  const hash = link?.properties?.hashed_token;
  if (linkError || !hash) throw new Error(`examax-dev link failed: ${linkError?.code ?? "no token"}`, { cause: linkError });
  const anon = createClient<Database>(env.url, env.publishableKey, { auth: NO_SESSION });
  const { data, error } = await anon.auth.verifyOtp({ type: "magiclink", token_hash: hash });
  if (error || !data.session || data.session.user.id !== account.id) throw new Error(`examax-dev sign-in failed: ${error?.code ?? "wrong user"}`, { cause: error });
  const session = { token: data.session.access_token, expiresAt: (data.session.expires_at ?? 0) * 1000, userId: account.id };
  await clientFor(session.token).rpc("ensure_profile");
  return session;
}

/** The fixed dev test student's session (scripts/cke/dev-student.mts). */
async function signInDevStudent(student: DevStudent): Promise<Session> {
  const env = studentEnv(student);
  if (!env) throw new Error(student === "sweep" ? "The sweep student isn't set up (pnpm cke:sweep-student)." : "The dev test student isn't set up (pnpm cke:dev-student).");
  const anon = createClient<Database>(env.url, env.publishableKey, { auth: NO_SESSION });
  const { data, error } = await anon.auth.signInWithPassword({ email: env.email, password: env.password });
  if (error || !data.session) throw new Error(`Dev student sign-in failed: ${error?.message ?? "no session"}`, { cause: error });
  const session = { token: data.session.access_token, expiresAt: (data.session.expires_at ?? 0) * 1000, userId: data.session.user.id };
  await clientFor(session.token).rpc("ensure_profile");
  return session;
}

function clientFor(token: string): Db {
  const env = devStudentEnv()!;
  return createClient<Database>(env.url, env.publishableKey, { auth: NO_SESSION, global: { headers: { Authorization: `Bearer ${token}` } } });
}

/** Sessions in server memory, by who they are for ("dev" or the account id), renewed a minute before they expire. */
const sessions = new Map<string, Session>();
const pending = new Map<string, Promise<Session>>();

/** The session this student acts with. */
async function sessionOf(target: Who): Promise<Session> {
  const key = callerKey(target)!;
  const held = sessions.get(key);
  if (held && held.expiresAt - Date.now() > 60_000) return held;
  let signing = pending.get(key);
  if (!signing) {
    signing = (target.kind === "dev" ? signInDevStudent(target.student) : signInAccount(target)).finally(() => pending.delete(key));
    pending.set(key, signing);
  }
  const fresh = await signing;
  sessions.set(key, fresh);
  return fresh;
}

/** The student's own client on examax-dev (RLS) and their id. */
export async function devStudentDb(target: Who): Promise<{ db: Db; userId: string }> {
  const session = await sessionOf(target);
  return { db: clientFor(session.token), userId: session.userId };
}

/** Drops every cached session for this user id, so the next one signs in afresh (A0). */
export function dropDevSession(userId: string) {
  for (const [key, session] of sessions) if (session.userId === userId) sessions.delete(key);
}
