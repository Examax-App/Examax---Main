"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SITE_URL } from "@/lib/seo";

/** The site's own address; in development the one this browser is on. */
const origin = () => (process.env.NODE_ENV === "development" ? window.location.origin : SITE_URL);

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as T;
}

/**
 * The open builder's short link (SHARE-LINK, 23 Dec 2026). One code per open builder, whose settings follow the form
 * (`payload`, engine `encodeSharedTraining`) until it is used: scanned, copied or downloaded. After that a change makes
 * a new code, so a sent link never changes. `link` is null while a code is being made, `ready` says it already holds the
 * form's latest settings, and `failed` that it couldn't be made (the next change, or the connection's return, tries again).
 */
export function useShareLink(payload: string) {
  const [saved, setSaved] = useState<{ code: string; payload: string } | null>(null);
  const [used, setUsed] = useState<string | null>(null);
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // One request at a time, or two would each make a row: the newest settings go when the one before has answered.
  const busy = useRef(false);

  useEffect(() => {
    if (saved?.payload === payload || failedFor === payload) return;
    let live = true;
    let timer: number | undefined;
    const save = async () => {
      if (!live) return;
      if (busy.current) {
        timer = window.setTimeout(save, 100);
        return;
      }
      busy.current = true;
      try {
        // A used code is left out, so the server makes a new one even if it wasn't told about the use.
        const { code } = await post<{ code: string }>("/api/dashboard/shares", { t: payload, ...(saved && saved.code !== used ? { code: saved.code } : {}) });
        setSaved({ code, payload });
        setFailedFor(null);
      } catch {
        setFailedFor(payload);
      } finally {
        busy.current = false;
      }
    };
    timer = window.setTimeout(save, saved ? 400 : 0);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [payload, saved, used, failedFor, attempt]);

  useEffect(() => {
    const again = () => {
      setFailedFor(null);
      setAttempt((n) => n + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, []);

  const ready = saved?.payload === payload;
  const failed = !ready && failedFor === payload;
  // While the form changes, an unused code stays: the same address is about to hold the new settings.
  const code = saved && !failed && (ready || saved.code !== used) ? saved.code : null;

  /** Copied or downloaded: this code keeps its settings. */
  const markUsed = useCallback(() => {
    if (!code) return;
    setUsed(code);
    const tell = () => post("/api/dashboard/shares/used", { code });
    void tell().catch(() => window.setTimeout(() => void tell().catch(() => undefined), 2000));
  }, [code]);

  return { link: code ? `${origin()}/t/${code}` : null, ready, failed, markUsed };
}

export type ShareLink = ReturnType<typeof useShareLink>;
