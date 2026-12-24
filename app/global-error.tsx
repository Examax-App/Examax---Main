"use client";

import { useEffect, useSyncExternalStore } from "react";
import { SiteErrorScreen } from "@/components/ui/SiteErrorScreen";
import "./globals.css";

/*
 * The root layout itself failed (PAY3 B, 16 Dec 2026). This replaces it with its own document, so it brings its own
 * global styles and language. On the panel's addresses it follows the panel's theme from the examax-theme cookie
 * (DashboardShell writes it); everywhere else it's light, as the public site is.
 */

/** Self-contained (no imports, no closures): it's also written out as the inline script. */
function applyTheme() {
  try {
    if (!location.pathname.startsWith("/dashboard")) return;
    const stored = /(?:^|; )examax-theme=(dark|system)/.exec(document.cookie)?.[1];
    if (stored === "dark" || (stored === "system" && matchMedia("(prefers-color-scheme: dark)").matches)) document.documentElement.setAttribute("data-dashboard-theme", "dark");
  } catch {
    // No theme: light.
  }
}

const noChange = () => () => {};

export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  // The inline script only in the server's HTML (and while hydrating it): React refuses a script it draws itself, so a
  // screen drawn in the browser (the usual case) sets the theme in the effect instead.
  const fromServer = useSyncExternalStore(noChange, () => false, () => true);
  useEffect(() => {
    applyTheme();
  }, []);
  return (
    <html lang="pl" suppressHydrationWarning>
      <head>
        <title>Nie udało się wczytać strony — Examax</title>
        <meta name="robots" content="noindex" />
        {fromServer ? <script dangerouslySetInnerHTML={{ __html: `(${applyTheme.toString()})()` }} /> : null}
      </head>
      <body className="bg-white antialiased">
        <SiteErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}
