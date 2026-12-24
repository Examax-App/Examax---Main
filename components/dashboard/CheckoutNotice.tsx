"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { checkoutFinished } from "@/lib/dashboard/confirmCheckout";
import { syncPlan } from "@/lib/dashboard/syncPlan";

/**
 * Back from Stripe with `?session_id=`: asks the server whether this is the user's own finished checkout, so the page
 * can say so. The id leaves the address once there is an answer; "unknown" until then, with `retry` (PAY7).
 */
export function useCheckoutReturn() {
  const [state, setState] = useState<"idle" | "unknown" | "paid">("idle");
  const running = useRef(false);

  /** What the server says now; null with nothing to ask, or while it is being asked. */
  const check = useCallback(async () => {
    const sessionId = new URL(window.location.href).searchParams.get("session_id");
    if (!sessionId || running.current) return null;
    running.current = true;
    const finished = await checkoutFinished(sessionId);
    running.current = false;
    if (finished === null) return "unknown";
    const url = new URL(window.location.href);
    url.searchParams.delete("session_id");
    window.history.replaceState(null, "", url);
    if (!finished) return "idle";
    // The server has stored a paid subscription by now, so the page says the plan is on from its first line.
    await syncPlan().catch(() => null);
    // A payment that settles later (BLIK, a transfer) comes with its webhook, so the plan is asked for again.
    for (const wait of [2000, 5000]) window.setTimeout(syncPlan, wait);
    return "paid";
  }, []);

  useEffect(() => {
    void check().then((next) => next && setState(next));
  }, [check]);

  const retry = () => {
    setState("idle");
    void check().then((next) => next && setState(next));
  };
  return { paid: state === "paid", unknown: state === "unknown", retry };
}
