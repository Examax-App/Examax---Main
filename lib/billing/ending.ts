/**
 * Whether a subscription ends with the period already paid for (PAY2, 15 Dec 2026). Stripe says it in one of two ways:
 * `cancel_at_period_end` (a cancellation through the API), or `cancel_at` set to the period's end with
 * `cancel_at_period_end` left false (a cancellation in the Customer Portal). A `cancel_at` after this period's end
 * still renews first, so it isn't ending yet. Resuming clears both.
 */
export function endsWithPeriod(subscription: { cancel_at_period_end: boolean; cancel_at: number | null }, periodEnd: number | null | undefined) {
  if (subscription.cancel_at_period_end) return true;
  return subscription.cancel_at != null && periodEnd != null && subscription.cancel_at <= periodEnd;
}
