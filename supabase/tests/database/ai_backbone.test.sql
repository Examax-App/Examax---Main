-- The AI backbone (migration 20261126140000_ai_backbone): consent columns, the guard's refusal count, and the token
-- increment and day total for the server only. Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(11);

insert into auth.users (id, email) values
  ('a1bbbbbb-0000-4000-8000-000000000001', 'ai-a@test.local'),
  ('a1bbbbbb-0000-4000-8000-000000000002', 'ai-b@test.local');

select is((select ai_history_access from public.user_settings where user_id = 'a1bbbbbb-0000-4000-8000-000000000001'), 'ask', 'history access defaults to ask');
select throws_ok($$ update public.user_settings set ai_history_access = 'sometimes' where user_id = 'a1bbbbbb-0000-4000-8000-000000000001' $$, '23514', null, 'history access is ask, allow or deny');
select ok(has_column_privilege('authenticated', 'public.user_settings', 'ai_history_access', 'update'), 'the student sets their own history access');
select ok(not has_column_privilege('authenticated', 'public.ai_chats', 'history_access', 'update'), 'a conversation''s grant is written by the server only');
select ok(not has_column_privilege('authenticated', 'public.ai_chats', 'refusals', 'update'), 'the refusal count is written by the server only');

insert into public.ai_chats (id, user_id, title, context_budget) values ('a1cccccc-0000-4000-8000-000000000001', 'a1bbbbbb-0000-4000-8000-000000000001', '', 1600);
select throws_ok($$ update public.ai_chats set refusals = 4 where id = 'a1cccccc-0000-4000-8000-000000000001' $$, '23514', null, 'at most three refusals');

-- Tokens: one increment each, the second adds to the first; the total spans students.
select is(public.add_ai_tokens('a1bbbbbb-0000-4000-8000-000000000001', '2099-01-01', 500), 500, 'the first call starts the day');
select is(public.add_ai_tokens('a1bbbbbb-0000-4000-8000-000000000001', '2099-01-01', 250), 750, 'the next one adds to it in one statement');
select public.add_ai_tokens('a1bbbbbb-0000-4000-8000-000000000002', '2099-01-01', 1000);
select is(public.ai_tokens_total('2099-01-01'), 1750::bigint, 'the day''s total across students');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1bbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.add_ai_tokens('a1bbbbbb-0000-4000-8000-000000000001', '2099-01-01', -9999) $$, '42501', null, 'a student can''t add tokens');
select throws_ok($$ select public.ai_tokens_total('2099-01-01') $$, '42501', null, 'a student can''t read the day''s total');

select * from finish();
rollback;
