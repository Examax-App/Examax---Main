import { timingSafeEqual } from "node:crypto";

/*
 * The decisions of a sign-in or link round trip through our own domain (lib/auth/siteOAuth.ts), kept free of
 * Next.js and of any secret so a spec can run them with the provider and Supabase mocked (tests/a2-link.spec.ts).
 */

export type SiteProvider = "google" | "microsoft";

/** "signin" signs in or up; "link" adds the identity to the account that is already signed in (Settings › Połącz). */
export type TripMode = "signin" | "link";

export type RoundTrip = { state: string; verifier: string; nonce: string; next: string; mode: TripMode };

/** Where Settings › Połącz always returns; the URL never chooses it. */
export const LINK_RETURN = "/dashboard/settings/security";

/** The reasons Settings shows after a link that didn't finish (`?link_error=`). */
export type LinkError = "taken" | "failed" | "unavailable";

export function readRoundTrip(raw: string | undefined): RoundTrip | null {
  if (!raw) return null;
  try {
    const trip = JSON.parse(raw) as Partial<RoundTrip>;
    if (typeof trip.state === "string" && typeof trip.verifier === "string" && typeof trip.nonce === "string" && typeof trip.next === "string" && (trip.mode === "signin" || trip.mode === "link")) {
      return trip as RoundTrip;
    }
  } catch {}
  return null;
}

export function sameState(expected: string, received: string | null) {
  if (!received) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(received);
  return a.length === b.length && timingSafeEqual(a, b);
}

const linkFailed = (provider: SiteProvider, reason: LinkError) => `${LINK_RETURN}?link_error=${reason}&provider=${provider}`;

/** Where a round trip that ended before any token was asked for goes: Settings for a link, /login for a sign-in. */
export function failedTripPath(mode: TripMode, provider: SiteProvider, cancelled = false) {
  if (mode === "link") return cancelled ? LINK_RETURN : linkFailed(provider, "failed");
  return `/login?error=${cancelled ? "cancelled" : "oauth"}`;
}

type SupabaseIdTokenAuth = {
  signInWithIdToken(credentials: { provider: "google" | "azure"; token: string; nonce: string }): Promise<{ error: { code?: string; message: string } | null }>;
  linkIdentity(credentials: { provider: "google" | "azure"; token: string; nonce: string }): Promise<{ error: { code?: string; message: string } | null }>;
};

/**
 * The callback's whole decision: the state must match the cookie this browser got on the way out, the code becomes the
 * provider's ID token, and Supabase signs in with it, or links it to the signed-in account. Answers the path to go to.
 * In link mode every failure lands back in Settings with one calm reason, never on /login.
 */
export async function finishRoundTrip({
  provider,
  trip,
  params,
  exchange,
  auth,
  safeNext,
}: {
  provider: SiteProvider;
  trip: RoundTrip | null;
  params: URLSearchParams;
  exchange: (code: string, verifier: string) => Promise<string | null>;
  auth: () => Promise<SupabaseIdTokenAuth>;
  safeNext: (next: string | null) => string;
}): Promise<string> {
  const mode = trip?.mode ?? "signin";
  if (params.get("error")) return failedTripPath(mode, provider, params.get("error") === "access_denied");
  const code = params.get("code");
  if (!trip || !code || !sameState(trip.state, params.get("state"))) return failedTripPath(mode, provider);

  const token = await exchange(code, trip.verifier);
  if (!token) return failedTripPath(mode, provider);

  const supabase = await auth();
  const credentials = { provider: provider === "google" ? ("google" as const) : ("azure" as const), token, nonce: trip.nonce };
  if (trip.mode === "link") {
    const { error } = await supabase.linkIdentity(credentials);
    if (!error) return `${LINK_RETURN}?linked=${credentials.provider}`;
    console.error(`${provider} link: Supabase refused the ID token:`, error.code ?? error.message);
    if (error.code === "identity_already_exists") return linkFailed(provider, "taken");
    if (error.code === "manual_linking_disabled") return linkFailed(provider, "unavailable");
    return linkFailed(provider, "failed");
  }
  const { error } = await supabase.signInWithIdToken(credentials);
  if (error) {
    console.error(`${provider} sign-in: Supabase refused the ID token:`, error.code ?? error.message);
    return "/login?error=oauth";
  }
  return safeNext(trip.next);
}
