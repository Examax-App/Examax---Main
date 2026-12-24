"use client";

import { useDashboardRouter } from "@/lib/dashboard/navigation";
import { usePlanChangeOutcome } from "@/lib/dashboard/planChange";
import type { Appearance } from "@/lib/dashboard/types";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { syncPlan } from "@/lib/dashboard/syncPlan";
import { warmRemoteTutor } from "@/lib/dashboard/ai/remote";
import { leaveLocalPreviewForAccount, localPreview, onSyncNotice, resumeServer, startSync, useSyncStatus } from "@/lib/dashboard/sync";
import { NeedsConnectionPage, OfflineBanner, useHeldNavigation } from "@/components/dashboard/OfflineBanner";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { TrainingBuilderProvider } from "@/components/dashboard/TrainingBuilderProvider";
import { Toast, useToast, type ToastTone } from "@/components/ui/Toast";
import { LimitToast } from "@/components/dashboard/PracticeLimit";
import type { PracticeRefusal } from "@/lib/dashboard/limits";
import { isFocusPath } from "@/lib/dashboard/nav";
import { healPush } from "@/lib/dashboard/push";
import { handInExpiredSittings } from "@/lib/dashboard/data/source";
import { keepPendingShare, onSaveFailure, takePendingShare, runDueRoutines, useDashboardState, useHydrated } from "@/lib/dashboard/store";
import { useMediaQuery } from "@/lib/hooks";
import { tierPlans } from "@/lib/pricing";
import { autoReplace, useSessionWatch, useStuck } from "@/lib/dashboard/session";
import { AccountFailureScreen } from "@/components/dashboard/ErrorScreen";
import { EntryScreen } from "@/components/dashboard/EntryScreen";
import { markArrived } from "@/components/dashboard/RouteLoading";
import { cn } from "@/lib/cn";
import { useArrowNavigation } from "@/components/dashboard/kit";

/*
 * The shell's overlays load as their own chunks (2c, 2 Dec 2026), out of every page's import graph: the assistant
 * once the page is ready, the passkey notice and the tour only when they show.
 */
const Assistant = dynamic(() => import("@/components/dashboard/ai/Assistant").then((module) => module.Assistant), { ssr: false });
const PasskeyAnnouncement = dynamic(() => import("@/components/dashboard/PasskeyAnnouncement").then((module) => module.PasskeyAnnouncement), { ssr: false });
const Tour = dynamic(() => import("@/components/dashboard/Tour").then((module) => module.Tour), { ssr: false });

/*
 * The dashboard's frame: a grey canvas, the sidebar on the left, and the page as a white
 * sheet with 12px corners, 8px clear of the canvas edge. The sheet scrolls
 * on its own, so the sidebar never moves.
 *
 * Below 1024px the sidebar becomes a drawer: it slides in over a blurred,
 * dimmed page from the button in each page's header, closes on the backdrop,
 * on Escape and on every navigation, and holds the page still while open.
 *
 * Around the pages it runs what the whole dashboard shares:
 *
 *   The store      pages render once the student's saved state is in
 *                  (lib/dashboard/store.ts), never against an empty one.
 *   Focus pages    onboarding, a practice session and a sitting take the
 *                  whole window, without the sidebar or the assistant.
 *   First visit    a new account goes to the onboarding; after it, the
 *                  passkey suggestion and the guided tour (§5, §8).
 *   Routines       due ones run when the dashboard opens (§67).
 *   Appearance     light, dark or the system's (§78), set on <html> so
 *                  dialogs and menus portalled to <body> follow it.
 *   The assistant  Korepetytor AI in the bottom-right corner (§65).
 *   Nowy trening   the training builder, opened over any page
 *                  (components/dashboard/TrainingBuilder.tsx).
 */

type DashboardContextValue = {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean | ((open: boolean) => boolean)) => void;
  notify: (message: string, tone?: ToastTone) => void;
  /** A practice start refused by the plan's limits: the calm limit line as a toast (PracticeLimit.tsx). */
  notifyLimit: (refusal: PracticeRefusal) => void;
  /** Payments are switched off: the plans are shown, but none can be bought. */
  purchasesPaused: boolean;
};

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard() {
  const value = useContext(DashboardContext);
  if (!value) throw new Error("useDashboard must be used inside <DashboardShell>.");
  return value;
}

