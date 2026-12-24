"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff, Database, FileQuestion, Hourglass, HardDrive, Loader, LogIn, LogOut, Map as MapIcon, RotateCcw, Server, Sparkles, TriangleAlert, WifiOff } from "lucide-react";
import { sampleState } from "@/lib/dashboard/seed";
import { refreshMemory, replaceState, setTour, simulateSaveFailure, useDashboardState } from "@/lib/dashboard/store";
import { forgetLocalCopy, localPreview, resumeServer, setServerPlan, startLocalPreview, useSyncStatus } from "@/lib/dashboard/sync";
import { closeSampleAccount, openSampleAccount, sampleAccountOpen } from "@/lib/dashboard/sampleAccount";
import type { PlanTier } from "@/lib/dashboard/types";
import { cn } from "@/lib/cn";
import { simulateOffline, simulatingOffline, useConnection } from "@/lib/dashboard/connection";

/*
 * "Dane" — the dashboard's preview controls in the dev panel (localhost
 * only): which plan the student is on, a filled sample history
 * (lib/dashboard/seed.ts), a fresh start from the onboarding, and the tour
 * on demand. They act on the same local store the dashboard reads, so every
 * state of every page can be reached in a click. On every page it also opens
 * the sample account (D2, lib/dashboard/sampleAccount.ts); outside /dashboard
 * that is its only row.
 */

export function DashboardPreviewMenu({ pill, inDashboard }: { pill: string; inDashboard: boolean }) {
  const router = useRouter();
  const state = useDashboardState();
  const sync = useSyncStatus();
  const [open, setOpen] = useState(false);
  const connection = useConnection();
  const ref = useRef<HTMLDivElement>(null);
  // Read from the cookie as the menu opens (never during the server render).
  const [sampleOpen, setSampleOpen] = useState(false);
  // The switch refused: this account's plan comes from its Stripe subscription (PAY4).
  const [planFromStripe, setPlanFromStripe] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    const onPointer = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const row = "flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-charcoal transition-colors hover:bg-canvas-muted";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => {
          if (!open) setSampleOpen(sampleAccountOpen());
          setOpen(!open);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Dane podglądu panelu (tylko localhost)"
        className={pill}
      >
        <Database className="size-4" strokeWidth={1.75} aria-hidden />
        Dane
      </button>
      {open ? (
        <div role="dialog" aria-label="Dane podglądu panelu" className="absolute bottom-12 right-0 w-80 rounded-xl border border-ash bg-white p-2 shadow-xl">
          <div className="px-2 pb-2 pt-1">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-charcoal">Podgląd panelu</p>
              <p className="text-xs text-fog">Tylko localhost</p>
            </div>
            {sampleOpen ? <p className="mt-0.5 text-xs text-fog">Konto przykładowe</p> : null}
          </div>
          <button
            type="button"
            className={row}
            onClick={() => {
              setOpen(false);
              void (sampleOpen ? closeSampleAccount() : openSampleAccount());
            }}
          >
            {sampleOpen ? <LogOut className="size-4 text-steel" strokeWidth={1.75} aria-hidden /> : <LogIn className="size-4 text-steel" strokeWidth={1.75} aria-hidden />}
            {sampleOpen ? "Zamknij konto przykładowe" : "Otwórz konto przykładowe"}
          </button>
          {inDashboard ? (
            <>
              <p className="border-t border-ash px-2 pb-1.5 pt-2 text-xs font-medium text-fog">Plan</p>
              <div className="mx-2 mb-2 grid grid-cols-3 gap-1 rounded-lg bg-paper-mist p-0.5">
                {(["free", "pro", "max"] as PlanTier[]).map((plan) => (
                  <button key={plan} type="button" onClick={() => void setServerPlan(plan).then((outcome) => setPlanFromStripe(outcome === "from-stripe"))} className={cn("h-8 cursor-pointer rounded-md text-xs font-medium capitalize transition-colors", state.plan === plan ? "bg-white text-charcoal shadow-subtle ring-1 ring-ash" : "text-steel hover:text-charcoal")}>
                    {plan}
                  </button>
                ))}
              </div>
              {planFromStripe ? <p className="-mt-1 px-2 pb-2 text-xs text-steel">Plan z subskrypcji Stripe</p> : null}
              <div className="border-t border-ash pt-1.5">
                <button
                  type="button"
                  className={cn(row, "disabled:cursor-default disabled:opacity-50")}
                  // Not over an onboarding under way on the server's rows: its answers would stay in this browser.
                  disabled={sync !== "off" && state.onboarding === "pending"}
                  onClick={() => {
                    // A preview in this browser only: the server's rows stay as they are (lib/dashboard/sync.ts).
                    startLocalPreview();
                    replaceState(sampleState(state.plan));
                    refreshMemory();
                    setOpen(false);
                    router.push("/dashboard");
                  }}
                >
                  <Sparkles className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Wczytaj przykładową historię
                </button>
                {sync === "off" && localPreview() ? (
                  <button type="button" className={row} onClick={resumeServer}>
                    <Server className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                    Dane z serwera
                  </button>
                ) : null}
                <StartOver className={row} />
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    setTour("running");
                    setOpen(false);
                    router.push("/dashboard");
                  }}
                >
                  <MapIcon className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Uruchom przewodnik
                </button>
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    setOpen(false);
                    router.push("/dashboard/dev-error");
                  }}
                >
                  <TriangleAlert className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Pokaż stronę błędu
                </button>
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    setOpen(false);
                    router.push("/dashboard/nie-ma-takiej-strony");
                  }}
                >
                  <FileQuestion className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Pokaż stronę 404
                </button>
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    setOpen(false);
                    router.push("/dashboard/dev-loading");
                  }}
                >
                  <Loader className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Pokaż ładowanie
                </button>
                <button
                  type="button"
                  className={row}
                  aria-pressed={connection !== "online"}
                  // The dashboard's one connection state (E8): down at once, or a probe to come back.
                  onClick={() => simulateOffline(!simulatingOffline())}
                >
                  <WifiOff className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Przełącz tryb offline
                </button>
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    setOpen(false);
                    simulateSaveFailure();
                  }}
                >
                  <HardDrive className="size-4 text-steel" strokeWidth={1.75} aria-hidden />
                  Symuluj brak miejsca
                </button>
                {/* The data source's dev conditions (lib/dashboard/data/source.ts): every read waits 1.2s, or fails — for the skeletons and the retry line. */}
                <DataFlag flag="devSlowData" label="Wolne dane" icon={<Hourglass className="size-4 text-steel" strokeWidth={1.75} aria-hidden />} className={row} />
                <DataFlag flag="devDataError" label="Błąd danych" icon={<CloudOff className="size-4 text-steel" strokeWidth={1.75} aria-hidden />} className={row} />
              </div>
              <p className="px-2 pb-1 pt-2 text-[11px] leading-4 text-fog">Dane są tylko w tej przeglądarce (localStorage).</p>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** What the browser remembers about paying and an unfinished onboarding (lib/dashboard/stripeSync.ts, onboardingProfile.ts). */
