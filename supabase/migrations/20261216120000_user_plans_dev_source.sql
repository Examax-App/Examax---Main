-- PAY4 (16 Dec 2026): a plan set by the dev panel's plan switch is marked 'dev', so it can be told apart from one a
-- Stripe subscription gives. The switch refuses on an account with a billing subscription; /me corrects a row that
-- disagrees with one. 'dev' never appears on Main, where the switch doesn't exist.

alter table public.user_plans drop constraint user_plans_source_check;
alter table public.user_plans add constraint user_plans_source_check check (source in ('default', 'stripe', 'dev'));
