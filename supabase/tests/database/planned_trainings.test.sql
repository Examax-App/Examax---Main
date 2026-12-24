-- SCHEDULE (23 Dec 2026): practice_templates.planned_at and planned_repeat, set by their owner on Pro and Max only.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(19);

insert into auth.users (id, email) values
  ('0523aaaa-0000-4000-8000-00000000000a', 'planned-a@test.local'),
  ('0523aaaa-0000-4000-8000-00000000000b', 'planned-b@test.local');
insert into public.profiles (id) values ('0523aaaa-0000-4000-8000-00000000000a'), ('0523aaaa-0000-4000-8000-00000000000b') on conflict (id) do nothing;
insert into public.user_plans (user_id, plan) values ('0523aaaa-0000-4000-8000-00000000000a', 'pro'), ('0523aaaa-0000-4000-8000-00000000000b', 'free') on conflict (user_id) do update set plan = excluded.plan;
insert into public.practice_templates (id, user_id, title, subject_id, mode) values
  ('0523aaaa-0000-4000-8000-0000000000a1', '0523aaaa-0000-4000-8000-00000000000a', 'A', (select id from public.subjects where code = 'math'), 'learning'),
  ('0523aaaa-0000-4000-8000-0000000000b1', '0523aaaa-0000-4000-8000-00000000000b', 'B', (select id from public.subjects where code = 'math'), 'learning');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0523aaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ update public.practice_templates set planned_at = now() + interval '1 day' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, 'Pro plans a saved training');
select lives_ok($$ insert into public.practice_templates (user_id, title, subject_id, mode, planned_at) values ('0523aaaa-0000-4000-8000-00000000000a', 'New', (select id from public.subjects where code = 'math'), 'learning', now() + interval '2 days') $$, 'a new one is planned as it is saved');
select throws_ok($$ update public.practice_templates set planned_at = now() + interval '400 days' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, null, 'invalid_planned_at', 'over a year ahead is refused');
select throws_ok($$ update public.practice_templates set planned_at = now() - interval '2 days' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, null, 'invalid_planned_at', 'days ago is refused');
select lives_ok($$ update public.practice_templates set planned_at = now() - interval '2 hours' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, 'a change sent late from an offline browser lands');
update public.practice_templates set planned_at = now() where id = '0523aaaa-0000-4000-8000-0000000000b1';
select lives_ok($$ update public.practice_templates set planned_repeat = 'weekdays' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, 'Pro makes it repeat');
select throws_ok($$ update public.practice_templates set planned_repeat = 'monthly' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, '23514', null, 'an unknown repeat is refused');
select throws_ok($$ update public.practice_templates set planned_at = null where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, '23514', null, 'a repeat never stays without its time');
select throws_ok($$ insert into public.practice_templates (user_id, title, subject_id, mode, planned_repeat) values ('0523aaaa-0000-4000-8000-00000000000a', 'New', (select id from public.subjects where code = 'math'), 'learning', 'daily') $$, '23514', null, 'nor is one saved without a time');
select is((select count(*) from public.training_sessions where user_id = '0523aaaa-0000-4000-8000-00000000000a'), 0::bigint, 'planning starts nothing');

select set_config('request.jwt.claims', '{"sub":"0523aaaa-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select planned_at from public.practice_templates where id = '0523aaaa-0000-4000-8000-0000000000b1'), null, 'another student''s training is untouched (RLS)');
select throws_ok($$ update public.practice_templates set planned_at = now() + interval '1 day' where id = '0523aaaa-0000-4000-8000-0000000000b1' $$, null, 'planning_not_in_plan', 'Free cannot plan');
select lives_ok($$ update public.practice_templates set title = 'B2' where id = '0523aaaa-0000-4000-8000-0000000000b1' $$, 'Free still changes a saved training');

reset role;
update public.user_plans set plan = 'free' where user_id = '0523aaaa-0000-4000-8000-00000000000a';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0523aaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ update public.practice_templates set title = 'A2', planned_at = planned_at where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, 'after Pro ends, one planned before can be saved as it is');
select throws_ok($$ update public.practice_templates set planned_repeat = 'daily' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, null, 'planning_not_in_plan', 'its repeat can''t be changed');
select lives_ok($$ update public.practice_templates set planned_repeat = null where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, 'only taken away');
select throws_ok($$ update public.practice_templates set planned_repeat = 'weekly' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, null, 'planning_not_in_plan', 'and not added again');
select lives_ok($$ update public.practice_templates set planned_at = null where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, 'and taken off the plan');
select throws_ok($$ update public.practice_templates set planned_at = now() + interval '1 day' where id = '0523aaaa-0000-4000-8000-0000000000a1' $$, null, 'planning_not_in_plan', 'but not planned again');

select * from finish();
rollback;
