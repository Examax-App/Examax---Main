"use client";

import { connectionDown } from "@/lib/dashboard/connection";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { BANK_MODE } from "@/lib/dashboard/bankMode";
import { localPreview } from "@/lib/dashboard/sync";
import { useDashboardState } from "@/lib/dashboard/store";
import type { ActivityEvent } from "@/lib/dashboard/types";

/*
 * Powiadomienia, one source for everything that shows them (POL 25, 16 Dec 2026): the Home widget's list, the rail
 * bell's list and the bell's blue dot read the same store, so reading or clearing in one place updates the others at
 * once.
 *
 *   server  with the dev backend (round E3; /api/notify/inbox, public.notifications): the notices the e-mails and pushes
 *           carry, plus a topic's new status and a memory note, read and cleared on the server. Asked again when the tab
 *           comes back into view and every minute while it is shown, so a new notice brings the dot back.
 *   local   no dev backend, or the local preview: this browser's activity, with what was read and cleared kept here.
 */

type InboxItem = { id: string; category: string; title: string; body: string; href: string | null; at: string; read: boolean };

/** Each notice drawn with the widget's existing glyphs. */
const KIND: Record<string, ActivityEvent["kind"]> = { practice: "practice_completed", progress: "topic_status", features: "routine_run", announcements: "routine_run" };
const kindOf = (item: InboxItem): ActivityEvent["kind"] => (item.category === "activity" ? (item.title.includes("→") ? "topic_status" : "memory") : (KIND[item.category] ?? "memory"));

/** What the local list counts as a notice. */
export const NOTICE_KINDS = new Set<ActivityEvent["kind"]>(["routine_run", "topic_status", "memory"]);
const READ_KEY = "examax:dashboard:notifications-read";
const CLEARED_KEY = "examax:dashboard:notifications-cleared";
const REFRESH_MS = 60_000;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/* ── The server's inbox ──────────────────────────────────────────────────── */

/** The last inbox read, kept for the visit: offline (E8) the lists show it rather than nothing. */
let items: InboxItem[] | null = null;
let asking: Promise<void> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

const serverIsSource = () => BANK_MODE && !localPreview();

/** Reads the inbox again (one request at a time); the dot and the lists follow. */
export function refreshInbox() {
  if (!serverIsSource() || connectionDown() || asking) return asking ?? Promise.resolve();
  asking = fetch("/api/notify/inbox", { cache: "no-store" })
    .then((response) => (response.ok ? (response.json() as Promise<{ items?: InboxItem[] } | null>) : null))
    .then((body) => {
      if (Array.isArray(body?.items)) items = body.items;
    })
    // Lost to the network: the last known list stays.
    .catch(() => undefined)
    .finally(() => {
      asking = null;
      emit();
    });
  return asking;
}

const onShown = () => {
  if (document.visibilityState === "visible") void refreshInbox();
};

function send(change: object) {
  void fetch("/api/notify/inbox", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(change) }).catch(() => undefined);
}

/* ── This browser's read and cleared marks ───────────────────────────────── */

let readIds: string[] = [];
let clearedAt: string | null = null;
let localLoaded = false;

function loadLocal() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(READ_KEY) ?? "[]");
    readIds = Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
    clearedAt = window.localStorage.getItem(CLEARED_KEY);
  } catch {
    readIds = [];
    clearedAt = null;
  }
  localLoaded = true;
}

const onStorage = (event: StorageEvent) => {
  if (event.key !== READ_KEY && event.key !== CLEARED_KEY && event.key !== null) return;
  loadLocal();
  emit();
};

function saveLocal() {
  try {
    window.localStorage.setItem(READ_KEY, JSON.stringify(readIds));
    if (clearedAt) window.localStorage.setItem(CLEARED_KEY, clearedAt);
  } catch {
    // Blocked storage: the marks hold for this visit.
  }
}

/* ── The subscription ────────────────────────────────────────────────────── */

let version = 0;

function subscribe(listener: () => void) {
  if (!listeners.size) {
    if (!localLoaded) loadLocal();
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onShown);
    window.addEventListener("focus", onShown);
    timer = setInterval(onShown, REFRESH_MS);
    void refreshInbox();
  }
  const counted = () => {
    version += 1;
    listener();
  };
  listeners.add(counted);
  return () => {
    listeners.delete(counted);
    if (listeners.size) return;
    window.removeEventListener("storage", onStorage);
    document.removeEventListener("visibilitychange", onShown);
    window.removeEventListener("focus", onShown);
    if (timer) clearInterval(timer);
    timer = null;
  };
}

/** Changes whenever anything above does; the server's first paint has nothing (the dot shows once in the browser). */
const snapshot = () => version;
const serverSnapshot = () => -1;

/**
 * The notices for this exam profile, newest first, what of them is unread, and the two ways to change that. `events` is
 * the whole list (callers show as many as fit); `unread` counts all of them.
 */
export function useNotices(profileId: string) {
  const seen = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const activity = useDashboardState().activity;
  const inBrowser = seen >= 0;
  const server = inBrowser && serverIsSource() && items !== null;

  const events = useMemo((): ActivityEvent[] => {
    if (!inBrowser) return [];
    if (server)
      return items!.map((item): ActivityEvent => ({ id: item.id, profileId, at: item.at, kind: kindOf(item), title: item.title, ...(item.body ? { detail: item.body } : {}), ...(item.href ? { href: item.href } : {}) }));
    return activity.filter((event) => event.profileId === profileId && NOTICE_KINDS.has(event.kind) && (!clearedAt || event.at > clearedAt));
    // `seen` changes with every change to the store's own data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen, activity, profileId, server, inBrowser]);
  const read = useMemo(() => (server ? items!.filter((item) => item.read).map((item) => item.id) : readIds), [seen, server]); // eslint-disable-line react-hooks/exhaustive-deps

  const markRead = useCallback(
    (ids: string[]) => {
      if (serverIsSource() && items) {
        const fresh = ids.filter((id) => items!.some((item) => item.id === id && !item.read));
        if (!fresh.length) return;
        items = items.map((item) => (fresh.includes(item.id) ? { ...item, read: true } : item));
        emit();
        send({ read: fresh.slice(0, 50) });
        return;
      }
      readIds = [...new Set([...ids, ...readIds])].slice(0, 200);
      saveLocal();
      emit();
    },
    [],
  );
  const clearAll = useCallback(() => {
    if (serverIsSource() && items) {
      items = [];
      emit();
      send({ clearAll: true });
      return;
    }
    clearedAt = new Date().toISOString();
    saveLocal();
    emit();
  }, []);

  return { events, read, unread: events.filter((event) => !read.includes(event.id)).length, markRead, clearAll };
}
