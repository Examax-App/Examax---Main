-- A course's steps after the session closed (20261220120000_course_steps_after_close).
begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into auth.users (id, email) values ('c5cccccc-0000-4000-8000-000000000001', 'steps@example.test');
-- c1: the course allowed; c2: another conversation; c3: closed by the guard; c4: the course declined.
insert into public.ai_chats (id, user_id, title)
select ('c5cccccc-0000-4000-8000-0000000000c' || g)::uuid, 'c5cccccc-0000-4000-8000-000000000001', 'T' || g from generate_series(1, 4) g;

create function pg_temp.say(c int, r text, ref text, t int default 1, extra jsonb default '{}') returns uuid language sql as $$
  insert into public.ai_messages (chat_id, user_id, role, content, tokens_est, attachments)
  values (('c5cccccc-0000-4000-8000-0000000000c' || c)::uuid, 'c5cccccc-0000-4000-8000-000000000001', r, 'x', t,
    case when ref is null then null else jsonb_build_array(jsonb_build_object('kind', 'step', 'ref', ref, 'label', 'L') || extra) end)
  returning id $$;
create function pg_temp.closed(c int) returns timestamptz language sql as $$ select session_closed_at from public.ai_chats where id = ('c5cccccc-0000-4000-8000-0000000000c' || c)::uuid $$;
insert into public.ai_messages (id, chat_id, user_id, role, content, action, action_state)
select ('c5cccccc-0000-4000-8000-0000000000a' || g)::uuid, ('c5cccccc-0000-4000-8000-0000000000c' || g)::uuid, 'c5cccccc-0000-4000-8000-000000000001', 'assistant', 'Kurs',
  jsonb_build_object('v', 2, 'items', jsonb_build_array(jsonb_build_object('id', 'a0', 'type', 'course', 'state', s, 'proposal', '{"steps":[{},{},{}]}'::jsonb))), s
from (values (1, 'done'), (3, 'done'), (4, 'declined')) v(g, s);

update public.ai_chats set session_closed_at = now() - interval '1 hour' where user_id = 'c5cccccc-0000-4000-8000-000000000001';
update public.ai_chats set refusals = 3 where id = 'c5cccccc-0000-4000-8000-0000000000c3';

select throws_ok($$ select pg_temp.say(1, 'user', null) $$, 'EX410', null, 'an ordinary message stays refused');
select throws_ok($$ select pg_temp.say(1, 'assistant', null) $$, 'EX410', null, 'so does an ordinary reply');
select throws_ok($$ select pg_temp.say(1, 'assistant', 'c5cccccc-0000-4000-8000-0000000000a1:0') $$, 'EX410', null, 'a step''s reply needs its opening');
select lives_ok($$ select pg_temp.say(1, 'user', 'c5cccccc-0000-4000-8000-0000000000a1:0') $$, 'a step opens in a closed session');
select lives_ok($$ select pg_temp.say(1, 'assistant', 'c5cccccc-0000-4000-8000-0000000000a1:0', 50) $$, 'and its reply is kept');
select lives_ok($$ select pg_temp.say(1, 'user', 'c5cccccc-0000-4000-8000-0000000000a1:2'); select pg_temp.say(1, 'assistant', 'c5cccccc-0000-4000-8000-0000000000a1:2', 1, '{"cut":true}') $$, 'a reply cut short too');
select is(pg_temp.closed(1), now() - interval '1 hour', 'the session stays closed, since when it was');
select is((select context_used from public.ai_chats where id = 'c5cccccc-0000-4000-8000-0000000000c1'), 53, 'the tokens are added');
select throws_ok($$ select pg_temp.say(1, 'user', 'c5cccccc-0000-4000-8000-0000000000a1:3') $$, 'EX410', null, 'a step the course doesn''t have');
select throws_ok($$ select pg_temp.say(1, 'user', 'nonsense') $$, 'EX410', null, 'a reference that isn''t one');
select throws_ok($$ select pg_temp.say(2, 'user', 'c5cccccc-0000-4000-8000-0000000000a1:0') $$, 'EX410', null, 'another conversation''s course');
select throws_ok($$ select pg_temp.say(3, 'user', 'c5cccccc-0000-4000-8000-0000000000a3:0') $$, 'EX410', null, 'a conversation the guard closed');
select throws_ok($$ select pg_temp.say(4, 'user', 'c5cccccc-0000-4000-8000-0000000000a4:0') $$, 'EX410', null, 'a course that wasn''t allowed');

-- Taken back (the model didn't answer): the session stays closed.
select set_config('test.opening', pg_temp.say(1, 'user', 'c5cccccc-0000-4000-8000-0000000000a1:1')::text, true);
update public.ai_messages set created_at = now() + interval '1 second' where id = current_setting('test.opening')::uuid;
select private.undo_ai_turn('c5cccccc-0000-4000-8000-0000000000c1', current_setting('test.opening')::uuid);
select is((select count(*)::int from public.ai_messages where id = current_setting('test.opening')::uuid), 0, 'an unanswered step is taken back');
select is(pg_temp.closed(1), now() - interval '1 hour', 'and leaves the session closed');

-- An open session: the step counts, and opens past the messages too.
update public.ai_chats set session_closed_at = null where id = 'c5cccccc-0000-4000-8000-0000000000c1';
select pg_temp.say(1, 'user', null) from generate_series(1, (select l.messages_per_session from private.ai_limits('free') l) - 2);
select throws_ok($$ select pg_temp.say(1, 'user', null) $$, 'EX410', null, 'steps count among the session''s messages');
select lives_ok($$ select pg_temp.say(1, 'user', 'c5cccccc-0000-4000-8000-0000000000a1:1') $$, 'a step opens past them');

select ok(not has_table_privilege('authenticated', 'public.ai_messages', 'insert') and not has_table_privilege('anon', 'public.ai_messages', 'insert'), 'only the server writes messages');
select * from finish();
rollback;
