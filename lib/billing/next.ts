import type Stripe from "stripe";
import { priceInfo, type CheckoutPeriod, type CheckoutPlan } from "@/lib/stripe/plans";

/** What a subscription turns into when its paid period ends. */
export type NextPlan = { plan: CheckoutPlan; period: CheckoutPeriod };

/**
 * The plan change scheduled for the end of the paid period (PAY3, 15 Dec 2026). The Customer Portal keeps a downgrade
 * in the subscription's schedule: a phase for what is paid now, then one with the new price. Null when nothing is
 * scheduled (undone, already switched, or the next phase keeps the same price), and undefined when the schedule came
 * as an id only, so it isn't known (read the subscription with EXPAND_SCHEDULE).
 */
export function nextPlanOf(subscription: Pick<Stripe.Subscription, "schedule" | "items">): NextPlan | null | undefined {
  const { schedule } = subscription;
  if (!schedule) return null;
  if (typeof schedule === "string") return undefined;
  const item = subscription.items.data[0];
  if (schedule.status !== "active" || !schedule.current_phase || !item) return null;
  const until = schedule.current_phase.end_date;
  const next = schedule.phases.find((phase) => phase.start_date >= until);
  // A change further off than this period's end renews first, so it isn't what comes next.
  if (!next || next.start_date > item.current_period_end) return null;
  const price = next.items[0]?.price;
  if (!price || typeof price === "string") return undefined;
  if (price.id === item.price.id || price.deleted) return null;
  return priceInfo(price);
}

/** Reads a subscription with its schedule's prices, as nextPlanOf needs it. */
export const EXPAND_SCHEDULE = ["schedule.phases.items.price"];
