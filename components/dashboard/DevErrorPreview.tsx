"use client";

import { PanelErrorScreen } from "@/components/dashboard/ErrorScreen";

/** The error screen exactly as a failing page shows it, with a sample digest. */
export function DevErrorPreview() {
  return <PanelErrorScreen title="Coś poszło nie tak" line="Nie udało się wczytać tej strony. Twoje postępy są zapisane." reset={() => window.location.reload()} digest="podgląd · digest 1234567890" />;
}
