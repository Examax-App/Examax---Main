"use client";

import { createContext, useContext } from "react";
import { useDashboardState } from "@/lib/dashboard/store";

/*
 * The signed-in address (F2, 6 Dec 2026). The dashboard layout reads it on the server (account.server.ts
 * `accountEmail`) and hands it down here, so "Zalogowano jako …", the reminders' e-mail card and Settings show the
 * account's own address from the first paint. Without it, the server's snapshot (sync.ts) is the fallback; with
 * neither, null, and the line isn't shown. There is no demo address anywhere.
 */

const AccountEmailContext = createContext<string | null>(null);

export function AccountEmailProvider({ email, children }: { email: string | null; children: React.ReactNode }) {
  return <AccountEmailContext.Provider value={email}>{children}</AccountEmailContext.Provider>;
}

/** The account's address: the server's at first paint, then the synced profile's; null when unknown. */
export function useAccountEmail(): string | null {
  const fromServer = useContext(AccountEmailContext);
  const fromProfile = useDashboardState().profile.email;
  return fromServer || fromProfile || null;
}
