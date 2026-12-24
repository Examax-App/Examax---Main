-- S3 (20261223220000_ai_free_share_and_stops): Free's share of the day's tokens, and ten stopped messages taken back a day.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (id, email) values
  ('53aaaaaa-0000-4000-8000-000000000001', 's3-one@test.local'),
  ('53aaaaaa-0000-4000-8000-000000000002', 's3-two@test.local');
insert into public.ai_chats (id, user_id, title) values
  ('53cccccc-0000-4000-8000-000000000001', '53aaaaaa-0000-4000-8000-000000000001', 'A'),
  ('53cccccc-0000-4000-8000-000000000002', '53aaaaaa-0000-4000-8000-000000000002', 'B');
-- An answered exchange first, so the conversations stay when a later question is taken back.
insert into public.ai_messages (chat_id, user_id, role, content, created_at)
select c.id, c.user_id, r, 'x', now() - interval '1 hour' from public.ai_chats c, unnest(array['user', 'assistant']) r where c.id::text like '53cccccc%';

create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Warsaw')::date $$;
create function pg_temp.asks(n int) returns uuid language sql as $$
  insert into public.ai_messages (chat_id, user_id, role, content, created_at)
  values (('53cccccc-0000-4000-8000-00000000000' || n)::uuid, ('53aaaaaa-0000-4000-8000-00000000000' || n)::uuid, 'user', 'pytanie', clock_timestamp()) returning id $$;
create function pg_temp.back(n int, message uuid, stopped boolean) returns boolean language sql as $$
  select public.undo_ai_turn(('53cccccc-0000-4000-8000-00000000000' || n)::uuid, message, stopped) $$;
create function pg_temp.questions(n int) returns int language sql as $$
  select count(*)::int from public.ai_messages where chat_id = ('53cccccc-0000-4000-8000-00000000000' || n)::uuid and role = 'user' $$;
create function pg_temp.stops(n int) returns int language sql as $$
  select coalesce((select stops_undone::int from public.ai_usage_daily where user_id = ('53aaaaaa-0000-4000-8000-00000000000' || n)::uuid and day = pg_temp.today()), 0) $$;

-- ══ The share ════════════════════════════════════════════════════════════
select is((public.ai_settings() ->> 'free_daily_share')::numeric, 0.60, 'Free''s share is 60 %');
select is((public.ai_settings() ->> 'global_daily_tokens')::bigint, 2000000::bigint, 'the ceiling itself is unchanged');
select throws_ok($$ update private.ai_settings set free_daily_share = 0 $$, '23514', null, 'a share of nothing is refused');
select throws_ok($$ update private.ai_settings set free_daily_share = 1.5 $$, '23514', null, 'so is more than the whole');
select ok(not has_column_privilege('authenticated', 'private.ai_settings', 'free_daily_share', 'select'), 'a student can''t read it');

-- ══ Who may take back ════════════════════════════════════════════════════
select ok(not has_function_privilege('authenticated', 'public.undo_ai_turn(uuid, uuid, boolean)', 'execute'), 'a student can''t call it');
select ok(not has_function_privilege('anon', 'public.undo_ai_turn(uuid, uuid, boolean)', 'execute'), 'nor can anon');
select ok(has_function_privilege('service_role', 'public.undo_ai_turn(uuid, uuid, boolean)', 'execute'), 'the server can');
select ok(not has_table_privilege('authenticated', 'public.ai_usage_daily', 'update'), 'a student can''t reset the count');

-- ══ Ten a day ════════════════════════════════════════════════════════════
select is((select count(*)::int from generate_series(1, 10) where pg_temp.back(1, pg_temp.asks(1), true)), 10, 'ten stopped messages are taken back');
select is(pg_temp.stops(1), 10, 'and counted');
select is(pg_temp.questions(1), 1, 'none of them is left');
select is(pg_temp.back(1, pg_temp.asks(1), true), false, 'the eleventh is not');
select is(pg_temp.questions(1), 2, 'it stays, so it counts as a message');
select is(pg_temp.stops(1), 10, 'the count stays at ten');
select is(pg_temp.back(1, pg_temp.asks(1), false), true, 'a failure on our side is still taken back');
select is(pg_temp.stops(1), 10, 'and never counts');
select is(pg_temp.back(2, pg_temp.asks(2), true), true, 'another student has their own ten');
select is(pg_temp.stops(2), 1, 'counted for them alone');

-- The next Warsaw day starts again.
update public.ai_usage_daily set day = day - 1 where user_id = '53aaaaaa-0000-4000-8000-000000000001';
select is(pg_temp.back(1, pg_temp.asks(1), true), true, 'the next day it is taken back again');

-- ══ Nothing to take back ═════════════════════════════════════════════════
select set_config('test.answered', pg_temp.asks(2)::text, true);
insert into public.ai_messages (chat_id, user_id, role, content, created_at) values ('53cccccc-0000-4000-8000-000000000002', '53aaaaaa-0000-4000-8000-000000000002', 'assistant', 'odpowiedź', clock_timestamp());
select is(pg_temp.back(2, current_setting('test.answered')::uuid, true), false, 'an answered message stays');
select is(pg_temp.stops(2), 1, 'and isn''t counted');
select is(pg_temp.back(2, (select id from public.ai_messages where chat_id = '53cccccc-0000-4000-8000-000000000001' and role = 'user' limit 1), true), false, 'a message of another conversation is not touched');
select is(pg_temp.back(2, null, true), false, 'nor is anything without a message');

select * from finish();
rollback;
