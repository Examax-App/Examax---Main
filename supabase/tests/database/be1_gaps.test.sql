-- BE1-gaps (20261223150000_be1_gaps): AI-made trainings a month, a start sent twice, a changed self-mark, Ostatnia praca.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(47);

create function pg_temp.as_student(n int) returns void language sql as $$ select set_config('request.jwt.claims', json_build_object('sub', 'baaaaaaa-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true) $$;
create function pg_temp.ai(extra jsonb default '{}') returns uuid language sql as $$ select public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000001']::uuid[], null, '{"ai":true}'::jsonb || extra) $$;
create function pg_temp.titles(page jsonb) returns text language sql as $$ select string_agg(l ->> 'title', ' | ' order by n) from jsonb_array_elements(page -> 'lines') with ordinality as u(l, n) $$;

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('bgx', 'Egzamin BE1', 'matura', 'basic', true, 94) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('b3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'bg.ch', 'bg-ch', 'Rozdział BG', 96);
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('b3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'b3333333-0000-4000-8000-000000000001', 'topic', 'bg.ch.a', 'bg-a', 'Łamigłówki 50%', 1);
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('b1111111-0000-4000-8000-000000000001', 'bg-paper', (select id from public.exams where code = 'bgx'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2025, 'main', 'exam', '2025-05-08', 60, true, true, 5, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('b2222222-0000-4000-8000-000000000001', 'b1111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Zamknięte', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('b2222222-0000-4000-8000-000000000002', 'b1111111-0000-4000-8000-000000000001', '2', 'open_long', 'Otwarte', null, 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('b2222222-0000-4000-8000-000000000003', 'b1111111-0000-4000-8000-000000000001', '3', 'open_long', 'Otwarte drugie', null, 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values ('b2222222-0000-4000-8000-000000000001', '{"choice":"A"}'), ('b2222222-0000-4000-8000-000000000002', '{}'), ('b2222222-0000-4000-8000-000000000003', '{}');
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) select id, 'b3333333-0000-4000-8000-000000000002', true, 'human' from public.tasks where paper_id = 'b1111111-0000-4000-8000-000000000001';

-- 1 Pro, 2 Pro (the other student), 3 Free, 4 Max.
insert into auth.users (id, email) select ('baaaaaaa-0000-4000-8000-00000000000' || n)::uuid, 'bg-' || n || '@test.local' from generate_series(1, 4) n;
update public.user_plans set plan = 'pro' where user_id in ('baaaaaaa-0000-4000-8000-000000000001', 'baaaaaaa-0000-4000-8000-000000000002');
update public.user_plans set plan = 'max' where user_id = 'baaaaaaa-0000-4000-8000-000000000004';
insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence, created_at) values
  ('b5555555-0000-4000-8000-000000000001', 'baaaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-04', 5, 1, now() - interval '2 days'),
  ('b5555555-0000-4000-8000-000000000011', 'baaaaaaa-0000-4000-8000-000000000001', 'matura', 'extended', '{math}', '2027-05-04', 5, 1, now() - interval '1 day'),
  ('b5555555-0000-4000-8000-000000000002', 'baaaaaaa-0000-4000-8000-000000000002', 'matura', 'basic', '{math}', '2027-05-04', 5, 1, now());

-- ══ AI-made trainings ════════════════════════════════════════════════════

-- 18 this month in the first profile, one last month.
insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, origin, title, status, started_at, finished_at)
select 'baaaaaaa-0000-4000-8000-000000000001', 'b5555555-0000-4000-8000-000000000001', 'practice', 'learning', (select id from public.subjects where code = 'math'), 'ai', 'Seria ' || n, 'completed', x.at, x.at
from generate_series(1, 19) n cross join lateral (select case when n = 19 then private.warsaw_month_start(now()) - interval '1 hour' else greatest(private.warsaw_month_start(now()), now() - interval '2 days') end as at) x;

insert into public.session_tasks (session_id, task_id, position, delivered_at) select id, 'b2222222-0000-4000-8000-000000000001', 1, now() from public.training_sessions where title like 'Seria %';

set local role authenticated;
select pg_temp.as_student(1);
select is((public.practice_usage() ->> 'ai_trainings')::int, 18, 'this month''s only');
select set_config('test.ai', pg_temp.ai('{"start_id":"b7777777-0000-4000-8000-000000000001"}')::text, true);
select is(current_setting('test.ai'), 'b7777777-0000-4000-8000-000000000001', 'the session takes the app''s id');
select is((select origin || ' ' || filters::text from public.training_sessions where id = current_setting('test.ai')::uuid), 'ai {}', 'marked as AI-made; the two keys aren''t kept');
select is(pg_temp.ai('{"start_id":"b7777777-0000-4000-8000-000000000001"}')::text, current_setting('test.ai'), 'the same start again: the same session');
select is((public.practice_usage() ->> 'ai_trainings')::int, 19, 'counted once');
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.ai')::uuid), 1, 'its tasks once too');
update public.training_sessions set origin = 'custom', title = 'Moja nazwa' where id = current_setting('test.ai')::uuid;
select is((select origin || ' ' || title from public.training_sessions where id = current_setting('test.ai')::uuid), 'ai Moja nazwa', 'the mark stays, the rest of the write goes through');
-- The 20th in the other exam profile: the number is the student's, not the profile's.
select ok(public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000001']::uuid[], null, '{"ai":true}', 'b5555555-0000-4000-8000-000000000011') is not null, 'the 20th, in another profile');
select throws_ok($$ select pg_temp.ai('{"start_id":"b7777777-0000-4000-8000-000000000021"}') $$, 'EX429', 'ai_training_limit', 'the 21st is refused with its own code');
select is((select count(*)::int from public.training_sessions where id = 'b7777777-0000-4000-8000-000000000021'), 0, 'a refused start leaves no row');
select is(pg_temp.ai('{"start_id":"b7777777-0000-4000-8000-000000000001"}')::text, current_setting('test.ai'), 'at the limit, a start sent again still finds its session');
select ok(public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000001']::uuid[], null, '{}') is not null, 'the student''s own training still starts');
select is((public.practice_usage() ->> 'ai_trainings') || '/' || (public.practice_usage() ->> 'ai_trainings_monthly'), '20/20', 'the screen''s number');
select throws_ok($$ select pg_temp.ai('{"start_id":"nie-uuid"}') $$, 'EX422', 'invalid_filters', 'a start id that isn''t a uuid');

select pg_temp.as_student(2);
select is((public.practice_usage() ->> 'ai_trainings')::int, 0, 'another student: none of these');
select throws_ok($$ select pg_temp.ai('{"start_id":"b7777777-0000-4000-8000-000000000001"}') $$, 'EX422', 'invalid_filters', 'another student''s session id: refused, not returned');
select ok(pg_temp.ai() is not null, 'another student: their own first');
reset role;
update public.session_tasks set delivered_at = null where session_id = (select id from public.training_sessions where title = 'Seria 1');
set local role authenticated;
select pg_temp.as_student(1);
select is((public.practice_usage() ->> 'ai_trainings')::int, 19, 'one never opened gives its place back');
select pg_temp.as_student(3);
select throws_ok($$ select pg_temp.ai() $$, 'EX429', 'ai_training_limit', 'Free: none');
select pg_temp.as_student(4);
select is(public.practice_usage() -> 'ai_trainings_monthly', 'null'::jsonb, 'Max: no limit');
select ok(pg_temp.ai() is not null, 'Max: starts');

-- ══ A changed self-mark ══════════════════════════════════════════════════

select pg_temp.as_student(1);
select set_config('test.pr', public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000002', 'b2222222-0000-4000-8000-000000000003']::uuid[], null, '{"topic_keys":["bg.ch.a"]}', 'b5555555-0000-4000-8000-000000000001')::text, true);
select public.get_session_task(current_setting('test.pr')::uuid, n) from generate_series(1, 2) n;
select public.submit_attempt(st.id, '{"text":"Szkic"}', 'Szkic', 1000) from public.session_tasks st where st.session_id = current_setting('test.pr')::uuid;
select set_config('test.a1', (select id::text from public.attempts where task_id = 'b2222222-0000-4000-8000-000000000002'), true), set_config('test.a2', (select id::text from public.attempts where task_id = 'b2222222-0000-4000-8000-000000000003'), true);
create function pg_temp.numbers() returns text language sql as $$ select answered || '/' || correct || ' ' || recent::text || ' streak ' || wrong_streak || ' score ' || score from public.user_topic_mastery where topic_id = 'b3333333-0000-4000-8000-000000000002' $$;
select public.self_mark(current_setting('test.a1')::uuid, 2), public.self_mark(current_setting('test.a2')::uuid, 0);
select is((select answered || '/' || correct from public.user_topic_mastery where topic_id = 'b3333333-0000-4000-8000-000000000002'), '2/1', 'two answers, one right');
select set_config('test.usage', public.practice_usage()::text, true), set_config('test.at', (select created_at::text from public.attempts where id = current_setting('test.a1')::uuid), true);
select is(public.self_mark(current_setting('test.a1')::uuid, 1), '{"points": 1, "max_points": 2}'::jsonb, 'a second mark is taken');
select is((select points || ' ' || correct || ' ' || marked_by from public.attempts where id = current_setting('test.a1')::uuid), '1 false self', 'the answer holds the last mark');
select is((select answered || '/' || correct || ' ' || wrong_streak from public.user_topic_mastery where topic_id = 'b3333333-0000-4000-8000-000000000002'), '2/0 2', 'the topic follows it, with no extra answer');
select is(public.practice_usage()::text, current_setting('test.usage'), 'nothing counts toward the day or the limits');
select is((select created_at::text from public.attempts where id = current_setting('test.a1')::uuid), current_setting('test.at'), 'the answer keeps its date');
select set_config('test.numbers', pg_temp.numbers(), true);
select public.self_mark(current_setting('test.a1')::uuid, 1);
select is(pg_temp.numbers(), current_setting('test.numbers'), 'the same mark twice changes nothing');
select is(public.self_mark(current_setting('test.a2')::uuid, 9) ->> 'points', '2', 'a changed mark is clamped to the task''s points');
select set_config('test.numbers', pg_temp.numbers(), true);
reset role;
select private.rebuild_mastery('baaaaaaa-0000-4000-8000-000000000001');
set local role authenticated;
select is(pg_temp.numbers(), current_setting('test.numbers'), 'the same numbers as a full recount');
select pg_temp.as_student(2);
select throws_ok($$ select public.self_mark(current_setting('test.a1')::uuid, 2) $$, 'EX403', 'not_your_attempt', 'another student can''t change it');
reset role;
update public.attempts set marked_by = null where id = current_setting('test.a2')::uuid;
set local role authenticated;
select pg_temp.as_student(1);
select throws_ok($$ select public.self_mark(current_setting('test.a2')::uuid, 1) $$, 'EX409', 'already_marked', 'an answer the student didn''t mark stays as it is');
select throws_ok($$ update public.attempts set points = 2 where id = current_setting('test.a1')::uuid $$, '42501', null, 'no way round the function');

-- ══ Ostatnia praca ═══════════════════════════════════════════════════════

select public.finish_session(current_setting('test.pr')::uuid);
select is((public.my_activity('b5555555-0000-4000-8000-000000000001', array['practice_completed'], 'Łamigłówki') -> 'lines' -> 0) - 'at', jsonb_build_object('id', current_setting('test.pr'), 'session_id', current_setting('test.pr'), 'kind', 'practice_completed', 'title', 'Ukończono trening: Matematyka · Łamigłówki 50%', 'href', '/dashboard/training/' || current_setting('test.pr'), 'subject', 'math'), 'a finished training: one line, nothing of its tasks');
select is((public.my_activity('b5555555-0000-4000-8000-000000000001', null, 'moja NAZWA') ->> 'total')::int, 1, 'found by its present name, whatever the case');
select is((public.my_activity('b5555555-0000-4000-8000-000000000001', null, 'łamigłówki') ->> 'total')::int >= 1, true, 'Polish letters too');
select is((public.my_activity('b5555555-0000-4000-8000-000000000001', null, '%') ->> 'total')::int, (public.my_activity('b5555555-0000-4000-8000-000000000001', null, '50%') ->> 'total')::int, '% is a character, not a wildcard');
select is((public.my_activity('b5555555-0000-4000-8000-000000000001', null, 'Seria_1') ->> 'total')::int, 0, '_ is a character too');
select is((public.my_activity('b5555555-0000-4000-8000-000000000001', array['practice_completed'], 'Seria') ->> 'total')::int, 18, 'all of them are found, last month''s too');
select is(jsonb_array_length(public.my_activity('b5555555-0000-4000-8000-000000000001', null, null, 1000) -> 'lines') <= 50, true, 'a page is at most 50 lines');
-- 18 of them have the same moment: pages of 7 still give each once.
select is((select count(distinct l ->> 'id')::int from generate_series(0, 14, 7) o, jsonb_array_elements(public.my_activity('b5555555-0000-4000-8000-000000000001', array['practice_completed'], 'Seria', 7, o) -> 'lines') l), 18, 'three pages: no line missed or doubled');
select is((public.my_activity('b5555555-0000-4000-8000-000000000011', array['practice_started', 'practice_completed']) ->> 'total')::int, 1, 'the other exam profile: only its own');
select is(pg_temp.titles(public.my_activity('b5555555-0000-4000-8000-000000000001', array['topic_status'], null, 1)) like 'Łamigłówki 50\%: %', true, 'a topic''s change comes with the rest');
select pg_temp.as_student(2);
select is(public.my_activity('b5555555-0000-4000-8000-000000000001', array['practice_started', 'practice_completed', 'topic_status', 'simulation_completed']), '{"lines": [], "total": 0}'::jsonb, 'another student, with this one''s profile: nothing');
select is((public.my_activity('b5555555-0000-4000-8000-000000000002', null, 'Seria') ->> 'total')::int, 0, 'nor in a search of their own');
select set_config('request.jwt.claims', '', true);
select is((public.my_activity('b5555555-0000-4000-8000-000000000001') ->> 'total')::int, 0, 'signed out: nothing');
reset role;
set local role anon;
select throws_ok($$ select public.my_activity('b5555555-0000-4000-8000-000000000001') $$, '42501', null, 'anon: my_activity');
reset role;

select * from finish();
rollback;
