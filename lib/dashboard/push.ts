"use client";

import { useEffect, useSyncExternalStore } from "react";

/*
 * Web Push in this browser (round E3): the service worker (public/sw.js, scope /dashboard/), the permission, and this
 * browser's subscription on the server (/api/notify/subscribe). The permission is asked only when the student turns a
 * push switch on (or picks push in the onboarding), never on load. Where push can't work — no support, iOS outside an
 * installed app, the permission denied, no VAPID key — the switch says so in one line and stays off.
 */

export type PushStatus = "unknown" | "unavailable" | "unsupported" | "ios" | "denied" | "off" | "on";

const SCOPE = "/dashboard/";

/** The VAPID public key, from the server (NEXT_PUBLIC_VAPID_PUBLIC_KEY there); null while Examax has none set. */
let key: Promise<string | null> | null = null;
const publicKey = () =>
  (key ??= fetch("/api/notify/subscribe", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((body: { publicKey?: string | null } | null) => (typeof body?.publicKey === "string" && body.publicKey ? body.publicKey : null))
    .catch(() => null));

let status: PushStatus = "unknown";
const listeners = new Set<() => void>();
const set = (next: PushStatus) => {
  status = next;
  for (const listener of listeners) listener();
};

/** iOS gives Web Push only to a site added to the Home Screen. */
const iosBrowser = () => /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches;

function supported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

/** What this browser can do and has, without asking anything. */
export async function readPushStatus(): Promise<PushStatus> {
  if (typeof window === "undefined") return "unknown";
  if (!supported()) return iosBrowserSafe() ? "ios" : "unsupported";
  if (!(await publicKey())) return "unavailable";
  if (Notification.permission === "denied") return "denied";
  const registration = await navigator.serviceWorker.getRegistration(SCOPE);
  const subscription = await registration?.pushManager.getSubscription();
  return subscription ? "on" : "off";
}

const iosBrowserSafe = () => {
  try {
    return iosBrowser();
  } catch {
    return false;
  }
};

const base64ToBytes = (base64: string) => {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
};

/** Whether this browser can hold a push subscription at all (false on iOS Safari outside an installed app). */
export const pushSupported = supported;

/**
 * How asking for push ended: "on"; "default" when the browser's prompt was dismissed; "denied" when it's blocked;
 * "failed" when the permission was given but subscribing didn't work; "unsupported" where push can't exist.
 */
export type PushOutcome = "on" | "default" | "denied" | "failed" | "unsupported";

/** The worker this registration ends up running, waited for at most `ms` (an install that never settles never hangs the caller). */
function activated(registration: ServiceWorkerRegistration, ms: number) {
  return new Promise<boolean>((resolve) => {
    if (registration.active) return resolve(true);
    const worker = registration.installing ?? registration.waiting;
    if (!worker) return resolve(false);
    const timer = window.setTimeout(() => resolve(false), ms);
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") {
        window.clearTimeout(timer);
        resolve(true);
      } else if (worker.state === "redundant") {
        window.clearTimeout(timer);
        resolve(false);
      }
    });
  });
}

/**
 * Registers the worker, takes this browser's subscription (a fresh one when it has none) and keeps it on the server
 * (upserted by endpoint for the session's student). Throws when any step fails. Asks nothing: the caller holds the permission.
 */
async function keepSubscription(applicationServerKey: string) {
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: SCOPE });
  if (!(await activated(registration, 10_000))) throw new Error("worker");
  const fresh = () => registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ToBytes(applicationServerKey) });
  const send = (subscription: PushSubscription) => {
    const json = subscription.toJSON();
    return fetch("/api/notify/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }) });
  };
  let subscription = (await registration.pushManager.getSubscription()) ?? (await fresh());
  let response = await send(subscription);
  // 409: this browser's subscription is another account's (signed in here before). It is dropped and made anew (F3).
  if (response.status === 409) {
    await subscription.unsubscribe().catch(() => false);
    subscription = await fresh();
    response = await send(subscription);
  }
  if (!response.ok) throw new Error("subscribe");
  return subscription;
}

