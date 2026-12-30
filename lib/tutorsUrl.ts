import { SITE_URL } from "@/lib/seo";
import { onLocalhost, TUTORS_HOST } from "@/lib/tutorsHost";

/*
 * Teachers and tutors log in at their own address (lib/tutorsHost.ts): its /login shows app/tutors/login, and
 * everything else stays on examax.app. next.config.ts holds the address rules; the links between the two are made here.
 * On localhost, previews and local builds both live on one address, so the links stay relative there.
 */

/** Set by next.config.ts: true only in the build behind examax.app. */
const LIVE = process.env.NEXT_PUBLIC_LIVE_SITE === "true";

export const TUTORS_LOGIN = LIVE ? `https://${TUTORS_HOST}/login` : "/tutors/login";

/** A page of the main site, linked from the tutors' address. */
export const mainUrl = (path: string) => (LIVE ? SITE_URL + path : path);

/** The students' login. On the tutors' address on localhost "/login" is their own, so there it needs the main address in full. */
export function studentLogin(at?: Pick<Location, "protocol" | "host">) {
  const main = !LIVE && at?.host.startsWith(onLocalhost(TUTORS_HOST)) ? `${at.protocol}//${at.host.replace(onLocalhost(TUTORS_HOST), "localhost")}` : "";
  return main + mainUrl("/login");
}
