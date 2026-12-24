import { callbackRoute } from "@/lib/auth/siteOAuth";

/**
 * Where Google sends people back: the state must match this browser's cookie, then Google's ID token signs in (or, in
 * link mode, is linked to the signed-in account). Sign-in failures land on /login, link failures back in Settings.
 */
export const GET = callbackRoute("google");
