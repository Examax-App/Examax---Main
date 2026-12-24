-- The AI layer before the key (migration 20261213120000_ai_plan_limits, round E6): the per-plan call settings, one
-- UPDATE changes them, the tokens per conversation stay the server's, the running summary's cap, and the memory the app
-- syncs (memory.put) within the plan's cap. Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(33);

insert into auth.users (id, email) values
  ('e6aaaaaa-0000-4000-8000-000000000001', 'e6-free@test.local'),
  ('e6aaaaaa-0000-4000-8000-000000000002', 'e6-max@test.local');
update public.user_plans set plan = 'max' where user_id = 'e6aaaaaa-0000-4000-8000-000000000002';

-- ══ The per-plan settings ════════════════════════════════════════════════

select is((select array_agg(reply_tokens order by plan) from private.plan_settings), array[1000, 1500, 1800], 'reply_tokens 1000 / 1500 / 1800');
select is((select array_agg(input_tokens_per_message order by plan) from private.plan_settings), array[3000, 6000, 12000], 'input_tokens_per_message 3000 / 6000 / 12000');
select is((select array_agg(history_messages order by plan) from private.plan_settings), array[4, 8, 12], 'history_messages 4 / 8 / 12');
select is((select array_agg(tool_steps order by plan) from private.plan_settings), array[2, 3, 3], 'tool_steps 2 / 3 / 3');
select hasnt_column('private', 'ai_settings', 'reply_tokens', 'the flat reply cap is gone: it is the plan''s');
select is((public.ai_settings() -> 'plans' -> 'free' ->> 'history_messages')::int, 4, 'the route reads Free''s history window');
update private.plan_settings set history_messages = 2 where plan = 'free';
select is((public.ai_settings() -> 'plans' -> 'free' ->> 'history_messages')::int, 2, 'one UPDATE changes the number the route reads');
select throws_ok($$ update private.plan_settings set tool_steps = 11 where plan = 'max' $$, '23514', null, 'a tool-step count out of range is refused');
select is((public.ai_settings() -> 'plans' -> 'max' ->> 'context_budget')::int, 27600, 'Max''s derived budget follows its reply cap (12 × (500 + 1800))');

-- ══ Tokens per conversation: the server's ════════════════════════════════

insert into public.ai_chats (id, user_id, title) values ('e6cccccc-0000-4000-8000-000000000001', 'e6aaaaaa-0000-4000-8000-000000000001', '');
select public.add_chat_tokens('e6aaaaaa-0000-4000-8000-000000000001', 'e6cccccc-0000-4000-8000-000000000001', 300, 120, 40);
select public.add_chat_tokens('e6aaaaaa-0000-4000-8000-000000000001', 'e6cccccc-0000-4000-8000-000000000001', 200, 80, 0);
select is((select array[tokens_in, tokens_out, tokens_summary] from private.ai_chat_tokens where chat_id = 'e6cccccc-0000-4000-8000-000000000001'), array[500, 200, 40]::bigint[], 'in, out and summary add up per conversation');
select is((select tokens_used::int from public.ai_usage_daily where user_id = 'e6aaaaaa-0000-4000-8000-000000000001' and day = (now() at time zone 'Europe/Warsaw')::date), 740, 'and every real token counts toward the student''s month');
select is(jsonb_array_length(public.ai_chat_tokens_week()), 1, 'the dev panel reads the week''s conversations');
select ok(not has_table_privilege('authenticated', 'private.ai_chat_tokens', 'select'), 'a student can''t read the tokens');
select ok(not has_function_privilege('authenticated', 'public.add_chat_tokens(uuid, uuid, bigint, bigint, bigint)', 'execute'), 'a student can''t add tokens');
select throws_ok($$ select public.add_chat_tokens('e6aaaaaa-0000-4000-8000-000000000002', 'e6cccccc-0000-4000-8000-000000000001', 1, 1, 0) $$, 'EX404', 'chat_not_found', 'another student''s chat is refused');
-- A chat deleted while its answer was being written (CHATS 1.4): its tokens still count, without a row of its own.
insert into public.ai_chats (id, user_id, title) values ('e6cccccc-0000-4000-8000-000000000002', 'e6aaaaaa-0000-4000-8000-000000000002', '');
delete from public.ai_chats where id = 'e6cccccc-0000-4000-8000-000000000002';
select public.add_chat_tokens('e6aaaaaa-0000-4000-8000-000000000002', 'e6cccccc-0000-4000-8000-000000000002', 100, 50, 0);
select is((select tokens_used::int from public.ai_usage_daily where user_id = 'e6aaaaaa-0000-4000-8000-000000000002' and day = (now() at time zone 'Europe/Warsaw')::date), 150, 'a deleted chat''s tokens count toward the month');
select is((select count(*)::int from private.ai_chat_tokens where chat_id = 'e6cccccc-0000-4000-8000-000000000002'), 0, 'and leave no row');
select ok(not has_function_privilege('authenticated', 'public.ai_chat_tokens_week()', 'execute'), 'a student can''t read the week');

-- ══ The running summary ══════════════════════════════════════════════════