/** Whether Settings › Wygląd has the dashboard dark right now — for what CSS alone cannot switch (a canvas, a beam). */
export function useDashboardDark() {
  const state = useDashboardState();
  const hydrated = useHydrated();
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  return hydrated && (state.settings.appearance === "dark" || (state.settings.appearance === "system" && prefersDark));
}

/**
 * Applies Settings › Wygląd while the dashboard is open: the theme, and Dostępność's text size and motion. `known` is
 * false until the student's own settings are in: `appearance` is then the arrival's, and isn't kept for the next one.
 */
function useAppearance(appearance: Appearance, known: boolean) {
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const dark = appearance === "dark" || (appearance === "system" && prefersDark);
  const { textSize, reduceMotion } = useDashboardState().settings;
  useEffect(() => {
    const root = document.documentElement;
    if (textSize === "large") root.dataset.dashboardText = "large";
    else delete root.dataset.dashboardText;
    if (reduceMotion) root.dataset.dashboardMotion = "reduce";
    else delete root.dataset.dashboardMotion;
    return () => {
      delete root.dataset.dashboardText;
      delete root.dataset.dashboardMotion;
    };
  }, [textSize, reduceMotion]);
  useEffect(() => {
    if (!known) return;
    // Mirrored for the next arrival's screen: the server's (app/dashboard/layout.tsx) and the one the site's button puts up
    // (EnterButton.tsx), so it is readable on the whole site (ENTER); display only. The old one, kept to /dashboard, goes.
    document.cookie = "examax-theme=; path=/dashboard; max-age=0; samesite=lax";
    document.cookie = `examax-theme=${appearance}; path=/; max-age=31536000; samesite=lax`;
  }, [appearance, known]);
  // Before the paint: the page an arrival lands on is never shown for a frame in the other theme.
  useLayoutEffect(() => {
    const root = document.documentElement;
    // Rules for the dashboard alone, its portalled dialogs included (globals.css: the fields' size on touch screens).
    root.dataset.dashboard = "";
    if (dark) root.dataset.dashboardTheme = "dark";
    else delete root.dataset.dashboardTheme;
    return () => {
      delete root.dataset.dashboard;
      delete root.dataset.dashboardTheme;
    };
  }, [dark]);
}

/** What /dashboard/enter passes on, in /welcome's own words. */
const ENTRY_NOTICES: Record<string, string> = {
  verified: "Adres e-mail został pomyślnie zweryfikowany.",
  "email-change": "Adres e-mail został zmieniony.",
  "email-change-pending": "Potwierdź zmianę także w wiadomości wysłanej na drugi adres.",
};

