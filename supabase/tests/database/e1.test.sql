-- E1, the per-user backend's gaps (20261121185328_user_backend; docs/database/SCHEMA.md §4b).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(49);

-- What the app does before it shows a task: only an opened task can be answered (SEC2).
create function pg_temp.open_tasks(session uuid) returns void language plpgsql as $$ begin perform public.get_session_task(session, st.position) from public.session_tasks st where st.session_id = session order by st.position; end $$;

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('e1x', 'Egzamin E1', 'matura', 'basic', true, 95) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('e3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'e1.ch', 'e1-ch', 'Rozdział E1', 97);
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('e3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'e3333333-0000-4000-8000-000000000001', 'topic', 'e1.ch.a', 'e1-a', 'Temat A', 1),
  ('e3333333-0000-4000-8000-000000000003', (select id from public.subjects where code = 'math'), 'e3333333-0000-4000-8000-000000000001', 'topic', 'e1.ch.b', 'e1-b', 'Temat B', 2);

-- One exam paper, 2025-05-08: a closed task (1 pt) and an open one (2 pt) on Temat A.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('e1111111-0000-4000-8000-000000000001', 'e1-paper', (select id from public.exams where code = 'e1x'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2025, 'main', 'exam', '2025-05-08', 60, true, true, 3, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('e2222222-0000-4000-8000-000000000001', 'e1111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Zamknięte', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-000000000002', 'e1111111-0000-4000-8000-000000000001', '2', 'open_long', 'Otwarte', null, 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values ('e2222222-0000-4000-8000-000000000001', '{"choice":"A"}'), ('e2222222-0000-4000-8000-000000000002', '{}');
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values ('e2222222-0000-4000-8000-000000000002', 'e3333333-0000-4000-8000-000000000002', true, 'human');

-- 1 Free, 2 Pro, 3 Max, 4 Free (the other student).
insert into auth.users (id, email) values
  ('eaaaaaaa-0000-4000-8000-000000000001', 'e1-1@test.local'), ('eaaaaaaa-0000-4000-8000-000000000002', 'e1-2@test.local'),
  ('eaaaaaaa-0000-4000-8000-000000000003', 'e1-3@test.local'), ('eaaaaaaa-0000-4000-8000-000000000004', 'e1-4@test.local');
update public.user_plans set plan = 'pro' where user_id = 'eaaaaaaa-0000-4000-8000-000000000002';
update public.user_plans set plan = 'max' where user_id = 'eaaaaaaa-0000-4000-8000-000000000003';
insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence) values
  ('e5555555-0000-4000-8000-000000000001', 'eaaaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-04', 5, 1),
  ('e5555555-0000-4000-8000-000000000004', 'eaaaaaaa-0000-4000-8000-000000000004', 'matura', 'basic', '{math}', '2027-05-04', 5, 1);
update public.profiles set active_exam_profile_id = 'e5555555-0000-4000-8000-000000000001' where id = 'eaaaaaaa-0000-4000-8000-000000000001';
insert into public.practice_templates (id, user_id, title, subject_id, mode) values
  ('e6666666-0000-4000-8000-000000000004', 'eaaaaaaa-0000-4000-8000-000000000004', 'Cudzy', (select id from public.subjects where code = 'math'), 'learning');


-- ══ anon gets nothing ════════════════════════════════════════════════════

set local role anon;
select throws_ok($$ select public.simulation_usage() $$, '42501', null, 'anon: simulation_usage');
select throws_ok($$ select public.self_mark('e2222222-0000-4000-8000-000000000001', 1) $$, '42501', null, 'anon: self_mark');
select throws_ok($$ select public.set_topic_prefs('e5555555-0000-4000-8000-000000000001', array['e1.ch.a'], 'familiar') $$, '42501', null, 'anon: set_topic_prefs');
select throws_ok($$ select * from public.user_topic_prefs $$, '42501', null, 'anon: user_topic_prefs');
select throws_ok($$ select * from public.simulation_notes $$, '42501', null, 'anon: simulation_notes');
reset role;

-- ══ Simulation limits: Free 1 in total, Pro 4 a Warsaw month, Max unlimited ══

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.sit1', public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}')::text, true);
select is(public.simulation_usage() - 'resets_at', '{"used": 1, "limit": 1, "per": "total"}'::jsonb, 'Free: one sitting used of one, in total');
-- Handed in (a paper in progress is locked to its own sitting, EX409), so the next start meets the limit itself.
select public.finish_session(current_setting('test.sit1')::uuid);
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}') $$, 'EX429', 'simulation_limit', 'Free: the second sitting is refused');
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select ok(public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}') is not null, 'another Free student still has their own');

select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select public.finish_session(public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}')) from generate_series(1, 4);
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}') $$, 'EX429', 'simulation_limit', 'Pro: the 5th sitting this month is refused');
reset role;
-- One of them moved to last month: room for one more.
update public.training_sessions set started_at = private.warsaw_month_start(now()) - interval '1 day'
where id = (select id from public.training_sessions where user_id = 'eaaaaaaa-0000-4000-8000-000000000002' and kind = 'simulation' limit 1);
select set_config('test.next_month', ((private.warsaw_month_start(now()) at time zone 'Europe/Warsaw' + interval '1 month') at time zone 'Europe/Warsaw')::text, true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select ok(public.finish_session(public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}')) is not null, 'Pro: a sitting of last month does not count');
select ok((public.simulation_usage() ->> 'resets_at')::timestamptz = current_setting('test.next_month')::timestamptz, 'Pro: resets at the next Warsaw month');

select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select public.finish_session(public.start_session('simulation', 'exam', 'math', null, 'e1111111-0000-4000-8000-000000000001', '{}')) from generate_series(1, 6);
select is(public.simulation_usage() - 'resets_at', '{"used": 6, "limit": null, "per": "month"}'::jsonb, 'Max: no limit');

-- ══ Activity: a sitting handed in, a practice started ════════════════════

select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select title || ' | ' || detail from public.activity_events where kind = 'simulation_completed' and user_id = 'eaaaaaaa-0000-4000-8000-000000000001'), 'Ukończono symulację: Matura 2025 · maj · matematyka · poziom podstawowy | 0/3 pkt · 0%', 'a sitting handed in is one line, worded as the app words it');
select set_config('test.pr1', public.start_session('practice', 'learning', 'math', array['e2222222-0000-4000-8000-000000000002']::uuid[], null, '{"topic_keys":["e1.ch.a"]}')::text, true);
select is((select title from public.activity_events where kind = 'practice_started'), 'Rozpoczęto trening: Matematyka · Temat A', 'a practice started is one line, with its derived name');