select throws_ok($$ update public.ai_chats set summary = repeat('x', 1201) where id = 'e6cccccc-0000-4000-8000-000000000001' $$, '23514', null, 'the summary holds at most 1 200 characters');

-- ══ Memory synced from the app ═══════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.put_memory('e6dddddd-0000-4000-8000-000000000001', 'learning', 'notatka', 'user') $$, 'EX403', 'memory_not_in_plan', 'Free: no memory');

select set_config('request.jwt.claims', '{"sub":"e6aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.put_memory('e6dddddd-0000-4000-8000-000000000002', 'learning', 'Ma trudności z funkcją.', 'auto', 'weak:functions'), 'e6dddddd-0000-4000-8000-000000000002'::uuid, 'Max: an automatic item is kept under its own id');
select public.put_memory('e6dddddd-0000-4000-8000-000000000002', 'learning', 'Ma trudności z funkcją kwadratową.', 'auto', 'weak:functions');
select is((select text from public.tutor_memory where id = 'e6dddddd-0000-4000-8000-000000000002'), 'Ma trudności z funkcją kwadratową.', 'the same id rewrites it in place');
select public.put_memory('e6dddddd-0000-4000-8000-000000000003', 'learning', 'Inne urządzenie.', 'auto', 'weak:functions');
select is((select count(*)::int from public.tutor_memory where key = 'weak:functions'), 1, 'the same key from another device is one note, not two');
select throws_ok($$ select public.put_memory('e6dddddd-0000-4000-8000-000000000004', 'learning', 'x', 'tutor') $$, 'EX422', 'invalid_source', 'the app can''t write the tutor''s own notes');
select public.add_memory('learning', 'Notatka korepetytora.');
select is((select source from public.tutor_memory where text = 'Notatka korepetytora.'), 'tutor', 'save_memory''s notes are marked as the tutor''s');

reset role;
update private.plan_settings set history_messages = 4 where plan = 'free';
insert into public.tutor_memory (id, user_id, section, text) values ('e6dddddd-0000-4000-8000-000000000009', 'e6aaaaaa-0000-4000-8000-000000000001', 'learning', 'cudza');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select public.put_memory('e6dddddd-0000-4000-8000-000000000009', 'learning', 'przejęta', 'user') $$, 'EX403', 'not_your_memory', 'another student''s item can''t be rewritten');

-- ══ Conversations are the server's to write; an exam profile takes its own with it (CHATS part 2) ═══

select ok(not has_table_privilege('authenticated', 'public.ai_messages', 'insert') and not has_any_column_privilege('authenticated', 'public.ai_messages', 'insert'), 'a student can''t write a message');
select ok(not has_table_privilege('authenticated', 'public.ai_chats', 'insert') and not has_any_column_privilege('authenticated', 'public.ai_chats', 'insert'), 'a student can''t make a conversation');
select ok(not has_column_privilege('authenticated', 'public.ai_messages', 'content', 'update') and not has_column_privilege('authenticated', 'public.ai_messages', 'action', 'update'), 'nor rewrite a reply or a proposal');

reset role;
insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence) values ('e6eeeeee-0000-4000-8000-000000000001', 'e6aaaaaa-0000-4000-8000-000000000002', 'e8', 'basic', array['math'], '2027-05-12', 3, 1);
insert into public.ai_chats (id, user_id, title, exam_profile_id) values ('e6cccccc-0000-4000-8000-000000000003', 'e6aaaaaa-0000-4000-8000-000000000002', 'z profilu', 'e6eeeeee-0000-4000-8000-000000000001');
insert into public.ai_chats (id, user_id, title) values ('e6cccccc-0000-4000-8000-000000000004', 'e6aaaaaa-0000-4000-8000-000000000002', 'bez profilu');
insert into public.practice_templates (id, user_id, title, subject_id, mode, exam_profile_id) values ('e6ffffff-0000-4000-8000-000000000001', 'e6aaaaaa-0000-4000-8000-000000000002', 'z profilu', (select id from public.subjects limit 1), 'learning', 'e6eeeeee-0000-4000-8000-000000000001');
insert into public.training_sessions (id, user_id, exam_profile_id, kind, mode, subject_id) values ('e6abcdef-0000-4000-8000-000000000001', 'e6aaaaaa-0000-4000-8000-000000000002', 'e6eeeeee-0000-4000-8000-000000000001', 'practice', 'learning', (select id from public.subjects limit 1));
delete from public.exam_profiles where id = 'e6eeeeee-0000-4000-8000-000000000001';
select ok((select profile_removed_at is not null from public.training_sessions where id = 'e6abcdef-0000-4000-8000-000000000001'), 'its sessions stay for the limits, marked');
select is((select chats_kept from private.ai_limits('free')), 1000, 'Free keeps as many conversations as any plan');
select is((select array_agg(title) from public.ai_chats where id in ('e6cccccc-0000-4000-8000-000000000003', 'e6cccccc-0000-4000-8000-000000000004')), array['bez profilu'], 'a removed exam profile takes its conversations, and no other');
select is((select count(*)::int from public.practice_templates where id = 'e6ffffff-0000-4000-8000-000000000001'), 0, 'and its saved trainings');

select * from finish();
rollback;
