-- PAY3 A1 (15 Dec 2026): a plan change Stripe has scheduled for the end of the paid period (a downgrade made in the
-- Customer Portal). The webhook writes it from the subscription's schedule; null when nothing is scheduled. The plan
-- itself changes only when Stripe switches the subscription. Same access as the rest of the row: the student reads
-- their own, only the server writes.

alter table public.subscriptions
  add column next_plan   text check (next_plan in ('pro', 'max')),
  add column next_period text check (next_period in ('monthly', 'yearly')),
  add constraint subscriptions_next_both check ((next_plan is null) = (next_period is null));

comment on column public.subscriptions.next_plan is 'The plan from current_period_end on, when Stripe has a change scheduled (PAY3); null otherwise.';
