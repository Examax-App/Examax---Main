"use client";

import { PanelErrorScreen } from "@/components/dashboard/ErrorScreen";
import { recover } from "@/lib/errorRecovery";

/**
 * A page of the panel failed to render: the shell stays, and the panel's own error screen says so. "Spróbuj ponownie"
 * fetches the page again (`retry`; `reset` only redraws), or reloads after a chunk failed to load (PAY3 B).
 */
export default function DashboardError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <PanelErrorScreen title="Coś poszło nie tak" line="Nie udało się wczytać tej strony. Twoje postępy są zapisane." reset={() => recover(error, retry)} digest={error.digest ?? error.message} />;
}
