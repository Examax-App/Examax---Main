"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * The tab's account, kept honest (E4, 1 Dec 2026). The dashboard acts for the signed-in account; when that changes
 * under an open tab, the tab never keeps showing the old account:
 *
 *   - the account was deleted elsewhere → this browser's Examax data is released, then /auth/deleted;
 *   - the session expired or was ended → /login?next=<this page>. The data stays, so unsaved input is still there after
 *     signing back in;
 *   - another tab signed in as someone else → this tab reloads into that account.
 *
 * It's noticed on the next request that answers 401, or an empty 404 confirmed by the session route (the data layer), when the tab comes back
 * into view (a /api/dashboard/session check), or from another tab through a storage event.
 */

const SIGNAL_KEY = "examax:dashboard:signed-out";
const OWNER_KEY = "examax:dashboard:owner";
/** Kept on release: the dev switch for the server sync, not account data. */
const KEEP = new Set(["examax:dashboard:sync"]);

type Reason = "expired" | "deleted";

let leaving = false;
/** Whether this tab is on its way out: what sign-out released must not be written back. */
export const isLeaving = () => leaving;

/* ── The loop breaker (F0, 2 Dec 2026) ───────────────────────────────────── */

const HOPS_KEY = "examax:dashboard:hops";
const HOP_WINDOW_MS = 10_000;
const HOP_LIMIT = 2;
let stuck = false;
const stuckListeners = new Set<() => void>();

/**
 * Every automatic full-page move the dashboard makes goes through here. More than two in ten seconds is a loop (the
 * page and the server disagreeing): the tab stops and shows "Nie udało się wczytać konta." instead of moving again.
 */
export function autoReplace(url: string) {
  let hops: number[] = [];
  try {
    hops = (JSON.parse(window.sessionStorage.getItem(HOPS_KEY) ?? "[]") as number[]).filter((at) => Date.now() - at < HOP_WINDOW_MS);
  } catch {}
  if (hops.length >= HOP_LIMIT) {
    stuck = true;
    leaving = false;
    for (const listener of stuckListeners) listener();
    return false;
  }
  try {
    window.sessionStorage.setItem(HOPS_KEY, JSON.stringify([...hops, Date.now()]));
  } catch {}
  window.location.replace(url);
  return true;
}

/** Clears the count (the failure screen's "Spróbuj ponownie"). */
export function resetHops() {
  try {
    window.sessionStorage.removeItem(HOPS_KEY);
  } catch {}
}

/** Whether the tab stopped a redirect loop. */
export function useStuck() {
  return useSyncExternalStore(
    (listener) => {
      stuckListeners.add(listener);
      return () => stuckListeners.delete(listener);
    },
    () => stuck,
    () => false,
  );
}

/** Removes every piece of Examax data this browser keeps (the store's copies, the outbox, drafts, the bank cache). */
export function releaseLocalData() {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => !!key && key.startsWith("examax:") && !KEEP.has(key));
      for (const key of keys) storage.removeItem(key);
    } catch {
      // Storage unavailable: nothing kept to release.
    }
  }
}

function leave(reason: Reason, tell = true) {
  if (leaving) return;
  leaving = true;
  if (tell) {
    try {
      window.localStorage.setItem(SIGNAL_KEY, JSON.stringify({ reason, at: Date.now() }));
    } catch {}
  }
  if (reason === "deleted") {
    // The account is gone on Main: its examax-dev copy goes too (the route checks the id instead of trusting it).
    let id: string | null = null;
    try {
      id = window.localStorage.getItem(OWNER_KEY);
    } catch {}
    if (id && process.env.NODE_ENV === "development") void fetch("/api/dashboard/account/forget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }), keepalive: true }).catch(() => undefined);
    releaseLocalData();
    window.location.replace("/auth/deleted");
    return;
  }
  const next = `${window.location.pathname}${window.location.search}`;
  autoReplace(`/login?next=${encodeURIComponent(next.startsWith("/dashboard") ? next : "/dashboard")}`);
}

/**
 * Kept when another account takes this browser over (E4, 2 Dec): each account's own store copy and outbox (E8)
 * (keyed by its id), the owner and sign-out signals, the sync switch, the shared paper bank cache and the zoom setting
 * (this device's, not an account's).
 */
const KEEP_ON_SWITCH = [/^examax:dashboard:v1:/, /^examax:dashboard:outbox:/, /^examax:dashboard:answers:/, /^examax:dashboard:pending-settings:/, /^examax:dashboard:owner$/, /^examax:dashboard:signed-out$/, /^examax:dashboard:sync$/, /^examax:bank-papers:/, /^examax:zoom:/];

/**
 * Another account now owns this browser: the previous account's loose data (drafts, the builder's state, notices read,
 * pending share, the tutor's groups…) is released, so the new account never sees it. Its keyed copies stay for its return.
 */
export function releasePreviousAccountData() {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => !!key && key.startsWith("examax:") && !KEEP_ON_SWITCH.some((keep) => keep.test(key)));
      for (const key of keys) storage.removeItem(key);
    } catch {
      // Storage unavailable: nothing kept to release.
    }
  }
}

