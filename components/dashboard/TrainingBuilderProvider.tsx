"use client";

import { startUnderWay } from "@/lib/dashboard/starting";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { onReconnect } from "@/lib/dashboard/connection";
import type { BuilderPrefill } from "@/components/dashboard/TrainingBuilder";

/*
 * How the training builder is opened from anywhere (`useTrainingBuilder()`), kept apart from the builder itself
 * (2c, 2 Dec 2026): the shell mounts this provider on every dashboard page, and the 2,000-line builder
 * (TrainingBuilder.tsx) loads as its own chunk — fetched when the browser is idle after the first paint, so the first
 * open doesn't wait for it, and rendered once the builder is first opened. Behaviour is unchanged.
 */

const loadBuilder = () => import("@/components/dashboard/TrainingBuilder");
const BuilderPane = dynamic(() => loadBuilder().then((module) => module.BuilderPane), { ssr: false });

type Session = { key: number; prefill: BuilderPrefill };

const BuilderContext = createContext<((prefill?: BuilderPrefill) => void) | null>(null);

/** Opens the builder: `openBuilder()`, or `openBuilder({ subject: "math" })` to start from a subject. */
export function useTrainingBuilder() {
  const open = useContext(BuilderContext);
  if (!open) throw new Error("useTrainingBuilder must be used inside <TrainingBuilderProvider>.");
  return open;
}

export function TrainingBuilderProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  // The last session stays rendered while the panel animates out.
  const [shown, setShown] = useState<Session | null>(null);
  if (session && session !== shown) setShown(session);
  const count = useRef(0);
  const open = useCallback((prefill: BuilderPrefill = {}) => {
    // A training is on its way to the screen: no form over it.
    if (startUnderWay()) return;
    count.current += 1;
    setSession({ key: count.current, prefill });
  }, []);
  const close = useCallback(() => setSession(null), []);
  const titleId = useId();

  useEffect(() => {
    // Offline the warm-up fails quietly (E8) and runs again once the connection is back.
    let stopRetry = () => {};
    const warm = () =>
      void loadBuilder().catch(() => {
        stopRetry();
        stopRetry = onReconnect(() => {
          stopRetry();
          warm();
        });
      });
    const cleanup = () => stopRetry();
    // Safari has no requestIdleCallback.
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(warm, { timeout: 4000 });
      return () => {
        window.cancelIdleCallback(id);
        cleanup();
      };
    }
    const id = setTimeout(warm, 1500);
    return () => {
      clearTimeout(id);
      cleanup();
    };
  }, []);

  return (
    <BuilderContext.Provider value={open}>
      {children}
      {shown ? <BuilderPane open={!!session} prefill={shown.prefill} sessionKey={shown.key} titleId={titleId} onClose={close} /> : null}
    </BuilderContext.Provider>
  );
}

/**
 * /dashboard/training/new: opens the builder over the library it sits on,
 * then rewrites the address to /dashboard/training (native replaceState, so
 * the page underneath does not remount), so closing it leaves the library.
 */
export function OpenTrainingBuilder({ prefill }: { prefill: BuilderPrefill }) {
  const open = useTrainingBuilder();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    open(prefill);
    window.history.replaceState(null, "", "/dashboard/training");
  }, [open, prefill]);
  return null;
}
