"use client";

import { RotateCcw } from "lucide-react";
import { buttonClass } from "@/components/dashboard/buttonClass";
import { ErrorPage } from "@/components/ui/ErrorPage";
import { recover } from "@/lib/errorRecovery";

/*
 * Examax's error screen outside the panel (PAY3 B, 16 Dec 2026): the public site, sign-in and /welcome
 * (app/error.tsx), and the root layout itself (app/global-error.tsx). Polish, the panel's look, no technical text.
 * The way out is a plain link, so it loads the home page fresh even when the client router is what broke.
 */
export function SiteErrorScreen({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main id="main" className="min-h-dvh bg-white">
      <ErrorPage
        title="Nie udało się wczytać strony"
        line="Spróbuj ponownie. Jeśli to nie pomoże, wróć za chwilę."
        className="min-h-dvh"
        actions={
          <>
            <button type="button" onClick={() => recover(error, retry)} className={buttonClass("primary", "md")}>
              <RotateCcw className="size-4" strokeWidth={1.75} aria-hidden />
              <span>Spróbuj ponownie</span>
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load, not the router that may have failed */}
            <a href="/" className={buttonClass("secondary", "md")}>
              Wróć na stronę główną
            </a>
          </>
        }
      />
    </main>
  );
}
