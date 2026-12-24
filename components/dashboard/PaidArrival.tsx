"use client";

import { useEffect, useRef } from "react";
import { EntryScreen } from "@/components/dashboard/EntryScreen";
import { autoReplace } from "@/lib/dashboard/session";

/**
 * Paid, and the onboarding has just been marked done on the server (its page): one full load of Start, under the arrival
 * screen. The page streams, so a redirect() would reach the browser as a client-side move that keeps the layout's
 * "pending" from before, and the shell would send the tab back to the onboarding.
 */
export function PaidArrival() {
  // Once: strict mode runs the effect twice, and each call counts towards the loop breaker.
  const left = useRef(false);
  useEffect(() => {
    if (left.current) return;
    left.current = true;
    autoReplace("/dashboard?paid=1");
  }, []);
  return <EntryScreen />;
}