-- ══ Self-marking ═════════════════════════════════════════════════════════

select pg_temp.open_tasks(current_setting('test.pr1')::uuid);
select public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.pr1')::uuid), '{"text":"Moje rozwiązanie"}', 'Moje rozwiązanie', 1000);
select set_config('test.att', (select id::text from public.attempts where session_id = current_setting('test.pr1')::uuid), true);
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select public.self_mark(current_setting('test.att')::uuid, 2) $$, 'EX403', 'not_your_attempt', 'another student cannot mark it');
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.self_mark(current_setting('test.att')::uuid, 5), '{"points": 2, "max_points": 2}'::jsonb, 'points are clamped to the task''s maximum');
select is((select status::text || ' ' || marked_by || ' ' || correct from public.attempts where id = current_setting('test.att')::uuid), 'graded self true', 'the answer is graded, marked by the student');
select is((select answered || '/' || correct from public.user_topic_mastery where user_id = 'eaaaaaaa-0000-4000-8000-000000000001' and topic_id = 'e3333333-0000-4000-8000-000000000002'), '1/1', 'it counts on its topic');
select is((select title from public.activity_events where kind = 'topic_status' and user_id = 'eaaaaaaa-0000-4000-8000-000000000001'), 'Temat A: Do odkrycia → Przećwiczony', 'the topic''s new status is one line');
select is(public.self_mark(current_setting('test.att')::uuid, 1) ->> 'points', '1', 'the student''s own mark can be changed (20261223150000)');
reset role;
-- An open answer whose solution was never shown.
update public.session_tasks set revealed_at = null where session_id = current_setting('test.pr1')::uuid;
update public.attempts set status = 'awaiting_marking', marked_by = null where id = current_setting('test.att')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.self_mark(current_setting('test.att')::uuid, 1) $$, 'EX403', 'not_revealed', 'not before its solution is shown');