export function DashboardShell({
  children,
  pendingOnboarding = false,
  arrivalTheme = "light",
  purchasesPaused = false,
  serverEntry = null,
}: {
  children: React.ReactNode;
  /** The server read the account's onboarding as pending (E4): every page but the onboarding sends the student there. */
  pendingOnboarding?: boolean;
  purchasesPaused?: boolean;
  /** The theme until the student's own settings are here: the account's, as the server read it (E4). */
  arrivalTheme?: "light" | "dark" | "system";
  /** A real account's state as the server read it (F0); null for the dev tool student, whose browser copy decides. */
  serverEntry?: "pending" | "done" | "skipped" | "failed" | null;
}) {
  const account = serverEntry !== null;
  // A real account never opens on the dev tool's sample preview (F0): cleared before the sync's first read.
  useState(() => {
    if (account && typeof window !== "undefined") leaveLocalPreviewForAccount();
  });
  const stuck = useStuck();
  const pathname = usePathname();
  const router = useDashboardRouter();
  const state = useDashboardState();
  const hydrated = useHydrated();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState(pathname);
  const { toast, show, dismiss } = useToast();
  const [limit, setLimit] = useState<(PracticeRefusal & { id: number }) | null>(null);
  const limitTimer = useRef<number | undefined>(undefined);
  const focus = isFocusPath(pathname);
  // Arrow keys between the rail, the panel and the page (kit.tsx); off in the sitting and the onboarding.
  useArrowNavigation(!focus);

  // A navigation closes the drawer (dub does the same on every path change).
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    if (sidebarOpen) setSidebarOpen(false);
  }

  const drawerOpen = sidebarOpen && !isDesktop;

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setSidebarOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  const notify = useCallback((message: string, tone: ToastTone = "success") => show(message, tone), [show]);
  // A conversation deleted on another device while it was open here (lib/dashboard/store.ts).
  useEffect(() => {
    const gone = () => notify("Ta rozmowa została usunięta.");
    window.addEventListener("examax:chat-gone", gone);
    return () => window.removeEventListener("examax:chat-gone", gone);
  }, [notify]);
  // One message at a time: whichever came last shows (both ids are their time). The limit line stays a little longer so its link can be reached.
  const notifyLimit = useCallback(
    (refusal: PracticeRefusal) => {
      dismiss();
      window.clearTimeout(limitTimer.current);
      setLimit({ ...refusal, id: Date.now() });
      limitTimer.current = window.setTimeout(() => setLimit(null), 6000);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dismiss is a fresh closure each render over stable state
    [],
  );
  useEffect(() => () => window.clearTimeout(limitTimer.current), []);
  const shownLimit = limit && (!toast || limit.id > toast.id) ? limit : null;
  const value = useMemo(() => ({ sidebarOpen, setSidebarOpen, notify, notifyLimit, purchasesPaused }), [sidebarOpen, notify, notifyLimit, purchasesPaused]);

  // A save that fails (storage full or blocked) is said once, never swallowed.
  useEffect(() => {
    let told = false;
    return onSaveFailure(() => {
      if (told) return;
      told = true;
      notify("Nie udało się zapisać postępu. Sprawdź miejsce w przeglądarce.", "error");
    });
  }, [notify]);
  // Back from a link in an e-mail (/dashboard/enter): said once, then out of the address, so a reload doesn't repeat it.
  useEffect(() => {
    const url = new URL(window.location.href);
    const message = ENTRY_NOTICES[url.searchParams.get("notice") ?? ""];
    if (!message) return;
    url.searchParams.delete("notice");
    window.history.replaceState(window.history.state, "", url);
    notify(message);
  }, [notify]);
  // A plan change's payment still settling, or refused at the bank (PAY6), on whatever page the student is.
  usePlanChangeOutcome(notify);
  // The outbox's two notices (E8): a cap reached offline, or changes the server refused after reconnecting.
  useEffect(() => onSyncNotice((message) => notify(message, "error")), [notify]);
  // A page that needs the server, asked for offline (E8): held, with its calm state in the content panel.
  const heldNavigation = useHeldNavigation();
  // The student's rows on the server (E2): until the first snapshot is in, the views wait on the skeleton; if it doesn't come, this browser's copy is shown.
  const sync = useSyncStatus();
  // The tab's account stays the signed-in one: a sign-out, expiry or deletion elsewhere moves this tab on (E4).
  useSessionWatch(hydrated);
  const syncing = sync === "loading";
  // The browser's copy may be empty (a first sign-in here) or another day's, so its theme waits for the server's settings.
  const settingsKnown = hydrated && (sync === "server" || sync === "off" || (sync === "local" && !account));
  const theme = settingsKnown ? state.settings.appearance : arrivalTheme;
  useAppearance(theme, settingsKnown);

  // A new account starts with the onboarding (§6).
  // For a real account the server decides (F0): its layout read "pending", so no page of the dashboard is drawn (23 Dec
  // 2026) until this tab sees the onboarding done. The browser's copy alone never moves it, which looped when the two
  // disagreed. The dev tool student keeps the browser's decision.
  const pendingHere = !syncing && state.onboarding === "pending";
  const needsOnboarding = serverEntry !== "failed" && !stuck && hydrated && (account ? pendingOnboarding && (syncing || pendingHere) : pendingHere) && !pathname.startsWith("/dashboard/onboarding");
  useEffect(() => {
    if (!needsOnboarding) return;
    // A share link opened first waits out the onboarding, which then opens it (OnboardingView's finish).
    const shared = pathname === "/dashboard/training/new" ? new URLSearchParams(window.location.search).get("t") : null;
    if (shared) keepPendingShare(shared);
    // A full replace: a client navigation would paint the dashboard's loading skeleton on the way (E4, one arrival screen).
    autoReplace("/dashboard/onboarding");
  }, [needsOnboarding, pathname]);
  // An account's onboarding never runs in the dev panel's sample preview, whose answers stay in this browser (23 Dec
  // 2026): one reached from it by a client navigation opens again on the server's rows, before its first step is shown.
  const previewing = hydrated && account && sync === "off" && pathname.startsWith("/dashboard/onboarding") && localPreview();
  useEffect(() => {
    if (previewing) resumeServer();
  }, [previewing]);
  // Pending since this page was opened (another tab or device started again): the server is asked once more, and decides.
  const askedAgain = useRef(false);
  const pendingSince = account && !pendingOnboarding && sync === "server" && pendingHere;
  useEffect(() => {
    if (!pendingSince || askedAgain.current) return;
    askedAgain.current = true;
    router.refresh();
  }, [pendingSince, router]);
  // A finished account that opens the onboarding's address (a bookmark, the back button) goes to Start instead (E4).
  // Only on arrival, once the server's state is in: the onboarding's own finish navigates on by itself.
  const arrived = useRef(false);
  useEffect(() => {
    if (account || serverEntry === "failed" || stuck || !hydrated || syncing || arrived.current) return;
    arrived.current = true;
    // A full replace: a router.replace this early is lost to the onboarding's own history.replaceState on mount.
    if (state.onboarding !== "pending" && pathname.startsWith("/dashboard/onboarding")) autoReplace("/dashboard");
  }, [account, serverEntry, stuck, hydrated, syncing, state.onboarding, pathname]);

  // Due routines run once when the dashboard opens — but never into a sitting: an exam is a focus mode, so they (and their toast) wait until the student leaves it.
  const ranRoutines = useRef(false);
  const sitting = /^\/dashboard\/simulations\/attempt\/[^/]+$/.test(pathname);
  useEffect(() => {
    if (!hydrated || syncing || ranRoutines.current || sitting) return;
    ranRoutines.current = true;
    void handInExpiredSittings().then((handed) => handed && notify("Czas symulacji minął — arkusz został oddany."));
    const ran = runDueRoutines();
    if (ran.length) notify(ran.length === 1 ? `Rutyna „${ran[0]}” przygotowała zadania.` : `Rutyny przygotowały zadania (${ran.length}).`);
  }, [hydrated, syncing, notify, sitting]);

  // This browser's push subscription, kept live on the server once per load (P2): only once the server's settings are
  // in, and only when a push switch is on and the permission was given before. Nothing is asked here.
  const pushSwitchOn = Object.values(state.settings.notifications).some((channels) => channels.push);
  useEffect(() => {
    if (hydrated && !syncing) void healPush(pushSwitchOn);
  }, [hydrated, syncing, pushSwitchOn]);

  // The student's own rows on the server (E2, development): loaded once, then every change is written through.
  // The AI route's availability is asked here too, inside the panel only (F2).
  useEffect(() => {
    void startSync();
    warmRemoteTutor();
  }, []);

  // The plan comes from Stripe when this student has a subscription there: once per opening, and again when the browser restores the page from Stripe.
  useEffect(() => {
    if (!hydrated) return;
    syncPlan();
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) syncPlan();
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, [hydrated]);

  const ready = hydrated && !syncing && !needsOnboarding;
  const launcher = ready && !pathname.startsWith("/dashboard/tutor");
  // From the first frame with content on, a route change shows its loading screen; on the arrival itself it stays empty (O3).
  useEffect(() => {
    if (ready) markArrived();
  }, [ready]);
  // Paid, the window closed, opened again: the server has finished the onboarding (its page) and Start says so, once.
  useEffect(() => {
    if (!ready || pathname !== "/dashboard" || !new URLSearchParams(window.location.search).has("paid")) return;
    window.history.replaceState(window.history.state, "", pathname);
    if (state.plan !== "free") notify(`Płatność przyjęta. Masz plan ${tierPlans.find((plan) => plan.id === state.plan)?.name}.`);
    const shared = takePendingShare();
    if (shared) router.push(`/dashboard/training/new?t=${shared}`);
  }, [ready, pathname, state.plan, notify, router]);
  // The passkey popup (F2): on Start only, and only once the server's answer is known. A browser that couldn't read the
  // server's copy ("local") doesn't know whether the student already dismissed it on another device, so it waits.
  const passkeyDue = ready && !focus && pathname === "/dashboard" && sync !== "local" && state.onboarding === "done" && state.passkeyPrompt === "pending";
  // The card marks itself shown as it appears (O2), which ends passkeyDue: it stays up until it closes, then never again.
  const [passkeyCard, setPasskeyCard] = useState<"waiting" | "open" | "closed">("waiting");
  if (passkeyDue && passkeyCard === "waiting") setPasskeyCard("open");
  const showPasskey = passkeyCard === "open";
  // On Start only: a student who leaves Start before it opens gets it the next time they land there.
  const showTour = ready && !focus && pathname === "/dashboard" && !showPasskey && state.tour !== "done";

  // F0: a valid session whose account didn't load (the server, or no first snapshot), or a loop the tab stopped.
  // Once hydrated: until then the arrival screen, which knows the theme from the first byte.
  if (hydrated && (serverEntry === "failed" || stuck || (account && sync === "local"))) {
    return (
      <DashboardContext.Provider value={value}>
        <AccountFailureScreen />
      </DashboardContext.Provider>
    );
  }

  // A full-page arrival (E4): until this browser's copy and the server's snapshot are in (and a pending account is on its
  // way to the onboarding), the one arrival screen, never the sidebar or a skeleton. Then the content fades in once.
  if (!hydrated || syncing || needsOnboarding || previewing) {
    return (
      <DashboardContext.Provider value={value}>
        <EntryScreen theme={theme} />
        <Toast toast={toast} />
      </DashboardContext.Provider>
    );
  }

  if (focus) {
    return (
      <DashboardContext.Provider value={value}>
        <TrainingBuilderProvider>
          <main id="main" className="entry-arrive min-h-dvh bg-white text-charcoal">
            <OfflineBanner />
            {heldNavigation.held ? <NeedsConnectionPage onRetry={heldNavigation.retry} /> : syncing ? <DashboardSkeleton /> : ready || pathname.startsWith("/dashboard/onboarding") ? (hydrated ? children : null) : null}
          </main>
        </TrainingBuilderProvider>
        <Toast toast={toast} />
        <LimitToast refusal={shownLimit} />
      </DashboardContext.Provider>
    );
  }

  return (
    <DashboardContext.Provider value={value}>
      <TrainingBuilderProvider>
        <a href="#main" className="sr-only z-[90] rounded-lg bg-white px-3 py-2 text-sm font-medium text-charcoal shadow-md focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
          Przejdź do treści
        </a>
        <div className="entry-arrive min-h-dvh w-full bg-[var(--dash-canvas)] text-charcoal lg:grid lg:grid-cols-[min-content_minmax(0,1fr)]">
          {/* The drawer's backdrop on small screens; the sidebar's column on large ones */}
          <div
            className={cn(
              "fixed inset-y-0 left-0 z-50 w-screen overscroll-contain transition-[background-color,backdrop-filter] duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:w-full lg:bg-transparent",
              drawerOpen ? "bg-[rgb(0_0_0/0.2)] backdrop-blur-sm" : "pointer-events-none bg-transparent lg:pointer-events-auto",
            )}
            onClick={(event) => {
              if (event.target === event.currentTarget) setSidebarOpen(false);
            }}
          >
            <div
              inert={!isDesktop && !sidebarOpen}
              className={cn(
                "pointer-events-auto relative h-full w-min max-w-full bg-[var(--dash-canvas)] transition-transform duration-300 motion-reduce:transition-none ease-[cubic-bezier(0.16,1,0.3,1)] lg:translate-x-0",
                !sidebarOpen && "-translate-x-full",
              )}
            >
              <Sidebar />
            </div>
          </div>

          <div className="h-dvh min-w-0 lg:py-2 lg:pr-2">
            {/* The main content panel: the offline banner at its top edge pushes the page down, never over it (E8). */}
            <div className="flex h-full flex-col overflow-hidden bg-white lg:rounded-cards">
              <OfflineBanner />
              {/* On phones and tablets the page ends with room for the tutor's launcher, so the last control scrolls clear of it. */}
              <main id="main" tabIndex={-1} data-arrow-area="main" className={cn("relative min-h-0 flex-1 overflow-y-auto overscroll-contain bg-white outline-none lg:rounded-cards", launcher && "max-lg:pb-[calc(5rem+env(safe-area-inset-bottom))]")}>
                {heldNavigation.held ? <NeedsConnectionPage onRetry={heldNavigation.retry} /> : ready ? children : syncing ? <DashboardSkeleton /> : null}
              </main>
            </div>
          </div>
        </div>
        {launcher ? <Assistant /> : null}
        {showPasskey ? <PasskeyAnnouncement onClose={() => setPasskeyCard("closed")} /> : null}
        {showTour ? <Tour /> : null}
      </TrainingBuilderProvider>
      {/* Over the first visit's tour (z-75), whose dimmed page would grey out what it says; else in its own place. */}
      <div className={showTour ? "relative z-[80]" : undefined}>
        <Toast toast={toast} raised />
      </div>
      <LimitToast refusal={shownLimit} raised />
    </DashboardContext.Provider>
  );
}
