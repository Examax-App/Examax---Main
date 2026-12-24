"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, RotateCcw } from "lucide-react";
import { PageGlow, PageGrid } from "@/components/dashboard/PageGlow";
import { Button, ButtonLink } from "@/components/dashboard/ui";
import { ReportSheet } from "@/components/dashboard/HelpDialogs";
import { ErrorPage } from "@/components/ui/ErrorPage";
import { BrandMark } from "@/components/ui/BrandMark";
import { resetHops, signOutAndLeave } from "@/lib/dashboard/session";

/*
 * The panel's own error and not-found screens (never Next's default): the
 * onboarding's faint grid and aurora in the brand blue, the Examax mark,
 * one heading, one line, the way out. In development the error's digest is
 * shown small, for the report. Inside the shell "Zgłoś problem" opens the
 * panel's own report sheet (PanelErrorScreen); without it (the shell itself
 * failed) it is a link to support.
 */

type ErrorScreenProps = { title: string; line: string; reset?: () => void; back?: { href: string; label: string }; digest?: string };

const QUIET_LINK = "mt-5 rounded-sm text-sm text-steel underline decoration-ash underline-offset-4 outline-none transition-colors hover:text-charcoal hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-electric-blue/50";

export function ErrorScreen({ title, line, reset, back = { href: "/dashboard", label: "Wróć do Startu" }, digest, onReport }: ErrorScreenProps & { onReport?: () => void }) {
  return (
    <ErrorPage
      title={title}
      line={line}
      className="min-h-[calc(100dvh-4rem)]"
      actions={
        <>
          {reset ? (
            <Button icon={RotateCcw} onClick={reset}>
              Spróbuj ponownie
            </Button>
          ) : null}
          <ButtonLink href={back.href} variant={reset ? "secondary" : "primary"}>
            {back.label}
          </ButtonLink>
        </>
      }
    >
      {onReport ? (
        <button type="button" onClick={onReport} className={QUIET_LINK}>
          Zgłoś problem
        </button>
      ) : (
        <Link href="/contact/support" className={QUIET_LINK}>
          Zgłoś problem
        </Link>
      )}
      {digest && process.env.NODE_ENV !== "production" ? <p className="mt-6 font-mono text-[11px] text-fog">{digest}</p> : null}
    </ErrorPage>
  );
}

/** The error screen inside the shell, where "Zgłoś problem" opens the help menu's report sheet. */
export function PanelErrorScreen(props: ErrorScreenProps) {
  const [reporting, setReporting] = useState(false);
  return (
    <>
      <ErrorScreen {...props} onReport={() => setReporting(true)} />
      <ReportSheet open={reporting} onClose={() => setReporting(false)} />
    </>
  );
}

/**
 * A valid session whose account couldn't be loaded, or a redirect loop the tab stopped (F0, 2 Dec 2026): one calm
 * page instead of a half-loaded dashboard, a raw error or /login. Retry goes through the entry again; sign-out is the
 * account menu's (this browser's data released, then lib/auth's own sign-out to "/"). A connection that comes back
 * retries by itself.
 */
export function AccountFailureScreen() {
  const [busy, setBusy] = useState<"retry" | "out" | null>(null);
  const retry = () => {
    setBusy("retry");
    resetHops();
    window.location.replace("/dashboard/enter?retry=1");
  };
  useEffect(() => {
    if (busy) return;
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [busy]);
  return (
    <div className="relative isolate flex min-h-dvh items-center justify-center overflow-hidden bg-white px-6 py-16">
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        <PageGrid />
        <PageGlow tint="#2563eb" />
      </div>
      <div role="alert" className="flex max-w-md flex-col items-center text-center">
        <span aria-hidden className="grid size-14 place-items-center rounded-2xl bg-[#0a0a0a] text-[#ffffff] shadow-[0_0_0_6px_var(--color-white),0_0_0_7px_var(--color-ash)]">
          <BrandMark className="h-5 w-auto" />
        </span>
        <h1 className="mt-8 text-balance text-2xl font-semibold tracking-[-0.01em] text-charcoal">Nie udało się wczytać konta.</h1>
        <div className="mt-7 flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Button
            icon={busy === "retry" ? Loader2 : RotateCcw}
            aria-busy={busy === "retry"}
            disabled={busy !== null}
            className={busy === "retry" ? "[&_svg]:animate-spin" : undefined}
            onClick={retry}
          >
            Spróbuj ponownie
          </Button>
          <Button
            variant="secondary"
            icon={busy === "out" ? Loader2 : undefined}
            aria-busy={busy === "out"}
            disabled={busy !== null}
            className={busy === "out" ? "[&_svg]:animate-spin" : undefined}
            onClick={() => {
              setBusy("out");
              resetHops();
              void signOutAndLeave();
            }}
          >
            Wyloguj się
          </Button>
        </div>
      </div>
    </div>
  );
}
