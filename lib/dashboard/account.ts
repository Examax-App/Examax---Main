"use client";

import { useCallback, useEffect, useState } from "react";
import type { PasskeyItem } from "@/lib/auth/passkeys";
import { reportSignedOut } from "@/lib/dashboard/session";

/*
 * The signed-in account as Settings › Bezpieczeństwo shows it (E4): read from /api/dashboard/account, the same facts
 * /welcome showed. Null while loading, when the read failed (`failed`), and for the dev tool student. Which of those
 * it is never decides whether the local preview shows: only the dev tool's own cookie does (SEC1, 13 Dec 2026). The
 * account dialogs (components/account) change the real account and `refresh` reads it again after each one.
 */

export type DashboardAccount = {
  email: string;
  pendingEmail: string | null;
  hasPassword: boolean;
  methods: Array<"email" | "google" | "azure" | "passkey">;
  passkeys: PasskeyItem[];
  /** Supabase counts one identity only (a password set later adds none), so it can't be unlinked as it is (SIGN). */
  soleIdentity?: boolean;
};

export function useAccount() {
  const [account, setAccount] = useState<DashboardAccount | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard/account", { cache: "no-store", credentials: "same-origin" });
      if (response.status === 401 || response.status === 404) {
        reportSignedOut(((await response.json().catch(() => null)) as { message?: string } | null)?.message);
        return;
      }
      const body = response.ok ? ((await response.json().catch(() => undefined)) as DashboardAccount | null | undefined) : undefined;
      setAccount(body ?? null);
      // A 5xx or an unreadable body is a failed read; a 200 with null is the dev tool student.
      setFailed(body === undefined);
    } catch {
      // Offline: Settings keeps an account it already shows; with none yet, it is a failed read.
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // Read once on mount; the state is set when the answer arrives, never in this effect's own pass.
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  return { account, loaded, failed, refresh };
}
