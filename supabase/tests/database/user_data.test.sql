-- User data foundation (20261121005829_user_data; docs/database/SCHEMA.md §4a).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(66);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('d3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'ud.ch', 'ud-ch', 'Rozdział', 96),
  ('d3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'd3333333-0000-4000-8000-000000000001', 'topic', 'ud.ch.t', 'ud-t', 'Temat', 1),
  ('d3333333-0000-4000-8000-000000000004', (select id from public.subjects where code = 'math'), 'd3333333-0000-4000-8000-000000000001', 'topic', 'ud.ch.empty', 'ud-empty', 'Pusty temat', 2);
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('d3333333-0000-4000-8000-000000000003', (select id from public.subjects where code = 'math'), 'd3333333-0000-4000-8000-000000000002', 'concept', 'ud.ch.t.c', 'ud-c', 'Pojęcie', 1);
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('d1111111-0000-4000-8000-000000000001', 'ud-a', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2091, 'main', 'exam', '2091-05-05', 180, true, true, 3, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('d2222222-0000-4000-8000-000000000001', 'd1111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Na temat', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('d2222222-0000-4000-8000-000000000002', 'd1111111-0000-4000-8000-000000000001', '2', 'closed_single', 'Na pojęcie', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('d2222222-0000-4000-8000-000000000003', 'd1111111-0000-4000-8000-000000000001', '3', 'closed_single', 'Szkic', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'draft');
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values
  ('d2222222-0000-4000-8000-000000000001', 'd3333333-0000-4000-8000-000000000002', true, 'human'),
  ('d2222222-0000-4000-8000-000000000002', 'd3333333-0000-4000-8000-000000000003', true, 'human'),
  ('d2222222-0000-4000-8000-000000000003', 'd3333333-0000-4000-8000-000000000002', true, 'human'),
  ('d2222222-0000-4000-8000-000000000001', 'd3333333-0000-4000-8000-000000000003', false, 'human');

-- U1 Free, U2 Pro, U3 Max.
insert into auth.users (id, email) values
  ('daaaaaaa-0000-4000-8000-000000000001', 'ud-1@test.local'),
  ('daaaaaaa-0000-4000-8000-000000000002', 'ud-2@test.local'),
  ('daaaaaaa-0000-4000-8000-000000000003', 'ud-3@test.local');
update public.user_plans set plan = 'pro' where user_id = 'daaaaaaa-0000-4000-8000-000000000002';
update public.user_plans set plan = 'max' where user_id = 'daaaaaaa-0000-4000-8000-000000000003';

-- ══ user_settings: one row with every profile ════════════════════════════

select is((select count(*)::int from public.user_settings where user_id in ('daaaaaaa-0000-4000-8000-000000000001', 'daaaaaaa-0000-4000-8000-000000000002', 'daaaaaaa-0000-4000-8000-000000000003')), 3, 'a sign-up creates the settings row');
select throws_ok($$ update public.user_settings set notifications = jsonb_build_object('x', repeat('y', 5000)) where user_id = 'daaaaaaa-0000-4000-8000-000000000001' $$, '23514', null, 'notifications are at most 4 KB');

-- ══ anon gets nothing ════════════════════════════════════════════════════

set local role anon;
select throws_ok($$ select * from public.user_settings $$, '42501', null, 'anon: user_settings');
select throws_ok($$ select * from public.practice_templates $$, '42501', null, 'anon: practice_templates');
select throws_ok($$ select * from public.tutor_agents $$, '42501', null, 'anon: tutor_agents');
select throws_ok($$ select * from public.ai_chats $$, '42501', null, 'anon: ai_chats');
select throws_ok($$ select * from public.ai_messages $$, '42501', null, 'anon: ai_messages');
select throws_ok($$ select * from public.tutor_memory $$, '42501', null, 'anon: tutor_memory');
select throws_ok($$ select * from public.activity_events $$, '42501', null, 'anon: activity_events');
select throws_ok($$ select * from public.billing_customers $$, '42501', null, 'anon: billing_customers');
select throws_ok($$ select * from public.subscriptions $$, '42501', null, 'anon: subscriptions');
select throws_ok($$ select * from public.stripe_events $$, '42501', null, 'anon: stripe_events');
select throws_ok($$ select public.consume_ai_session() $$, '42501', null, 'anon: consume_ai_session');
select throws_ok($$ select * from public.topic_task_counts('mp', 'math') $$, '42501', null, 'anon: topic_task_counts');
select throws_ok($$ select public.topic_task_total(array['mp'], 'math', array['ud.ch.t']) $$, '42501', null, 'anon: topic_task_total');
select throws_ok($$ select public.add_memory('learning', 'x') $$, '42501', null, 'anon: add_memory');
select throws_ok($$ select public.create_tutor_agent('A', 'round') $$, '42501', null, 'anon: create_tutor_agent');
reset role;

-- ══ Rows of the student's own (as postgres, then as U1) ══════════════════

insert into public.practice_templates (user_id, title, subject_id, mode)
select 'daaaaaaa-0000-4000-8000-000000000001', 'Szablon ' || g, (select id from public.subjects where code = 'math'), 'learning' from generate_series(1, 49) g;
insert into public.billing_customers (user_id, stripe_customer_id) values ('daaaaaaa-0000-4000-8000-000000000001', 'cus_TestOne');
insert into public.subscriptions (id, user_id, status, price_id, plan, period) values ('sub_TestOne', 'daaaaaaa-0000-4000-8000-000000000001', 'active', 'price_x', 'pro', 'monthly');
insert into public.stripe_events (id, type) values ('evt_TestOne', 'customer.subscription.created');
insert into public.ai_chats (id, user_id, title) values ('dcccccc0-0000-4000-8000-000000000001', 'daaaaaaa-0000-4000-8000-000000000001', 'Rozmowa U1');
insert into public.ai_messages (chat_id, user_id, role, content, tokens_est) values ('dcccccc0-0000-4000-8000-000000000001', 'daaaaaaa-0000-4000-8000-000000000001', 'user', 'Pytanie', 10);
insert into public.activity_events (user_id, kind, title) values ('daaaaaaa-0000-4000-8000-000000000001', 'profile', 'Profil');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"daaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select lives_ok($$ insert into public.practice_templates (user_id, title, subject_id, mode) values ('daaaaaaa-0000-4000-8000-000000000001', 'Pięćdziesiąty', (select id from public.subjects where code = 'math'), 'learning') $$, 'the 50th saved training goes in');
select throws_ok($$ insert into public.practice_templates (user_id, title, subject_id, mode) values ('daaaaaaa-0000-4000-8000-000000000001', 'Pięćdziesiąty pierwszy', (select id from public.subjects where code = 'math'), 'learning') $$, 'EX422', 'template_limit', 'the 51st is refused');

select ok(public.create_tutor_agent('Mój', 'round') is not null, 'Free: the first custom tutor');
select throws_ok($$ select public.create_tutor_agent('Drugi', 'round') $$, 'EX429', 'agent_limit', 'Free: the second is refused');
select throws_ok($$ insert into public.tutor_agents (user_id, name, face) values ('daaaaaaa-0000-4000-8000-000000000001', 'Obejście', 'round') $$, '42501', null, 'a tutor cannot be inserted around the RPC');

select throws_ok($$ select public.add_memory('learning', 'Myli procenty') $$, 'EX403', 'memory_not_in_plan', 'Free: no memory items');
select throws_ok($$ insert into public.ai_messages (chat_id, user_id, role, content) values ('dcccccc0-0000-4000-8000-000000000001', 'daaaaaaa-0000-4000-8000-000000000001', 'assistant', 'Podrobiona odpowiedź') $$, '42501', null, 'a student cannot write messages');
select throws_ok($$ insert into public.subscriptions (id, user_id, status, price_id, plan, period) values ('sub_Fake', 'daaaaaaa-0000-4000-8000-000000000001', 'active', 'p', 'max', 'yearly') $$, '42501', null, 'a student cannot write subscriptions');
select throws_ok($$ select * from public.stripe_events $$, '42501', null, 'a student cannot read stripe_events');
select throws_ok($$ update public.ai_usage_daily set sessions_used = 0 $$, '42501', null, 'a student cannot write AI usage');
select is((select count(*)::int from public.subscriptions), 1, 'U1 reads their own subscription');

-- ══ U2 can't reach U1's rows ═════════════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"daaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.practice_templates), 0, 'U2 sees no templates of U1');
select is((select count(*)::int from public.ai_chats) + (select count(*)::int from public.ai_messages), 0, 'U2 sees no chats or messages of U1');
select is((select count(*)::int from public.billing_customers) + (select count(*)::int from public.subscriptions), 0, 'U2 sees no billing of U1');
-- U2's own "Plan: Pro" line (the plan trigger, E1) is theirs; nothing of U1's shows.
select is((select count(*)::int from public.activity_events where user_id <> 'daaaaaaa-0000-4000-8000-000000000002') + (select count(*)::int from public.tutor_agents), 0, 'U2 sees no activity or tutors of U1');
select is((select count(*)::int from public.user_settings), 1, 'U2 sees only their own settings');
select throws_ok($$ insert into public.practice_templates (user_id, title, subject_id, mode) values ('daaaaaaa-0000-4000-8000-000000000001', 'Cudzy', (select id from public.subjects where code = 'math'), 'learning') $$, '42501', null, 'U2 cannot insert for U1');
update public.user_settings set appearance = 'dark' where user_id = 'daaaaaaa-0000-4000-8000-000000000001';
delete from public.ai_chats where id = 'dcccccc0-0000-4000-8000-000000000001';
reset role;
select is((select appearance from public.user_settings where user_id = 'daaaaaaa-0000-4000-8000-000000000001'), 'light', 'U2 cannot change U1''s settings');
select is((select count(*)::int from public.ai_chats where id = 'dcccccc0-0000-4000-8000-000000000001'), 1, 'U2 cannot delete U1''s chat');

-- ══ Memory caps: Max only (E1, 21 Nov: Free 0, Pro 0, Max 200) ══════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"daaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$ select public.add_memory('learning', 'Myli procenty') $$, 'EX403', 'memory_not_in_plan', 'Pro: no memory items');
reset role;
select private.save_memory('daaaaaaa-0000-4000-8000-000000000003', 'learning', 'Notatka ' || g) from generate_series(1, 199) g;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"daaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select ok(public.add_memory('learning', 'Dwusetna') is not null, 'Max: the 200th memory item');
select throws_ok($$ select public.add_memory('learning', 'Dwieście pierwsza') $$, 'EX429', 'memory_full', 'Max: the 201st is refused');
delete from public.tutor_memory where text = 'Notatka 1';
select throws_ok($$ select public.add_memory('learning', repeat('x', 281)) $$, '23514', null, 'an item is at most 280 characters');
select is((select count(*)::int from public.tutor_memory), 199, 'the student lists and deletes their own items');
reset role;

-- ══ Chats: kept per plan, messages per chat, the context budget ══════════

insert into public.ai_chats (user_id, title, created_at)
select 'daaaaaaa-0000-4000-8000-000000000001', 'Stara ' || g, now() - make_interval(days => 1000 - g) from generate_series(1, 999) g;
select is((select count(*)::int from public.ai_chats where user_id = 'daaaaaaa-0000-4000-8000-000000000001'), 1000, 'Free: 1,000 chats kept, only against abuse (20261220110000)');
insert into public.ai_chats (user_id, title) values ('daaaaaaa-0000-4000-8000-000000000001', 'Nowa');
select is((select count(*)::int from public.ai_chats where user_id = 'daaaaaaa-0000-4000-8000-000000000001'), 1000, 'the 1,001st makes room');
select is((select count(*)::int from public.ai_chats where title = 'Stara 1'), 0, 'by deleting the oldest');

select throws_ok($$ insert into public.ai_messages (chat_id, user_id, role, content) values ((select id from public.ai_chats where title = 'Nowa'), 'daaaaaaa-0000-4000-8000-000000000001', 'user', repeat('x', 8001)) $$, '23514', null, 'a message is at most 8 000 characters');
insert into public.ai_messages (chat_id, user_id, role, content, tokens_est) values ((select id from public.ai_chats where title = 'Nowa'), 'daaaaaaa-0000-4000-8000-000000000001', 'assistant', 'Długa odpowiedź', 9000);
select ok((select session_closed_at from public.ai_chats where title = 'Nowa') is not null, 'Free: the session closes at its budget, 9 000 tokens (20261219130000)');
select throws_ok($$ insert into public.ai_messages (chat_id, user_id, role, content) values ((select id from public.ai_chats where title = 'Nowa'), 'daaaaaaa-0000-4000-8000-000000000001', 'user', 'Jeszcze') $$, 'EX410', 'session_closed', 'then refuses');
-- 200 messages counted on insert (no message_count column since E1); the tutor's, so the per-session question cap stays out of it.
insert into public.ai_messages (chat_id, user_id, role, content)
select (select id from public.ai_chats where title = 'Stara 19'), 'daaaaaaa-0000-4000-8000-000000000001', 'assistant', 'Wiadomość ' || g from generate_series(1, 200) g;
select throws_ok($$ insert into public.ai_messages (chat_id, user_id, role, content) values ((select id from public.ai_chats where title = 'Stara 19'), 'daaaaaaa-0000-4000-8000-000000000001', 'user', 'Dwieście pierwsza') $$, 'EX422', 'chat_full', 'at most 200 messages per chat');

-- ══ consume_ai_session: the day and the month, Europe/Warsaw ═════════════════════

-- Free, Wednesday 18 Nov 2026, 23:30 in Warsaw (22:30 UTC).
select is(private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000001', '2026-11-18 23:30+01') ->> 'left', '2', 'Free: 2 left after the first');
select private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000001', '2026-11-18 23:31+01');
select private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000001', '2026-11-18 23:32+01');
select throws_ok($$ select private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000001', '2026-11-18 23:33+01') $$, 'EX429', 'ai_daily_limit', 'the 4th that day is refused');
-- 00:30 in Warsaw is still 18 Nov in UTC: the day is Warsaw's.
select is(private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000001', '2026-11-19 00:30+01') ->> 'left', '2', 'it resets at Warsaw midnight');

-- Pro: no weekly cap since 29 Nov (20261129120000_ai_plan_settings): 38 sessions earlier in the week don't matter, 15 a day do.
insert into public.ai_usage_daily (user_id, day, sessions_used) values
  ('daaaaaaa-0000-4000-8000-000000000002', '2026-11-16', 10), ('daaaaaaa-0000-4000-8000-000000000002', '2026-11-17', 10),
  ('daaaaaaa-0000-4000-8000-000000000002', '2026-11-18', 10), ('daaaaaaa-0000-4000-8000-000000000002', '2026-11-21', 8);
-- Two calls back to back, as two tabs would make them; the second sees the first.
select is(private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000002', '2026-11-22 20:00+01'), '{"by": "day", "left": 14}'::jsonb, 'Pro: the 39th of the week opens, 14 left today');
select is(private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000002', '2026-11-22 20:00+01'), '{"by": "day", "left": 13}'::jsonb, 'a second call at the same moment counts after the first');
update public.ai_usage_daily set sessions_used = 15 where user_id = 'daaaaaaa-0000-4000-8000-000000000002' and day = '2026-11-22';
select throws_ok($$ select private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000002', '2026-11-22 23:30+01') $$, 'EX429', 'ai_daily_limit', 'Pro: the 16th session of the day is refused');
select is((select sessions_used::int from public.ai_usage_daily where user_id = 'daaaaaaa-0000-4000-8000-000000000002' and day = '2026-11-22'), 15, 'a refusal counts nothing');
select is(private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000002', '2026-11-23 00:30+01'), '{"by": "day", "left": 14}'::jsonb, 'it resets at Warsaw midnight');
-- The month's token budget (Pro 3 500 000) stops new sessions, whatever is left today.
insert into public.ai_usage_daily (user_id, day, tokens_used) values ('daaaaaaa-0000-4000-8000-000000000002', '2026-12-01', 3499300);
select throws_ok($$ select private.consume_ai_session_at('daaaaaaa-0000-4000-8000-000000000002', '2026-12-02 12:00+01') $$, 'EX429', 'ai_monthly_limit', 'Pro: a spent month opens no session');

-- ══ topic_task_counts ════════════════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"daaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select published from public.topic_task_counts('mp', 'math') where topic_key = 'ud.ch.t'), 2, 'a topic counts its own and its concepts'' published tasks');
select is((select published from public.topic_task_counts('matura', 'math') where topic_key = 'ud.ch.empty'), 0, 'a topic with none is 0 (by exam kind)');
select is(public.topic_task_total(array['mp'], 'math', array['ud.ch.t']), 2, 'total: a task tagged with a topic and its concept counts once, drafts not at all');
-- The builder's kind chips (20261129140000_task_kind_counts) count the same tasks as "Dostępne", split by kind.
select is((select sum(value::int)::int from jsonb_each_text(public.topic_task_kinds(array['mp'], 'math', array['ud.ch.t']))), public.topic_task_total(array['mp'], 'math', array['ud.ch.t']), 'kinds: the four counts add up to the total');
select is((select count(*)::int from jsonb_object_keys(public.topic_task_kinds(array['mp'], 'math', '{}'))), 4, 'kinds: always the four, a kind without tasks as 0');
select is(public.topic_task_total(array['matura'], 'math', array['ud.ch']), 2, 'total: a chapter key takes the topics under it (by exam kind)');
select is(public.topic_task_total(array['mp'], 'math', array['ud.ch.empty']), 0, 'total: an empty topic is 0');
select throws_ok($$ select public.topic_task_total('{}', 'math', null) $$, 'EX422', null, 'total: no exam is refused');
reset role;

-- ══ activity_events: 180 days ════════════════════════════════════════════

-- The old row goes in without its own prune firing, as if written 200 days ago.
set local session_replication_role = replica;
insert into public.activity_events (user_id, kind, title, created_at) values ('daaaaaaa-0000-4000-8000-000000000003', 'profile', 'Stare', now() - interval '200 days');
set local session_replication_role = origin;
insert into public.activity_events (user_id, kind, title) values ('daaaaaaa-0000-4000-8000-000000000003', 'profile', 'Nowe');
select is((select array_agg(title) from public.activity_events where user_id = 'daaaaaaa-0000-4000-8000-000000000003' and title in ('Stare', 'Nowe')), array['Nowe'], 'events older than 180 days are pruned');

select * from finish();
rollback;