/** This tab signs out on purpose (the account menu): its data is released and every other tab leaves too. */
export function signOutHere() {
  leaving = true;
  try {
    window.localStorage.setItem(SIGNAL_KEY, JSON.stringify({ reason: "expired", at: Date.now() }));
  } catch {}
  releaseLocalData();
}

/**
 * "Wyloguj się" anywhere in the dashboard (F-round, 2 Dec 2026): this browser's data released (other tabs follow), the
 * session ended in the browser (Supabase's own client, scope local as lib/auth's signOut), then ONE full navigation to
 * "/". No server action runs while a dashboard page is mounted, so nothing re-renders signed out on the way (the site's
 * 404 flashed). The dev tool student has no account: straight to "/". `to` is "/login" for "Zaloguj się na inne konto".
 */
export async function signOutAndLeave(to: "/" | "/login" = "/") {
  signOutHere();
  // The dev-only name is compiled out of production (NODE_ENV is inlined at build time, B0).
  if (!(process.env.NODE_ENV === "development" && document.cookie.split("; ").includes("examax-dev-student=1"))) {
    try {
      const { createClient } = await import("@/lib/supabase/client");
      await createClient().auth.signOut({ scope: "local" });
    } catch {
      // Main didn't answer: the local session is cleared by the client anyway; the page still leaves.
    }
  }
  window.location.replace(to);
}

/** A dashboard request answered 404 with nothing in it: maybe signed out. The session route decides. */
export function checkSession() {
  if (typeof window === "undefined" || leaving) return;
  let own: string | null = null;
  try {
    own = window.localStorage.getItem(OWNER_KEY);
  } catch {}
  void check(own);
}

/** A dashboard request answered 401: the reason from its body ("account_deleted" or anything else). */
export function reportSignedOut(message?: string | null) {
  if (typeof window === "undefined") return;
  leave(message === "account_deleted" ? "deleted" : "expired");
}

async function check(ownId: string | null) {
  try {
    const response = await fetch("/api/dashboard/session", { cache: "no-store", credentials: "same-origin" });
    // Signed out is an empty 404 (nothing reveals the dashboard, E4); a deleted account's session is told "account_deleted".
    if (response.status === 401 || response.status === 404) {
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      reportSignedOut(body?.message);
      return;
    }
    if (!response.ok || !ownId) return;
    const { userId } = (await response.json()) as { userId?: string };
    // Someone else is signed in now (another tab): start again as them, never showing this account's page.
    if (userId && userId !== ownId && !leaving) {
      leaving = true;
      autoReplace("/dashboard");
    }
  } catch {
    // Offline or the server didn't answer: not a sign-out.
  }
}

/**
 * Whether this browser still holds a session (F2, 6 Dec 2026): Main's session cookie (sb-…-auth-token, set readable by
 * @supabase/ssr), or the dev tool student's cookie. Read from document.cookie, so asking costs nothing.
 */
function holdsSession() {
  const names = document.cookie.split("; ").map((pair) => pair.split("=")[0]);
  return (process.env.NODE_ENV === "development" && names.includes("examax-dev-student")) || names.some((name) => /^sb-.+-auth-token(\.\d+)?$/.test(name));
}

/**
 * A click on a link inside the panel with no session left (F2): the proxy would answer the site's 404 for the next
 * page, as for a typed address. Inside a mounted dashboard the student is sent to /login?next=<this page> instead, in
 * one navigation. Typed addresses never pass through here, so they stay the 404.
 */
function guardClicks(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = (event.target as Element | null)?.closest?.("a[href]");
  if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self")) return;
  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith("/dashboard")) return;
  if (holdsSession()) return;
  event.preventDefault();
  event.stopPropagation();
  leave("expired");
}

/** Watches the tab's account: on coming back into view, and when another tab signs out or switches the account. */
export function useSessionWatch(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const own = () => {
      try {
        return window.localStorage.getItem(OWNER_KEY);
      } catch {
        return null;
      }
    };
    const ownId = own();
    const onVisible = () => {
      if (document.visibilityState === "visible") void check(own() ?? ownId);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SIGNAL_KEY && event.newValue) {
        const reason = (JSON.parse(event.newValue) as { reason?: Reason }).reason;
        leave(reason === "deleted" ? "deleted" : "expired", false);
      } else if (event.key === OWNER_KEY && event.newValue && ownId && event.newValue !== ownId) {
        void check(ownId);
      }
    };
    // Back after signing out (F2): a dashboard page restored from the back/forward cache with no session left goes to
    // "/" at once, before anything on it can be used; with a session it's checked like a tab coming back into view.
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      if (!holdsSession()) {
        leaving = true;
        window.location.replace("/");
        return;
      }
      // The page left once (a sign-out elsewhere, a checkout): restored, it's live again and may leave again.
      leaving = false;
      void check(own() ?? ownId);
    };
    window.addEventListener("pageshow", onShow);
    document.addEventListener("click", guardClicks, true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("pageshow", onShow);
      document.removeEventListener("click", guardClicks, true);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("storage", onStorage);
    };
  }, [enabled]);
}
