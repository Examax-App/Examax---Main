import "server-only";

import { hasSupabaseEnv, supabaseEnv } from "@/lib/supabase/env";
import { viaSite } from "@/lib/auth/siteOAuth";

/*
 * Which sign-in providers Supabase has switched on, read from its public
 * settings endpoint and cached for five minutes. The buttons follow it, so
 * a provider is enabled in one place — the Supabase dashboard — and the
 * screens catch up on their own: Facebook stays visible but unavailable
 * until Meta's verification is done and it is switched on there.
 */

export type OAuthProvider = "google" | "azure" | "facebook";
export type ProviderStatus = Record<OAuthProvider, boolean> & {
  /**
   * Google runs through our own /auth/google (lib/auth/siteOAuth.ts) instead of
   * Supabase's redirect, so its screen names examax.app, not supabase.co.
   * Off until GOOGLE_SIGN_IN_VIA_SITE=true — set it once the OAuth client
   * lists <origin>/auth/google/callback among its redirect URIs, or Google
   * answers "redirect_uri_mismatch".
   */
  googleViaSite: boolean;
  /** Microsoft's twin, /auth/microsoft, behind MICROSOFT_SIGN_IN_VIA_SITE (Entra lists <origin>/auth/microsoft/callback). */
  azureViaSite: boolean;
};

/** Which providers go through our own routes; Settings › Połącz reads the same flags. */
export const siteFlags = () => ({ googleViaSite: viaSite("google"), azureViaSite: viaSite("microsoft") });

const NONE: ProviderStatus = { google: false, azure: false, facebook: false, googleViaSite: false, azureViaSite: false };

export async function getProviderStatus(): Promise<ProviderStatus> {
  if (!hasSupabaseEnv) return NONE;
  const { url, publishableKey } = supabaseEnv();
  try {
    const response = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: publishableKey },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { ...NONE, ...siteFlags() };
    const { external } = (await response.json()) as { external?: Partial<Record<OAuthProvider, boolean>> };
    return { google: Boolean(external?.google), azure: Boolean(external?.azure), facebook: Boolean(external?.facebook), ...siteFlags() };
  } catch {
    return { ...NONE, ...siteFlags() };
  }
}
