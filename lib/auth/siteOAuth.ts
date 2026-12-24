import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth/redirect";
import { LINK_RETURN, failedTripPath, finishRoundTrip, readRoundTrip, type RoundTrip, type SiteProvider, type TripMode } from "@/lib/auth/siteOAuthFlow";

/*
 * "Kontynuuj przez Google / Microsoft" and Settings › Połącz on our own domain. Through Supabase's redirect, the
 * provider's screen reads "to continue to <project>.supabase.co", and Google's brand verification needs every return
 * domain to be one we own. So our server runs the provider step (app/auth/google, app/auth/microsoft), returning to
 * <origin>/auth/<provider>/callback, and hands the provider's signed ID token to Supabase: `signInWithIdToken` to sign
 * in, or `linkIdentity` with the token to add it to the signed-in account. Supabase checks the signature, the audience
 * (the same client ID as its own provider) and the nonce. The account is the same either way.
 *
 * The round trip is pinned to the browser that started it: a one-time `state`, a PKCE verifier, the raw nonce and the
 * mode sit in an httpOnly, path-scoped, ten-minute cookie set by the server, and the provider only ever sees the state,
 * the PKCE challenge and the nonce's hash. The mode is read from that cookie, never from the callback's URL.
 *
 * Each provider is off until its flag is on (GOOGLE_SIGN_IN_VIA_SITE, MICROSOFT_SIGN_IN_VIA_SITE): until then it runs
 * through Supabase as before.
 */

type ProviderConfig = {
  flag: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  authorizeUrl: string;
  tokenUrl: string;
  /** What the provider's screen needs beyond the shared parameters. */
  extra: Record<string, string>;
  /** The token endpoint repeats the scope (Microsoft) or not (Google). */
  scopeOnToken: boolean;
};

const PROVIDERS: Record<SiteProvider, ProviderConfig> = {
  google: {
    flag: "GOOGLE_SIGN_IN_VIA_SITE",
    clientIdEnv: "GOOGLE_CLIENT_ID",
    clientSecretEnv: "GOOGLE_CLIENT_SECRET",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    extra: { prompt: "select_account" },
    scopeOnToken: false,
  },
  microsoft: {
    flag: "MICROSOFT_SIGN_IN_VIA_SITE",
    clientIdEnv: "MICROSOFT_CLIENT_ID",
    clientSecretEnv: "MICROSOFT_CLIENT_SECRET",
    authorizeUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    extra: { prompt: "select_account", response_mode: "query" },
    scopeOnToken: true,
  },
};

const SCOPE = "openid email profile";
const COOKIE_MAX_AGE = 10 * 60;
const cookieName = (provider: SiteProvider) => `examax-${provider}-oauth`;
const cookiePath = (provider: SiteProvider) => `/auth/${provider}`;
const redirectUri = (provider: SiteProvider, origin: string) => `${origin}/auth/${provider}/callback`;

const base64url = (bytes: Buffer) => bytes.toString("base64url");
const sha256 = (value: string) => createHash("sha256").update(value).digest();

function credentials(provider: SiteProvider) {
  const config = PROVIDERS[provider];
  const clientId = process.env[config.clientIdEnv];
  const clientSecret = process.env[config.clientSecretEnv];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/** Whether a provider's buttons and Połącz go through our own route (the flag is on and its credentials are set). */
export const viaSite = (provider: SiteProvider) => process.env[PROVIDERS[provider].flag] === "true" && credentials(provider) !== null;

function startRoundTrip(provider: SiteProvider, origin: string, clientId: string, next: string, mode: TripMode) {
  const trip: RoundTrip = { state: base64url(randomBytes(24)), verifier: base64url(randomBytes(48)), nonce: base64url(randomBytes(24)), next, mode };
  const url = new URL(PROVIDERS[provider].authorizeUrl);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(provider, origin),
    response_type: "code",
    scope: SCOPE,
    state: trip.state,
    // Supabase compares the token's nonce with the SHA-256 of the raw one.
    nonce: sha256(trip.nonce).toString("hex"),
    code_challenge: base64url(sha256(trip.verifier)),
    code_challenge_method: "S256",
    ...PROVIDERS[provider].extra,
  }).toString();
  return { trip, url };
}

/** Trades the provider's code for its ID token (server to server, with the client secret and the PKCE verifier). */
async function exchangeCode(provider: SiteProvider, origin: string, code: string, verifier: string) {
  const config = PROVIDERS[provider];
  const keys = credentials(provider);
  if (!keys) return null;
  try {
    const response = await fetch(config.tokenUrl, {
      method: "POST",
      body: new URLSearchParams({
        code,
        client_id: keys.clientId,
        client_secret: keys.clientSecret,
        redirect_uri: redirectUri(provider, origin),
        grant_type: "authorization_code",
        code_verifier: verifier,
        ...(config.scopeOnToken ? { scope: SCOPE } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    if (!response.ok) return null;
    const { id_token: idToken } = (await response.json()) as { id_token?: string };
    return idToken ?? null;
  } catch {
    return null;
  }
}

/** GET /auth/<provider>(?mode=link)(&next=…): leaves for the provider, returning to this site. */
export function startRoute(provider: SiteProvider) {
  return async function GET(request: NextRequest) {
    const { origin, searchParams } = request.nextUrl;
    const mode: TripMode = searchParams.get("mode") === "link" ? "link" : "signin";
    if (process.env[PROVIDERS[provider].flag] !== "true") return NextResponse.redirect(new URL(mode === "link" ? LINK_RETURN : "/login", origin));
    const keys = credentials(provider);
    if (!keys) {
      console.error(`${PROVIDERS[provider].clientIdEnv} / ${PROVIDERS[provider].clientSecretEnv} are not set (see .env.example).`);
      return NextResponse.redirect(new URL(failedTripPath(mode, provider), origin));
    }
    // Linking adds to the account that is signed in: without one, it ends like a failed round trip.
    if (mode === "link") {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) return NextResponse.redirect(new URL(failedTripPath(mode, provider), origin));
    }

    const next = mode === "link" ? LINK_RETURN : safeNext(searchParams.get("next"));
    const { trip, url } = startRoundTrip(provider, origin, keys.clientId, next, mode);
    const response = NextResponse.redirect(url);
    response.cookies.set(cookieName(provider), JSON.stringify(trip), {
      httpOnly: true,
      secure: origin.startsWith("https://"),
      // Lax: the cookie comes back on the provider's top-level redirect, never on a cross-site request.
      sameSite: "lax",
      path: cookiePath(provider),
      maxAge: COOKIE_MAX_AGE,
    });
    return response;
  };
}

/** GET /auth/<provider>/callback: where the provider sends people back. The cookie is cleared whatever happens. */
export function callbackRoute(provider: SiteProvider) {
  return async function GET(request: NextRequest) {
    const { origin, searchParams } = request.nextUrl;
    const path = await finishRoundTrip({
      provider,
      trip: readRoundTrip(request.cookies.get(cookieName(provider))?.value),
      params: searchParams,
      exchange: (code, verifier) => exchangeCode(provider, origin, code, verifier),
      auth: async () => (await createClient()).auth,
      safeNext,
    });
    const response = NextResponse.redirect(new URL(path, origin));
    response.cookies.set(cookieName(provider), "", { path: cookiePath(provider), maxAge: 0 });
    return response;
  };
}
