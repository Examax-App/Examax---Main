"use client";

import { useEffect, useState } from "react";
import { useDashboard } from "@/components/dashboard/DashboardShell";
import { Spinner } from "@/components/dashboard/ui";
import { openPortal, useBilling, type Billing } from "@/lib/dashboard/billing";
import { LIMITED_LINE, NO_PLAN_LINE, UNKNOWN_LINE, confirmChange, refreshPlan } from "@/lib/dashboard/planChange";
import { useSettledChange } from "@/lib/dashboard/stripeSync";
import { PLAN_LIMITS } from "@/lib/dashboard/plans";
import { useDashboardState } from "@/lib/dashboard/store";
import { billingDate, billingDateShort } from "@/lib/billing/dates";
import { cn } from "@/lib/cn";
import { plans, priceFor } from "@/lib/pricing";

/*
 * One line next to the plan, never a banner (PAY, 13 Dec 2026):
 * - a failed renewal of a plan already cancelled: when it ends, then the same, because Stripe still collects that payment (24 Dec 2026).
 * - a failed renewal Stripe is retrying: "Płatność nie powiodła się. Zaktualizuj kartę." → the portal's card page;
 * - a cancellation at the period's end: "Subskrypcja anulowana. Plan Pro działa do 13 stycznia 2027, bez kolejnych opłat.
 *   Wznów" → resumes in place, nothing charged (PAY6); in the sidebar, on one line, "Plan Pro do 13 sty 2027. Wznów" (PAY2, 15 Dec 2026; the year, PAY5).
 * - a plan change's payment still settling (BLIK, PAY6): "Płatność w toku. Plan zmieni się po jej potwierdzeniu."
 * Nothing blocks practice in any. Shown in Subskrypcja, the sidebar's Wykorzystanie panel and Ulepsz plan.
 */

/** Payments are switched off (24 Dec 2026): said once by the plans, whose buy buttons are off. */
export const PAUSED_LINE = "Zakup planów jest chwilowo wstrzymany.";

export const PROCESSING_LINE = "Płatność w toku. Plan zmieni się po jej potwierdzeniu.";

/** Which line, if any, for this plan and subscription. */
export function billingNoticeOf(plan: "free" | "pro" | "max", billing: Billing | null, processing = false) {
  if (plan === "free" || !billing) return null;
  if (billing.status === "past_due") return { kind: "past_due" as const, until: billing.cancelAtPeriodEnd ? billing.periodEnd : null };
  if (processing) return { kind: "processing" as const };
  if (billing.cancelAtPeriodEnd && billing.periodEnd) return { kind: "ending" as const, until: billing.periodEnd };
  return null;
}

/** "Od 15 stycznia 2027 plan Pro, 49 zł miesięcznie.", when the plan changes at the period's end (PAY3); Subskrypcja shows it in the next payment's place. */
export function scheduledChangeLine(billing: Billing | null) {
  if (!billing?.next || !billing.periodEnd) return null;
  const { plan, period } = billing.next;
  const price = priceFor(plans.find((candidate) => candidate.id === plan)!, period === "yearly");
  return `Od ${billingDate(billing.periodEnd)} plan ${PLAN_LIMITS[plan].name}, ${price} zł ${period === "yearly" ? "rocznie" : "miesięcznie"}.`;
}

export function BillingNotice({ billing, size = "md", className }: { billing?: Billing | null; size?: "sm" | "md"; className?: string }) {
  const state = useDashboardState();
  const read = useBilling();
  const { notify } = useDashboard();
  const [opening, setOpening] = useState(false);
  const processing = useSettledChange() === "processing";
  // Back from Stripe, the browser can restore this page as it was left: mid-redirect.
  useEffect(() => {
    const reset = () => setOpening(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);
  const known = billing === undefined ? read : billing;
  const notice = billingNoticeOf(state.plan, known, processing);
  if (!notice) return null;

  const changeCard = async () => {
    setOpening(true);
    const result = await openPortal("payment");
    if (result === "opened") return;
    setOpening(false);
    notify(result === "none" ? NO_PLAN_LINE : result === "limited" ? LIMITED_LINE : "Nie udało się otworzyć ustawień płatności. Spróbuj ponownie.", "error");
  };
  const resume = async () => {
    setOpening(true);
    const { status } = await confirmChange("keep");
    if (status === "done") await refreshPlan();
    setOpening(false);
    if (status === "done") notify("Subskrypcja wznowiona.");
    else notify(status === "none" ? NO_PLAN_LINE : status === "limited" ? LIMITED_LINE : status === "unknown" ? UNKNOWN_LINE : "Nie udało się wznowić subskrypcji. Spróbuj ponownie.", "error");
  };
  const action = cn(
    "rounded-sm font-medium text-charcoal underline decoration-ash underline-offset-4 outline-none transition-colors hover:decoration-charcoal focus-visible:ring-2 focus-visible:ring-black/50 disabled:opacity-60",
    size === "sm" ? "text-xs" : "text-sm",
  );
  const text = size === "sm" ? "text-xs" : "text-sm";
  if (notice.kind === "processing")
    return (
      <p role="status" className={cn("text-pretty text-steel", text, className)}>
        {PROCESSING_LINE}
      </p>
    );
  const plan = PLAN_LIMITS[state.plan].name;
  // Cancelled with the last payment still failing: Stripe goes on collecting it, so both are said and the card stays.
  const lastFailed = notice.kind === "past_due" && notice.until ? (size === "sm" ? `Plan ${plan} do ${billingDateShort(notice.until)}. ` : `Subskrypcja anulowana. Plan ${plan} działa do ${billingDate(notice.until)}. `) : null;
  const message =
    notice.kind === "past_due" ? (lastFailed && size === "md" ? "Ostatnia płatność nie powiodła się. " : "Płatność nie powiodła się. ") : size === "sm" ? `Plan ${plan} do ${billingDateShort(notice.until)}. ` : `Subskrypcja anulowana. Plan ${plan} działa do ${billingDate(notice.until)}, bez kolejnych opłat. `;

  return (
    <p role={notice.kind === "past_due" ? "alert" : undefined} className={cn("text-pretty", text, notice.kind === "past_due" ? "text-alert-red" : "text-steel", className)}>
      {lastFailed ? <span className="text-steel">{lastFailed}</span> : null}
      {message}
      {/* Payments off: a cancelled plan can't be taken up again, so nothing offers it. */}
      {notice.kind === "ending" && known?.limited ? null : (
        <button type="button" disabled={opening} aria-busy={opening} onClick={notice.kind === "past_due" ? changeCard : resume} className={action}>
          {opening ? <Spinner className="mr-1 inline size-3 align-[-1px]" /> : null}
          {notice.kind === "past_due" ? "Zaktualizuj kartę." : "Wznów"}
        </button>
      )}
    </p>
  );
}
