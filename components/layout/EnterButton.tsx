"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { EntryScreen } from "@/components/dashboard/EntryScreen";
import { Button } from "@/components/ui/Button";
import { Toast, useToast } from "@/components/ui/Toast";
import { AFTER_SIGN_IN } from "@/lib/auth/redirect";

/** Only where the button leads to the dashboard: to /welcome it stays a plain link. */
const TO_DASHBOARD = AFTER_SIGN_IN.startsWith("/dashboard");
/** ?retry=1 starts the entry route's loop count again (F0): a click is a person, never a redirect loop. */
const ENTRY = `${AFTER_SIGN_IN}?retry=1`;
/** A navigation that never answers gives the page back. */
const GIVE_UP_MS = 30_000;

/** The dashboard's theme as this browser last used it (DashboardShell mirrors it into the cookie). */
function dashboardTheme() {
  const stored = /(?:^|; )examax-theme=(dark|system)/.exec(document.cookie)?.[1];
  return stored === "dark" || stored === "system" ? stored : "light";
}

/**
 * "Przejdź do panelu" (ENTER, 18 Dec 2026). The entry route decides on the server where the student lands, so a plain
 * link left the page still until it answered. A click puts the dashboard's own arrival screen over the whole page in the
 * same frame, and the navigation runs under it: the router swaps the pages within one document, so the dashboard's own
 * screen carries on from this one (EntryScreen.tsx). A click with a modifier key opens a tab, as any link does.
 */
export function EnterButton({ size, variant = "primary", className }: { size?: "nav"; variant?: "primary" | "inverted"; className?: string }) {
  const router = useRouter();
  const [theme, setTheme] = useState<"light" | "dark" | "system" | null>(null);
  const [navigating, startNavigation] = useTransition();
  const { toast, show } = useToast();
  const covered = theme !== null;

  // The navigation ended and this page is still here: it failed, so the page is given back.
  const wasNavigating = useRef(false);
  useEffect(() => {
    if (wasNavigating.current && !navigating) setTheme(null);
    wasNavigating.current = navigating;
  }, [navigating]);

  useEffect(() => {
    if (!covered) return;
    const uncover = () => setTheme(null);
    // Back while it loads, a page restored from the browser's cache, or a connection lost on the way.
    window.addEventListener("popstate", uncover);
    window.addEventListener("pageshow", uncover);
    window.addEventListener("offline", uncover);
    const timer = window.setTimeout(uncover, GIVE_UP_MS);
    return () => {
      window.removeEventListener("popstate", uncover);
      window.removeEventListener("pageshow", uncover);
      window.removeEventListener("offline", uncover);
      window.clearTimeout(timer);
    };
  }, [covered]);

  const onClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (covered) return;
    if (!navigator.onLine) return show("Brak połączenia.", "error");
    setTheme(dashboardTheme());
    startNavigation(() => router.push(ENTRY));
  };

  return (
    <>
      <Button href={AFTER_SIGN_IN} variant={variant} size={size} className={className} onClick={TO_DASHBOARD ? onClick : undefined}>
        Przejdź do panelu
      </Button>
      {covered || toast
        ? createPortal(
            <>
              {covered ? (
                <div className="fixed inset-0 z-[100]">
                  <EntryScreen atOnce theme={theme} />
                </div>
              ) : null}
              <Toast toast={toast} />
            </>,
            document.body,
          )
        : null}
    </>
  );
}
