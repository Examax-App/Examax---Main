-- E2: my_history, the one read a browser with empty storage rebuilds from (20261121192337_my_history; SCHEMA.md §4b).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('e2x', 'Egzamin E2', 'matura', 'basic', true, 96) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('e7111111-0000-4000-8000-000000000001', 'e2-paper', (select id from public.exams where code = 'e2x'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2025, 'main', 'exam', '2025-05-08', 60, true, true, 2, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('e7222222-0000-4000-8000-000000000001', 'e7111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Pierwsze', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e7222222-0000-4000-8000-000000000002', 'e7111111-0000-4000-8000-000000000001', '2', 'closed_single', 'Drugie', '[{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values ('e7222222-0000-4000-8000-000000000001', '{"choice":"A"}'), ('e7222222-0000-4000-8000-000000000002', '{"choice":"B"}');
insert into auth.users (id, email) values ('e7aaaaaa-0000-4000-8000-000000000001', 'e2-1@test.local'), ('e7aaaaaa-0000-4000-8000-000000000002', 'e2-2@test.local');

set local role anon;
select throws_ok($$ select public.my_history() $$, '42501', null, 'anon: my_history');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e7aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
-- Two practices on the same two tasks; the first answered on task 1.
select set_config('test.s1', public.start_session('practice', 'learning', 'math', array['e7222222-0000-4000-8000-000000000001', 'e7222222-0000-4000-8000-000000000002']::uuid[], null, '{}')::text, true);
-- Both tasks of the first practice shown (only delivered tasks come back with content: 20261212150000).
select public.get_session_task(current_setting('test.s1')::uuid, 1), public.get_session_task(current_setting('test.s1')::uuid, 2);
select public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 1), '{"choice":"A"}', 'A', 1200);
select public.start_session('practice', 'learning', 'math', array['e7222222-0000-4000-8000-000000000002']::uuid[], null, '{}');
select set_config('request.jwt.claims', '{"sub":"e7aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select public.start_session('practice', 'learning', 'math', array['e7222222-0000-4000-8000-000000000001']::uuid[], null, '{}');

select set_config('request.jwt.claims', '{"sub":"e7aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.h', public.my_history()::text, true);
select is(jsonb_array_length(current_setting('test.h')::jsonb -> 'sessions'), 2, 'only the student''s own sessions');
select is((select count(*)::int from jsonb_object_keys(current_setting('test.h')::jsonb -> 'tasks')), 2, 'each task''s content once, however many sessions hold it');
select is(
  (select t -> 'attempt' ->> 'answer_raw' from jsonb_array_elements(current_setting('test.h')::jsonb -> 'sessions') s, jsonb_array_elements(s -> 'tasks') t
   where s ->> 'id' = current_setting('test.s1') and (t ->> 'position')::int = 1),
  'A', 'an answer comes back with its task');
select ok(
  (select t -> 'reveal' -> 'answer' = '{"choice":"A"}'::jsonb from jsonb_array_elements(current_setting('test.h')::jsonb -> 'sessions') s, jsonb_array_elements(s -> 'tasks') t
   where s ->> 'id' = current_setting('test.s1') and (t ->> 'position')::int = 1),
  'an answered task''s solution comes back');
select ok(
  (select t -> 'reveal' = 'null'::jsonb or t -> 'reveal' is null from jsonb_array_elements(current_setting('test.h')::jsonb -> 'sessions') s, jsonb_array_elements(s -> 'tasks') t
   where s ->> 'id' = current_setting('test.s1') and (t ->> 'position')::int = 2),
  'never a key before the answer');
select ok(not (current_setting('test.h')::jsonb::text like '%"delivered%'), 'nothing about delivery is exposed');
reset role;
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s1')::uuid and delivered_at is not null), 2, 'restoring records no delivery: only the two shown');

-- Rows the app creates keep the app's id (20261121193000_client_ids); the caps still apply.
update public.user_plans set plan = 'max' where user_id = 'e7aaaaaa-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e7aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.create_tutor_agent('Ola', 'round', p_id => 'e7cccccc-0000-4000-8000-000000000001'), 'e7cccccc-0000-4000-8000-000000000001'::uuid, 'a tutor keeps the app''s id');
select is(public.add_memory('learning', 'Myli procenty', p_id => 'e7dddddd-0000-4000-8000-000000000001'), 'e7dddddd-0000-4000-8000-000000000001'::uuid, 'a memory item keeps the app''s id');
reset role;

select * from finish();
rollback;
