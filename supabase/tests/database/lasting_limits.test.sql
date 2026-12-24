-- BE2 step 5 (20261224120000_lasting_limits): request windows, and the tutor's replies being written.
begin;
create extension if not exists pgtap with schema extensions;
select plan(26);

create function pg_temp.k(n int) returns text language sql as $$ select repeat(n::text, 64) $$;
create function pg_temp.one(n int, most int) returns int language sql as $$
  select public.take_request(jsonb_build_array(jsonb_build_object('key', pg_temp.k(n), 'max', most, 'seconds', 60))) $$;
create function pg_temp.hits(n int) returns int language sql as $$ select coalesce((select hits from private.request_windows where key = pg_temp.k(n)), 0) $$;

-- ══ Windows ══════════════════════════════════════════════════════════════
select is(pg_temp.one(1, 2), 0, 'the first goes on');
select is(pg_temp.one(1, 2), 0, 'so does the last one allowed');
select ok(pg_temp.one(1, 2) between 1 and 60, 'one more waits, at most the window');
select is(pg_temp.hits(1), 2, 'a refused request isn''t counted');
select ok(public.take_request(jsonb_build_array(
  jsonb_build_object('key', pg_temp.k(1), 'max', 2, 'seconds', 60), jsonb_build_object('key', pg_temp.k(2), 'max', 9, 'seconds', 60))) > 0, 'one full limit refuses the request');
select is(pg_temp.hits(2), 0, 'and the other isn''t used up');
update private.request_windows set reset_at = now() - interval '1 second' where key = pg_temp.k(1);
select is(pg_temp.one(1, 2), 0, 'a window that is over opens again');
select is(pg_temp.hits(1), 1, 'from one');
select throws_ok($$ select public.take_request('[]') $$, 'EX422', null, 'no limits is a mistake');
select throws_ok($$ select public.take_request('[{"key": "plain", "max": 1, "seconds": 1}]') $$, '23514', null, 'a key that isn''t a hash is refused');
update private.request_windows set reset_at = now() - interval '1 second' where key = pg_temp.k(1);
do $$ begin perform public.prune_request_windows(50000); end $$;
select is(pg_temp.hits(1), 0, 'pruning takes a window that is over');

-- ══ Replies ══════════════════════════════════════════════════════════════
insert into auth.users (id, email) values
  ('55aaaaaa-0000-4000-8000-000000000001', 'll-one@test.local'), ('55aaaaaa-0000-4000-8000-000000000002', 'll-two@test.local');
insert into public.ai_chats (id, user_id, title) values
  ('55cccccc-0000-4000-8000-000000000001', '55aaaaaa-0000-4000-8000-000000000001', 'A');
insert into public.ai_messages (id, chat_id, user_id, role, content) values
  ('55dddddd-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001', '55aaaaaa-0000-4000-8000-000000000001', 'assistant', 'x');
create temp table r as select public.begin_ai_reply('55aaaaaa-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001', '55dddddd-0000-4000-8000-000000000001') as id;

select isnt((select id from r), null, 'a reply begins');
select is(public.begin_ai_reply('55aaaaaa-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001', '55dddddd-0000-4000-8000-000000000001'), null, 'a second one for the same answer doesn''t');
select throws_ok($$ select public.begin_ai_reply('55aaaaaa-0000-4000-8000-000000000002', '55cccccc-0000-4000-8000-000000000001') $$, 'EX404', null, 'nor one in another student''s conversation');
select is(public.stop_ai_replies('55aaaaaa-0000-4000-8000-000000000002', '55cccccc-0000-4000-8000-000000000001'), false, 'another student stops nothing');
select is(public.ai_reply_stopped((select id from r)), false, 'it goes on');
select is(public.stop_ai_replies('55aaaaaa-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001'), true, 'its own student stops it');
select is(public.ai_reply_stopped((select id from r)), true, 'and its server sees that');
select lives_ok($$ select public.end_ai_reply((select id from r)) $$, 'it ends');
select is(public.stop_ai_replies('55aaaaaa-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001'), false, 'nothing left to stop');
select isnt(public.begin_ai_reply('55aaaaaa-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001', '55dddddd-0000-4000-8000-000000000001'), null, 'the answer can be written again');
update private.ai_replies set started_at = now() - interval '11 minutes';
select isnt(public.begin_ai_reply('55aaaaaa-0000-4000-8000-000000000001', '55cccccc-0000-4000-8000-000000000001', '55dddddd-0000-4000-8000-000000000001'), null, 'also when a server died writing it');

-- ══ Who may call ═════════════════════════════════════════════════════════
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['anon', 'authenticated']) who
  where n.nspname in ('public', 'private') and p.proname in ('take_request', 'prune_request_windows', 'begin_ai_reply', 'stop_ai_replies', 'ai_reply_stopped', 'end_ai_reply')
    and has_function_privilege(who, p.oid, 'execute')), 0, 'no student can call any of them');
select ok(has_function_privilege('service_role', 'public.take_request(jsonb)', 'execute'), 'the server can');
select ok(not has_table_privilege('authenticated', 'private.request_windows', 'select'), 'a student can''t read the windows');
select ok(not has_table_privilege('authenticated', 'private.ai_replies', 'select'), 'nor the replies');
select * from finish();
rollback;