-- ══ Notes, drafts and pen marks on a sitting ═════════════════════════════

select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('test.st3', (select st.id::text from public.session_tasks st join public.training_sessions s on s.id = st.session_id where s.user_id = 'eaaaaaaa-0000-4000-8000-000000000003' order by st.created_at limit 1), true);
insert into public.simulation_notes (user_id, session_task_id, text) values ('eaaaaaaa-0000-4000-8000-000000000003', current_setting('test.st3')::uuid, 'Wrócić tu');
select is((select count(*)::int from public.simulation_notes), 1, 'a note on one''s own sitting');
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$ insert into public.simulation_notes (user_id, session_task_id, text) values ('eaaaaaaa-0000-4000-8000-000000000004', current_setting('test.st3')::uuid, 'Cudza') $$, '42501', null, 'not on another student''s sitting');
update public.session_tasks set draft_text = 'Cudzy szkic' where id = current_setting('test.st3')::uuid;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
insert into public.simulation_notes (user_id, session_task_id, text) select 'eaaaaaaa-0000-4000-8000-000000000003', current_setting('test.st3')::uuid, 'Notatka ' || g from generate_series(2, 20) g;
select throws_ok($$ insert into public.simulation_notes (user_id, session_task_id, text) values ('eaaaaaaa-0000-4000-8000-000000000003', current_setting('test.st3')::uuid, 'Dwudziesta pierwsza') $$, 'EX429', 'notes_full', 'at most 20 notes on a task');
update public.session_tasks set draft_text = 'Mój szkic', marks = '{"pen":[{"points":[1,2,3,4]}]}' where id = current_setting('test.st3')::uuid;
select is((select draft_text from public.session_tasks where id = current_setting('test.st3')::uuid), 'Mój szkic', 'the student keeps a draft and pen marks on their own task (another student''s update changed nothing)');
select throws_ok($$ update public.session_tasks set marks = jsonb_build_object('pen', repeat('x', 70000)) where id = current_setting('test.st3')::uuid $$, '23514', null, 'pen marks are at most 64 KB');
select throws_ok($$ update public.session_tasks set position = 9 where id = current_setting('test.st3')::uuid $$, '42501', null, 'nothing else of a session task is writable');

-- ══ A practice's own fields ══════════════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
update public.training_sessions set title = 'Moje procenty', origin = 'recommended', current_position = 1, elapsed_ms = 60000, reason = 'Z roadmapy' where id = current_setting('test.pr1')::uuid;
select is((select title || ' ' || origin || ' ' || current_position || ' ' || elapsed_ms from public.training_sessions where id = current_setting('test.pr1')::uuid), 'Moje procenty recommended 1 60000', 'title, origin, position and clock are the student''s to write');
select throws_ok($$ update public.training_sessions set origin = 'hack' where id = current_setting('test.pr1')::uuid $$, '23514', null, 'origin is one of the app''s');
select throws_ok($$ update public.training_sessions set template_id = 'e6666666-0000-4000-8000-000000000004' where id = current_setting('test.pr1')::uuid $$, '23503', null, 'not another student''s template');
select throws_ok($$ update public.training_sessions set status = 'completed' where id = current_setting('test.pr1')::uuid $$, '42501', null, 'the status stays the RPCs''');

-- ══ The extended subject (D2) ════════════════════════════════════════════

select throws_ok($$ update public.exam_profiles set extended_subject = 'math' where id = 'e5555555-0000-4000-8000-000000000001' $$, '23514', null, 'no extended subject at the basic level');
update public.exam_profiles set level = 'extended', extended_subject = 'math' where id = 'e5555555-0000-4000-8000-000000000001';
select is((select extended_subject from public.exam_profiles where id = 'e5555555-0000-4000-8000-000000000001'), 'math', 'a Matura extended profile keeps its subject');

-- ══ Roadmap edits ════════════════════════════════════════════════════════

