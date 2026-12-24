/*
 * Throwaway students for a production build on this Mac (rehearsal.mts, walk.mts), on examax-dev only. Signed in the way
 * the app keeps a session: its library writes the cookies.
 */
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { devClient, sweepStudentEnv } from "@/scripts/cke/env";

export const BASE = process.env.REHEARSAL_URL ?? "http://localhost:3100";
if (new URL(BASE).hostname !== "localhost") throw new Error("a build on this Mac only");
const env = sweepStudentEnv()!;
export const db = devClient() as unknown as import("@supabase/supabase-js").SupabaseClient;

export type Jar = Map<string, string>;
export const header = (jar: Jar) => [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
/** The app's own cookie format, written by the library it uses. */
const clientOf = (jar: Jar) =>
  createServerClient(env.url, env.publishableKey, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (all) => all.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))) },
  });

export const made: string[] = [];
export async function student() {
  const email = `rehearsal-${randomUUID().slice(0, 8)}@test.local`;
  const password = `${randomUUID()}Aa1!`;
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  made.push(data.user.id);
  return { id: data.user.id, email, ...(await signIn(email)) };
}
/** A new session of the same student, as another device has. */
export async function signIn(email: string) {
  const link = await db.auth.admin.generateLink({ type: "magiclink", email });
  const jar: Jar = new Map();
  const signed = await clientOf(jar).auth.verifyOtp({ type: "email", token_hash: link.data.properties!.hashed_token });
  if (signed.error) throw signed.error;
  return { jar, session: signed.data.session! };
}

export async function removeStudents() {
  for (const id of made) {
    const { data: photos } = await db.storage.from("avatars").list(id);
    if (photos?.length) await db.storage.from("avatars").remove(photos.map((photo) => `${id}/${photo.name}`));
    const { error } = await db.auth.admin.deleteUser(id);
    if (error) console.log(`throwaway student ${id} is still there`);
  }
  console.log(`${made.length} throwaway students deleted`);
}
