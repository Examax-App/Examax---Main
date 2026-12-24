import "server-only";

import { serviceDb } from "@/lib/dashboard/data/account.server";
import { decodeSharedTraining, encodeSharedTraining, sharedTrainingData } from "@/lib/dashboard/engine";

/*
 * Short share links (SHARE-LINK, 23 Dec 2026): `training_shares` holds a training's settings behind a
 * random code, `/t/<code>`. The settings go through the app's one reader (engine `decodeSharedTraining`) on the way in
 * and again on the way out, so a row never holds or gives back anything but a training. Only the server's key reaches
 * the table and its functions.
 */

/** 13 of 32 symbols (no 0, 1, l, o): 65 random bits, as the table's own check has it. */
const CODE = /^[2-9a-km-np-z]{13}$/;
export const isShareCode = (value: unknown): value is string => typeof value === "string" && CODE.test(value);

/** The code a signed-out visitor opened, kept until they are in the dashboard: the code alone, for an hour. */
export const SHARE_COOKIE = "examax-share";
export const shareCookie = { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/dashboard", maxAge: 3600 } as const;

async function call<T>(name: string, args: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await (await serviceDb()).rpc(name as never, args as never);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T | null;
}

/** The code for these settings: `code` itself while nobody has used it, else a new one. Null when the settings aren't a training. */
export async function saveShare(userId: string, payload: string, code: string | null) {
  const training = decodeSharedTraining(payload);
  if (!training) return null;
  return call<string>("save_training_share", { p_user: userId, p_settings: sharedTrainingData(training), p_code: code });
}

/** Copied or downloaded by its owner: from now on its settings never change. */
export const markShareUsed = (userId: string, code: string) => call<boolean>("use_training_share", { p_user: userId, p_code: code });

/** The settings behind a code as the form's link carries them (`?t=`), or null: unknown, run out, or no longer readable. */
export async function openShare(code: string) {
  const settings = await call<unknown>("open_training_share", { p_code: code });
  const training = settings ? decodeSharedTraining(Buffer.from(JSON.stringify(settings)).toString("base64url")) : null;
  return training ? encodeSharedTraining(training) : null;
}
