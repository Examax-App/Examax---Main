-- "Zadania dziś" (migration 20261125180000_practice_usage): practice_usage() returns what the limit check counts, with
-- the caller's plan limits; signed-in only, the caller's own count. Runs in one transaction that rolls back:
-- `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

insert into auth.users (id, email) values
  ('d1bbbbbb-0000-4000-8000-000000000001', 'pu-a@test.local'),
  ('d1bbbbbb-0000-4000-8000-000000000002', 'pu-b@test.local');
update public.user_plans set plan = 'pro' where user_id = 'd1bbbbbb-0000-4000-8000-000000000002';

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('pux', 'Egzamin testowy limitów', 'matura', 'basic', true, 97) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('d1111111-0000-4000-8000-000000000001', 'pux-1', (select id from public.exams where code = 'pux'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2097, 'main', 'exam', '2097-05-05', 180, true, true, 3, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('d1222222-0000-4000-8000-000000000001', 'd1111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Pierwsze', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('d1222222-0000-4000-8000-000000000002', 'd1111111-0000-4000-8000-000000000001', '2', 'closed_single', 'Drugie', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('d1222222-0000-4000-8000-000000000003', 'd1111111-0000-4000-8000-000000000001', '3', 'closed_single', 'Trzecie', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');

-- Student A: one practice started today with two tasks delivered and one not yet.
insert into public.training_sessions (id, user_id, kind, mode, subject_id, started_at) values
  ('d1555555-0000-4000-8000-000000000001', 'd1bbbbbb-0000-4000-8000-000000000001', 'practice', 'learning', (select id from public.subjects where code = 'math'), now());
insert into public.session_tasks (session_id, task_id, position, delivered_at) values
  ('d1555555-0000-4000-8000-000000000001', 'd1222222-0000-4000-8000-000000000001', 1, now()),
  ('d1555555-0000-4000-8000-000000000001', 'd1222222-0000-4000-8000-000000000002', 2, now()),
  ('d1555555-0000-4000-8000-000000000001', 'd1222222-0000-4000-8000-000000000003', 3, null);

select is((select count(*)::int from public.session_tasks where session_id = 'd1555555-0000-4000-8000-000000000001'), 3, 'fixtures: three tasks in the practice');
create temporary table expected on commit drop as select questions from private.practice_today('d1bbbbbb-0000-4000-8000-000000000001');
grant select on expected to authenticated;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1bbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);

select is((public.practice_usage() ->> 'questions')::int, (select questions from expected), 'questions: the count the limit check uses');
select is((public.practice_usage() ->> 'questions')::int, 2, 'questions: only the delivered tasks');
select is((public.practice_usage() ->> 'quizzes')::int, 1, 'quizzes: the practice started today');
select is(public.practice_usage() ->> 'plan', 'free', 'plan: Free by default');
select is((public.practice_usage() ->> 'questions_daily')::int, 100, 'Free: 100 questions a day');
select ok((public.practice_usage() ->> 'resets_at')::timestamptz > now(), 'resets_at: the next Warsaw midnight');

select set_config('request.jwt.claims', '{"sub":"d1bbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.practice_usage() - 'resets_at', '{"quizzes":0,"questions":0,"per_quiz":40,"quizzes_daily":30,"questions_daily":300,"plan":"pro","ai_trainings":0,"ai_trainings_monthly":20}'::jsonb, 'another student: their own count, Pro limits');

select set_config('request.jwt.claims', '', true);
select throws_ok($$ select public.practice_usage() $$, 'EX401', null, 'signed out: refused');

select * from finish();
rollback;
