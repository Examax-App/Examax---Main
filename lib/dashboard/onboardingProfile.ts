/*
 * What the onboarding's draft never holds (L4: the surname, the age and the photo), kept in this tab while the student
 * pays on Stripe's page (PAY7, 16 Dec 2026) and read back by the same account only. Never sent anywhere; removed once
 * the onboarding is saved, and with every other "examax:" key on sign-out or when another account takes over.
 */

const KEY = "examax:onboarding-profile";

export type KeptProfile = { lastName: string; age: string; avatar: string | null };

export function keepProfile(accountId: string, profile: KeptProfile) {
  // A photo too big for the tab's storage is left out.
  for (const avatar of profile.avatar ? [profile.avatar, null] : [null]) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ accountId, ...profile, avatar }));
      return;
    } catch {
      // Tried again without the photo; with no storage at all, nothing is kept.
    }
  }
}

export function keptProfile(accountId: string): KeptProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as (KeptProfile & { accountId: string }) | null;
    if (kept?.accountId !== accountId || typeof kept.lastName !== "string" || typeof kept.age !== "string") return null;
    return { lastName: kept.lastName, age: kept.age, avatar: typeof kept.avatar === "string" && kept.avatar.startsWith("data:image/") ? kept.avatar : null };
  } catch {
    return null;
  }
}

export function dropKeptProfile() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was kept either.
  }
}