/**
 * Turns push on in this browser: asks the permission, registers the worker, subscribes and keeps the subscription on
 * the server (upserted by endpoint for the session's student). Call it straight from the student's click: the
 * permission is requested before anything is awaited, so Safari still sees the click's user activation.
 */
export function requestPush(): Promise<PushOutcome> {
  if (!supported()) {
    set(iosBrowserSafe() ? "ios" : "unsupported");
    return Promise.resolve("unsupported");
  }
  // Synchronously inside the click: no await before this line.
  const asked: Promise<NotificationPermission> = Notification.permission === "granted" ? Promise.resolve("granted") : Notification.requestPermission();
  return (async (): Promise<PushOutcome> => {
    const [permission, applicationServerKey] = await Promise.all([asked, publicKey()]);
    if (permission !== "granted") {
      set(permission === "denied" ? "denied" : "off");
      return permission === "denied" ? "denied" : "default";
    }
    if (!applicationServerKey) {
      set("unavailable");
      return "failed";
    }
    try {
      await keepSubscription(applicationServerKey);
      set("on");
      return "on";
    } catch {
      set("off");
      return "failed";
    }
  })();
}

const HEALED_KEY = "examax:push:posted";
let healing = false;

/**
 * The load check (brief P2, 9 Dec 2026): a browser's subscription can die without the app hearing of it (Chrome rotates
 * it, site data or the permission is reset), and the server only learns on its next send. So once per dashboard load,
 * when the permission is already granted and a push switch is on, this browser's subscription is read (or made anew
 * when there is none) and kept on the server. Never asks for the permission. The endpoint it posted is remembered for
 * the tab's session, so reloads don't spend the subscribe route's rate limit on a row the server already holds.
 */
export async function healPush(anySwitchOn: boolean) {
  if (healing || !anySwitchOn || !supported() || Notification.permission !== "granted") return;
  healing = true;
  try {
    const applicationServerKey = await publicKey();
    if (!applicationServerKey) return;
    const registration = await navigator.serviceWorker.getRegistration(SCOPE);
    const current = await registration?.pushManager.getSubscription();
    if (current && sessionStorage.getItem(HEALED_KEY) === current.endpoint) return set("on");
    const kept = await keepSubscription(applicationServerKey);
    sessionStorage.setItem(HEALED_KEY, kept.endpoint);
    set("on");
  } catch {
    // The switch keeps showing what it read; the next load tries again.
  }
}

/** requestPush for a switch: the status it ends in, "on" or why not. Called from the student's click, like requestPush. */
export async function enablePush(): Promise<PushStatus> {
  await requestPush();
  return status;
}

/** Turns push off in this browser: the subscription is dropped here and on the server. */
export async function disablePush() {
  try {
    const registration = await navigator.serviceWorker?.getRegistration(SCOPE);
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await fetch("/api/notify/subscribe", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ endpoint: subscription.endpoint }) }).catch(() => undefined);
      await subscription.unsubscribe();
    }
  } catch {
    // Nothing to drop.
  }
  set(status === "on" ? "off" : status);
}

/** The line a push switch shows when push can't work here; null when it can. */
export function pushBlockedLine(value: PushStatus) {
  if (value === "denied") return "Powiadomienia są zablokowane w przeglądarce.";
  if (value === "ios") return "Na iPhonie dodaj Examax do ekranu początkowego.";
  if (value === "unsupported") return "Ta przeglądarka nie obsługuje powiadomień push.";
  if (value === "unavailable") return "Powiadomienia push nie są jeszcze dostępne.";
  return null;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** This browser's push status, read once on mount (nothing is asked). */
export function usePushStatus() {
  useEffect(() => {
    if (status === "unknown") void readPushStatus().then(set);
  }, []);
  return useSyncExternalStore(subscribe, () => status, () => "unknown" as PushStatus);
}