select public.set_topic_prefs('e5555555-0000-4000-8000-000000000001', array['e1.ch.a', 'e1.ch.b'], 'familiar');
select is((select count(*)::int from public.user_topic_prefs where familiar), 2, 'two topics marked known');
select is((select count(*)::int from public.activity_events where kind = 'roadmap_change' and title = 'Oznaczono jako znane: Temat A, Temat B'), 1, 'as one line, worded as the app words it');
select public.set_topic_prefs('e5555555-0000-4000-8000-000000000001', array['e1.ch.a', 'e1.ch.b'], 'remove');
select is((select string_agg(title, ' | ' order by title) from public.activity_events where kind = 'roadmap_change'), 'Oznaczono jako znane: Temat A, Temat B | Usunięto z roadmapy 2 tematy', 'two removed: "2 tematy"');
select throws_ok($$ select public.set_topic_prefs('e5555555-0000-4000-8000-000000000004', array['e1.ch.a'], 'add') $$, 'EX403', 'not_own_exam_profile', 'not on another student''s profile');
select throws_ok($$ insert into public.user_topic_prefs (exam_profile_id, user_id, topic_id) values ('e5555555-0000-4000-8000-000000000001', 'eaaaaaaa-0000-4000-8000-000000000001', 'e3333333-0000-4000-8000-000000000002') $$, '42501', null, 'edits go through the RPC only');
select public.set_topic_prefs('e5555555-0000-4000-8000-000000000001', null, 'reset');
select is((select count(*)::int from public.user_topic_prefs), 0, '"reset" clears the profile''s edits');

-- ══ Settings, photo ══════════════════════════════════════════════════════

select throws_ok($$ update public.user_settings set memory_dismissed = array(select 'k' || g from generate_series(1, 101) g) $$, '23514', null, 'at most 100 dismissed auto items');
select throws_ok($$ update public.profiles set avatar_path = 'eaaaaaaa-0000-4000-8000-000000000004/me.png' where id = 'eaaaaaaa-0000-4000-8000-000000000001' $$, '23514', null, 'a photo only in one''s own folder');
update public.profiles set avatar_path = 'eaaaaaaa-0000-4000-8000-000000000001/me.png' where id = 'eaaaaaaa-0000-4000-8000-000000000001';
select is((select avatar_path from public.profiles where id = 'eaaaaaaa-0000-4000-8000-000000000001'), 'eaaaaaaa-0000-4000-8000-000000000001/me.png', 'one''s own photo path');
reset role;
select is((select row(public, file_size_limit, allowed_mime_types)::text from storage.buckets where id = 'avatars'), '(f,1048576,"{image/png,image/jpeg,image/webp}")', 'avatars: private, 1 MB, images only');

-- ══ Plan and onboarding lines; a rebuild logs nothing ════════════════════

update public.user_plans set plan = 'pro' where user_id = 'eaaaaaaa-0000-4000-8000-000000000004';
select is((select title from public.activity_events where user_id = 'eaaaaaaa-0000-4000-8000-000000000004' and kind = 'profile'), 'Plan: Pro', 'a plan change is one line');
update public.profiles set onboarding_state = 'done' where id = 'eaaaaaaa-0000-4000-8000-000000000004';
select is((select count(*)::int from public.activity_events where user_id = 'eaaaaaaa-0000-4000-8000-000000000004' and title = 'Utworzono plan nauki'), 1, 'the onboarding''s end is one line');
select set_config('test.lines', (select count(*)::text from public.activity_events where user_id = 'eaaaaaaa-0000-4000-8000-000000000001'), true);
select private.rebuild_mastery('eaaaaaaa-0000-4000-8000-000000000001');
select is((select count(*)::text from public.activity_events where user_id = 'eaaaaaaa-0000-4000-8000-000000000001'), current_setting('test.lines'), 'rebuilding mastery writes no lines');

-- ══ What E1 removed ══════════════════════════════════════════════════════

select hasnt_table('public', 'ai_usage_weekly', 'the week is summed from ai_usage_daily (P2)');
select hasnt_column('public', 'ai_chats', 'message_count', 'no message_count (P5)');
select has_column('public', 'tutor_memory', 'source', 'memory items carry their source again: the student''s, Examax''s after trainings, the tutor''s (E6 sync)');

select * from finish();
rollback;
