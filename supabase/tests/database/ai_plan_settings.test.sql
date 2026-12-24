-- AI limits as plan settings (migration 20261129120000_ai_plan_settings, round E2): the settings tables are the server's
-- alone; each cap holds (sessions a day, messages a session, tokens a month); one UPDATE changes a number; the student
-- reads a percentage, never tokens. Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(29);

insert into auth.users (id, email) values
  ('e2aaaaaa-0000-4000-8000-000000000001', 'e2-free@test.local'),
  ('e2aaaaaa-0000-4000-8000-000000000002', 'e2-max@test.local');
update public.user_plans set plan = 'max' where user_id = 'e2aaaaaa-0000-4000-8000-000000000002';

-- ══ The settings: server only ════════════════════════════════════════════

select ok(not has_table_privilege('authenticated', 'private.plan_settings', 'select'), 'a student can''t read plan_settings');
select ok(not has_table_privilege('anon', 'private.plan_settings', 'select'), 'anon can''t read plan_settings');
select ok(not has_table_privilege('authenticated', 'private.plan_settings', 'update'), 'a student can''t change plan_settings');
select ok(not has_table_privilege('authenticated', 'private.ai_settings', 'select'), 'a student can''t read ai_settings');
select ok(not has_function_privilege('authenticated', 'public.ai_settings()', 'execute'), 'a student can''t call ai_settings()');
select ok(not has_function_privilege('authenticated', 'public.ai_tokens_now(uuid)', 'execute'), 'a student can''t call ai_tokens_now()');
select ok(has_function_privilege('service_role', 'public.ai_settings()', 'execute'), 'the server reads the settings');

-- The user's numbers, and the derived context budget (messages × (500 + the plan's reply cap), E6).
select is((select array[sessions_daily, messages_per_session]::int[] from private.ai_limits('free')), array[3, 6], 'Free: 3 sessions a day, 6 messages a session');
select is((select array[sessions_daily, messages_per_session]::int[] from private.ai_limits('pro')), array[15, 10], 'Pro: 15 and 10');
select is((select array[sessions_daily, messages_per_session]::int[] from private.ai_limits('max')), array[40, 12], 'Max: 40 and 12');
select is((select array_agg(monthly_tokens order by plan) from private.plan_settings), array[1000000, 3500000, 7000000]::bigint[], 'monthly budgets 1M / 3.5M / 7M');
select is((select array_agg(context_budget order by p) from (values ('free'::public.plan_tier), ('pro'), ('max')) v(p), lateral private.ai_limits(p)), array[9000, 20000, 27600], 'the context budget can''t close a session before its message cap');
select is((select array_agg(reply_tokens order by plan) from private.plan_settings), array[1000, 1500, 1800], 'the reply cap is the plan''s: 1 000 / 1 500 / 1 800 (20261219130000)');
select is((public.ai_settings() ->> 'global_daily_tokens')::bigint, 2000000::bigint, 'the global daily ceiling stays 2 000 000');

-- ══ Messages per session (Free: 6) ═══════════════════════════════════════

