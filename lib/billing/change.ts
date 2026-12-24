import type { CheckoutPeriod, CheckoutPlan } from "@/lib/stripe/plans";

/*
 * What a plan change does, for every pair of plans (PAY6, 16 Dec 2026), and the shapes /api/stripe/change-plan speaks.
 * Shared by the sheet and the server, so both follow the one rule (no server import here):
 * - a higher plan in the same period: now, prorated;
 * - monthly → yearly (the same plan or a higher one): now, a new year from today;
 * - a lower plan, or yearly → monthly: at the end of the paid period, nothing charged;
 * - Pro yearly → Max monthly: not offered, since the credit for the unused year would exceed the price.
 */

export type PaidPlan = { plan: CheckoutPlan; period: CheckoutPeriod };
/** "free" cancels at the period's end; "keep" undoes a scheduled change or cancellation. */
export type ChangeTarget = PaidPlan | "free" | "keep";
export type ChangeKind = "current" | "now" | "new-year" | "period-end" | "not-offered";

export function changeKind(from: PaidPlan, to: PaidPlan): ChangeKind {
  if (from.plan === to.plan && from.period === to.period) return "current";
  if (from.plan === "max" && to.plan === "pro") return "period-end";
  if (from.period === "yearly" && to.period === "monthly") return from.plan === to.plan ? "period-end" : "not-offered";
  return from.period === to.period ? "now" : "new-year";
}

/** The subscription as Stripe has it when the sheet opens. */
export type ChangeState = { current: PaidPlan; periodEnd: string; pastDue: boolean; ending: boolean; next: PaidPlan | null; /** A plan change's payment still settling (BLIK). */ processing: boolean };

/**
 * What Stripe says the change costs, in grosze. `credit` is the unused part of what is paid already. `carried`: the
 * amount is under Stripe's smallest charge, so nothing is taken today and it is added to the next payment.
 */
export type ChangePreview =
  | { kind: "pay"; amount: number; carried: boolean; price: number; credit: number; newYear: boolean; nextPayment: string; prorationDate: number | null }
  | { kind: "period-end"; from: string }
  | { kind: "free"; until: string }
  | { kind: "keep"; nextPayment: string };

export type ChangeAnswer =
  | { status: "state"; state: ChangeState }
  | { status: "preview"; preview: ChangePreview }
  /** The amount is no longer the one shown: nothing charged, here is the new one. */
  | { status: "changed"; preview: ChangePreview }
  | { status: "done" }
  | { status: "processing" }
  /** The same confirmation is already being made (a double click): ask again in a moment. */
  | { status: "busy" }
  | { status: "redirect"; url: string }
  | { status: "declined" }
  /** Stripe can't make this change with the saved payment method. */
  | { status: "unsupported" }
  | { status: "past-due" };

/** Whether the subscription already is what the change asked for: read after an answer that never arrived. */
export function changeReached(state: ChangeState, target: ChangeTarget) {
  if (target === "free") return state.ending;
  if (target === "keep") return !state.ending && !state.next;
  const same = (plan: PaidPlan | null) => plan?.plan === target.plan && plan.period === target.period;
  return same(state.current) || (!state.ending && same(state.next));
}

/** How a plan change's payment ended, as the sync found it on the way back from the bank. */
export type SettledChange = "processing" | "declined" | null;

/** The only hosts a payment may send the student to: Stripe's 3-D Secure redirect and its hosted invoice. */
export const PAYMENT_HOSTS: ReadonlySet<string> = new Set(["hooks.stripe.com", "invoice.stripe.com"]);
