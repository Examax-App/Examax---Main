-- AI-core item 0: the tutor's permissions (20261219120000_ai_permissions).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into auth.users (id, email) values ('a2cccccc-0000-4000-8000-000000000001', 'perm@example.test');

select is((select ai_permissions from public.user_settings where user_id = 'a2cccccc-0000-4000-8000-000000000001'), '{}'::jsonb, 'everyone starts at "ask"');
select lives_ok($$ update public.user_settings set ai_permissions = '{"training":"allow","roadmap":"deny","memory":"allow"}' where user_id = 'a2cccccc-0000-4000-8000-000000000001' $$, 'the known kinds, allow or deny');
select throws_ok($$ update public.user_settings set ai_permissions = '{"history":"allow"}' where user_id = 'a2cccccc-0000-4000-8000-000000000001' $$, '23514', null, 'an unknown kind is refused');
select throws_ok($$ update public.user_settings set ai_permissions = '{"training":"sometimes"}' where user_id = 'a2cccccc-0000-4000-8000-000000000001' $$, '23514', null, 'an unknown value is refused');
select throws_ok($$ update public.user_settings set ai_permissions = '{"training":null}' where user_id = 'a2cccccc-0000-4000-8000-000000000001' $$, '23514', null, 'a null value is refused');
select throws_ok($$ update public.user_settings set ai_permissions = '[]' where user_id = 'a2cccccc-0000-4000-8000-000000000001' $$, '23514', null, 'only an object');
select ok(has_column_privilege('authenticated', 'public.user_settings', 'ai_permissions', 'update'), 'the student sets their own remembered choices');
select ok(not has_column_privilege('authenticated', 'public.ai_messages', 'action_state', 'update'), 'a request is settled by the server only');

-- Free's last message (6 asked): a waiting request keeps the session open, the next reply closes it.
insert into public.ai_chats (id, user_id, title) values ('a2cccccc-0000-4000-8000-0000000000c1', 'a2cccccc-0000-4000-8000-000000000001', 'T');
insert into public.ai_messages (chat_id, user_id, role, content, tokens_est)
select 'a2cccccc-0000-4000-8000-0000000000c1', 'a2cccccc-0000-4000-8000-000000000001', 'user', 'P' || g, 1
from generate_series(1, (select l.messages_per_session from private.ai_limits('free') l)) g;
insert into public.ai_messages (chat_id, user_id, role, content, action, action_state)
values ('a2cccccc-0000-4000-8000-0000000000c1', 'a2cccccc-0000-4000-8000-000000000001', 'assistant', ' ', '{"type":"history"}', 'pending');
select is((select session_closed_at from public.ai_chats where id = 'a2cccccc-0000-4000-8000-0000000000c1'), null, 'a request on the last message keeps the session open');
insert into public.ai_messages (chat_id, user_id, role, content) values ('a2cccccc-0000-4000-8000-0000000000c1', 'a2cccccc-0000-4000-8000-000000000001', 'assistant', 'Dalej.');
select isnt((select session_closed_at from public.ai_chats where id = 'a2cccccc-0000-4000-8000-0000000000c1'), null, 'the reply after the answer closes it');
select throws_ok($$ insert into public.ai_messages (chat_id, user_id, role, content) values ('a2cccccc-0000-4000-8000-0000000000c1', 'a2cccccc-0000-4000-8000-000000000001', 'user', 'Jeszcze') $$, 'EX410', null, 'no message past the cap');

select * from finish();
rollback;