insert into public.ai_chats (id, user_id, title) values ('e2cccccc-0000-4000-8000-000000000001', 'e2aaaaaa-0000-4000-8000-000000000001', '');
select is((select context_budget from public.ai_chats where id = 'e2cccccc-0000-4000-8000-000000000001'), 9000, 'a new chat takes the plan''s derived budget');
-- Five exchanges at the largest sizes (500 + Free's 500) and a sixth question: still open.
insert into public.ai_messages (chat_id, user_id, role, content, tokens_est)
select 'e2cccccc-0000-4000-8000-000000000001', 'e2aaaaaa-0000-4000-8000-000000000001', r, 'x', 500
from generate_series(1, 5), unnest(array['user', 'assistant']) r;
insert into public.ai_messages (chat_id, user_id, role, content, tokens_est) values ('e2cccccc-0000-4000-8000-000000000001', 'e2aaaaaa-0000-4000-8000-000000000001', 'user', 'szóste', 500);
select is((select session_closed_at from public.ai_chats where id = 'e2cccccc-0000-4000-8000-000000000001'), null, 'the 6th question at full size: the budget hasn''t closed the session');
select throws_ok($$ insert into public.ai_messages (chat_id, user_id, role, content) values ('e2cccccc-0000-4000-8000-000000000001', 'e2aaaaaa-0000-4000-8000-000000000001', 'user', 'siódme') $$, 'EX410', 'message_limit', 'Free: the 7th question is refused');
insert into public.ai_messages (chat_id, user_id, role, content, tokens_est) values ('e2cccccc-0000-4000-8000-000000000001', 'e2aaaaaa-0000-4000-8000-000000000001', 'assistant', 'odpowiedź', 10);
select isnt((select session_closed_at from public.ai_chats where id = 'e2cccccc-0000-4000-8000-000000000001'), null, 'the reply to the last question closes the session');

-- ══ The month (Europe/Warsaw calendar month) ═════════════════════════════

-- November's tokens don't count in December; December's do, up to the budget less one reply.
insert into public.ai_usage_daily (user_id, day, tokens_used) values
  ('e2aaaaaa-0000-4000-8000-000000000001', '2026-11-30', 999999),
  ('e2aaaaaa-0000-4000-8000-000000000001', '2026-12-01', 998000);
select is(private.ai_month_tokens('e2aaaaaa-0000-4000-8000-000000000001', '2026-12-31 23:30+01'), 998000::bigint, 'the month is Warsaw''s: 23:30 on 31 Dec is still December');
select is(private.consume_ai_session_at('e2aaaaaa-0000-4000-8000-000000000001', '2026-12-02 10:00+01') ->> 'left', '2', 'Free: 2 000 tokens before the budget still opens a session');
select public.add_ai_tokens('e2aaaaaa-0000-4000-8000-000000000001', '2026-12-02', 1600);
select throws_ok($$ select private.consume_ai_session_at('e2aaaaaa-0000-4000-8000-000000000001', '2026-12-02 11:00+01') $$, 'EX429', 'ai_monthly_limit', 'with less than one reply left the month is spent');
select is((select sessions_used::int from public.ai_usage_daily where user_id = 'e2aaaaaa-0000-4000-8000-000000000001' and day = '2026-12-02'), 1, 'a session the month refuses is not counted (refused before the day''s row is touched)');
select is(private.ai_month_renews('2026-12-02 11:00+01'), '2027-01-01 00:00+01'::timestamptz, 'it renews on the 1st at Warsaw midnight');

-- One UPDATE changes a number: Max's month raised, its student's tokens fit again.
insert into public.ai_usage_daily (user_id, day, tokens_used) values ('e2aaaaaa-0000-4000-8000-000000000002', (now() at time zone 'Europe/Warsaw')::date, 2000000000);
select throws_ok($$ select private.consume_ai_session_at('e2aaaaaa-0000-4000-8000-000000000002', now()) $$, 'EX429', 'ai_monthly_limit', 'Max: a spent month opens no session');
update private.plan_settings set monthly_tokens = 3000000000 where plan = 'max';
select is(private.consume_ai_session_at('e2aaaaaa-0000-4000-8000-000000000002', now()) ->> 'left', '39', 'one UPDATE and the new budget applies');

-- ══ What the student reads: a share, never tokens ════════════════════════

update private.plan_settings set monthly_tokens = 4000000000 where plan = 'max';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e2aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((public.my_ai_usage() ->> 'month_percent')::int, 50, 'Max: half the month used, as a percentage');
select is((select count(*)::int from jsonb_object_keys(public.my_ai_usage()) k where k ~ 'token'), 0, 'no token count reaches the student');
select is(public.my_ai_usage() -> 'plans' -> 'pro', '{"sessions_daily": 15, "messages_per_session": 10}'::jsonb, 'each plan''s sessions and messages, for the plans page');
select throws_ok($$ select * from private.plan_settings $$, '42501', null, 'the table itself stays closed to the student');

select * from finish();
rollback;
