"use client";

import { useEffect } from "react";
import { changeReached, type ChangeAnswer, type ChangeTarget } from "@/lib/billing/change";
import { refetchBilling } from "@/lib/dashboard/billing";
import { setSettledChange, syncAgain, useSettledChange } from "@/lib/dashboard/stripeSync";
import { syncPlan } from "@/lib/dashboard/syncPlan";

/*
 * The browser's side of a plan change (PAY6, 16 Dec 2026): the calls to /api/stripe/change-plan, and the plan and
 * subscription read again wherever they show (Subskrypcja, the sidebar, Ulepsz plan) once something changed.
 */

type Body = { target?: ChangeTarget; confirm?: { id: string; amount: number; prorationDate: number | null } };
/** "none": nothing bills (or nobody is signed in). "failed": refused, nothing done. "limited": too many tries, nothing done. "unknown": no answer, or an error on the way. */
export type ChangeFailure = { status: "none" | "failed" | "limited" | "unknown" };

/** Asks the server, once. */
export async function askChange(body: Body): Promise<ChangeAnswer | ChangeFailure> {
  try {
    const response = await fetch("/api/stripe/change-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (response.status === 401 || response.status === 404) return { status: "none" };
    if (response.status === 429) return { status: "limited" };
    if (!response.ok) return { status: response.status >= 500 ? "unknown" : "failed" };
    return (await response.json()) as ChangeAnswer;
  } catch {
    return { status: "unknown" };
  }
}

/** The subscription ended (here or in another tab): the server looked for one in Stripe too, so nobody who pays sees this. */
export const NO_PLAN_LINE = "Nie masz aktywnej subskrypcji. Nowy plan wybierzesz w „Ulepsz plan”.";
export const LIMITED_LINE = "Zbyt wiele prób. Spróbuj ponownie za kilka minut.";

/** Said when neither the change nor the subscription could be read. */
export const UNKNOWN_LINE = "Nie wiemy jeszcze, czy zmiana się udała. Odśwież stronę za chwilę.";

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Makes the change. The same confirmation already being made (a double click) is waited for. An answer that never came
 * isn't a failure, since the student may have paid: the subscription is read first, a few times, as the server may
 * still be at work. "failed" then means Stripe shows no change; "unknown", that it couldn't be read either. Trying
 * again must send the same `id`, so nothing is ever charged twice.
 */
export async function confirmChange(target: ChangeTarget, { id = crypto.randomUUID(), amount = 0, prorationDate = null }: { id?: string; amount?: number; prorationDate?: number | null } = {}): Promise<Exclude<ChangeAnswer, { status: "busy" }> | ChangeFailure> {
  for (let attempt = 1; attempt <= 8; attempt++) {
    const answer = await askChange({ target, confirm: { id, amount, prorationDate } });
    if (answer.status === "unknown") break;
    if (answer.status !== "busy") return answer;
    await pause(1_500);
  }
  let read = false;
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (attempt > 1) await pause(2_000);
    const answer = await askChange({});
    read = answer.status === "state";
    if (answer.status !== "state") continue;
    if (changeReached(answer.state, target)) return { status: "done" };
    if (answer.state.processing) return { status: "processing" };
  }
  return { status: read ? "failed" : "unknown" };
}

/** The plan and the subscription as they are now, everywhere they show. */
export async function refreshPlan() {
  await syncPlan().catch(() => null);
  await refetchBilling();
}

/** When a settling payment is asked about again, after the last answer: BLIK takes seconds, rarely longer. */
const SETTLE_WAITS = [3_000, 5_000, 10_000, 20_000, 40_000];

/**
 * In the shell, so it works on every page: while a change's payment settles Stripe is read again a few times and the
 * plan follows; a refused one is said once. Past the last read, the webhook or the next page load finishes it.
 */
export function usePlanChangeOutcome(notify: (message: string, tone?: "success" | "error") => void) {
  const settled = useSettledChange();
  useEffect(() => {
    if (settled === "declined") {
      notify("Płatność nie powiodła się. Twój plan się nie zmienił.", "error");
      setSettledChange(null);
      return;
    }
    if (settled !== "processing") return;
    let live = true;
    void (async () => {
      for (const wait of SETTLE_WAITS) {
        await pause(wait);
        if (!live) return;
        await syncAgain();
        // Anything but "processing" has ended this effect; its cleanup reads the plan again.
        if (!live) return;
      }
    })();
    return () => {
      live = false;
      void refreshPlan();
    };
  }, [settled, notify]);
}