const PAYMENT_KEYS = ["examax:checkout-opened", "examax:portal-opened", "examax:stripe-synced", "examax:plan-change-processing", "examax:onboarding-profile"];

/**
 * The one way to start over: the open account's payments wiped (POST /api/dev/reset-payments), a local preview and this
 * browser's copy dropped, and the onboarding opened on the server's rows, as for a new student. Asks once more first.
 */
function StartOver({ className }: { className: string }) {
  const [step, setStep] = useState<"idle" | "sure" | "working" | "failed">("idle");
  const reset = async () => {
    if (step !== "sure") return setStep("sure");
    setStep("working");
    const done = await fetch("/api/dev/reset-payments", { method: "POST" }).then((response) => response.ok, () => false);
    if (!done) return setStep("failed");
    for (const key of PAYMENT_KEYS) {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    }
    forgetLocalCopy();
    window.location.assign("/dashboard/onboarding");
  };
  return (
    <>
      <button type="button" className={cn(className, "disabled:cursor-default disabled:opacity-50")} disabled={step === "working"} onClick={() => void reset()}>
        <RotateCcw className="size-4 shrink-0 text-steel" strokeWidth={1.75} aria-hidden />
        {step === "working" ? "Zaczynam od nowa…" : step === "sure" ? "Na pewno? Kliknij ponownie" : "Zacznij od nowa (onboarding)"}
      </button>
      {step === "failed" ? <p role="status" className="px-2.5 pb-2 text-xs text-steel">Nie udało się zacząć od nowa</p> : null}
    </>
  );
}

/** A dev condition of the data source, on or off for this tab: a dataset flag on <html>. */
function DataFlag({ flag, label, icon, className }: { flag: "devSlowData" | "devDataError"; label: string; icon: React.ReactNode; className: string }) {
  const [on, setOn] = useState(false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={className}
      onClick={() => {
        const root = document.documentElement;
        if (root.dataset[flag] === "1") delete root.dataset[flag];
        else root.dataset[flag] = "1";
        setOn(root.dataset[flag] === "1");
      }}
    >
      {icon}
      {label}
      <span className={cn("ml-auto text-xs", on ? "font-medium text-charcoal" : "text-fog")}>{on ? "wł." : "wył."}</span>
    </button>
  );
}
