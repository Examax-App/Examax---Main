-- The newest two simulations per exam code and subject (migration 20261125120000_newest_simulations).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(12);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('papn', 'Egzamin testowy nowych', 'matura', 'basic', true, 94) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

-- Three complete exam papers of one exam code and subject, held in 2091, 2092 and 2093; one task each.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select ('f5555555-0000-4000-8000-00000000000' || n)::uuid, 'papn-' || n, (select id from public.exams where code = 'papn'), (select id from public.subjects where code = 'math'),
  (select id from public.syllabus_versions where code = 'matura-2023'), 2090 + n, 'main', 'exam', make_date(2090 + n, 5, 5), 170, true, true, 1, 'published'
from generate_series(1, 3) n;
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select ('f6666666-0000-4000-8000-00000000000' || n)::uuid, ('f5555555-0000-4000-8000-00000000000' || n)::uuid, '1', 'closed_single', 'Zadanie ' || n, '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'
from generate_series(1, 3) n;
insert into public.task_solutions (task_id, answer)
select ('f6666666-0000-4000-8000-00000000000' || n)::uuid, '{"choice":"A"}' from generate_series(1, 3) n;

-- A complete June paper ("termin dodatkowy") of the newest year: held later, but not a main session (20261125140000).
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
values ('f5555555-0000-4000-8000-000000000009', 'papn-june', (select id from public.exams where code = 'papn'), (select id from public.subjects where code = 'math'),
  (select id from public.syllabus_versions where code = 'matura-2023'), 2093, 'additional', 'exam', '2093-06-05', 170, true, true, 1, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
values ('f6666666-0000-4000-8000-000000000009', 'f5555555-0000-4000-8000-000000000009', '1', 'closed_single', 'Zadanie czerwcowe', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values ('f6666666-0000-4000-8000-000000000009', '{"choice":"A"}');

insert into auth.users (id, email) values ('fbbbbbbb-0000-4000-8000-000000000001', 'papn-a@test.local');
update public.user_plans set plan = 'max' where user_id = 'fbbbbbbb-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"fbbbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- ══ Listed: the newest two are simulations ═══════════════════════════════

select is(
  (select jsonb_object_agg(p ->> 'slug', (p ->> 'simulation')::boolean) from jsonb_array_elements(public.list_papers('matura', 'math')) p where p ->> 'slug' like 'papn-%'),
  '{"papn-1": false, "papn-2": true, "papn-3": true, "papn-june": false}'::jsonb,
  'three complete papers: the newest two are simulations, the oldest is listed as a paper only; a June paper never counts');
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'f5555555-0000-4000-8000-000000000009') $$, 'EX409', 'paper_not_simulation', 'a June paper is refused as a simulation');
select isnt_empty($$ select public.start_session('practice', 'test', 'math', null, 'f5555555-0000-4000-8000-000000000009') $$, 'a June paper is still practised');

-- ══ The oldest: refused as a simulation, still a practice ═══════════════

select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'f5555555-0000-4000-8000-000000000001') $$, 'EX409', 'paper_not_simulation', 'the third paper is refused as a simulation');
select isnt_empty($$ select public.start_session('practice', 'test', 'math', null, 'f5555555-0000-4000-8000-000000000001') $$, 'the third paper is still practised as a whole paper');

-- ══ A sitting under way when its paper drops out carries on ═════════════

select set_config('test.sit', public.start_session('simulation', 'exam', 'math', null, 'f5555555-0000-4000-8000-000000000002')::text, true);
reset role;
-- A newer paper arrives: papn-2 is now the third newest.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
values ('f5555555-0000-4000-8000-000000000004', 'papn-4', (select id from public.exams where code = 'papn'), (select id from public.subjects where code = 'math'),
  (select id from public.syllabus_versions where code = 'matura-2023'), 2094, 'main', 'exam', '2094-05-05', 170, true, true, 1, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
values ('f6666666-0000-4000-8000-000000000004', 'f5555555-0000-4000-8000-000000000004', '1', 'closed_single', 'Zadanie 4', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values ('f6666666-0000-4000-8000-000000000004', '{"choice":"A"}');
select set_config('test.st', (select id::text from public.session_tasks where session_id = current_setting('test.sit')::uuid), true);
set local role authenticated;

select is(
  (select jsonb_object_agg(p ->> 'slug', (p ->> 'simulation')::boolean) from jsonb_array_elements(public.list_papers('matura', 'math')) p where p ->> 'slug' like 'papn-%'),
  '{"papn-1": false, "papn-2": false, "papn-3": true, "papn-4": true, "papn-june": false}'::jsonb,
  'a newer import replaces the oldest simulation by itself');
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'f5555555-0000-4000-8000-000000000002') $$, 'EX409', 'paper_not_simulation', 'a new sitting of the dropped paper is refused');
select is(jsonb_array_length(public.get_session_tasks(current_setting('test.sit')::uuid)), 1, 'the sitting under way reopens with its tasks');
select lives_ok($$ select public.submit_attempt(current_setting('test.st')::uuid, '{"choice":"A"}', null, 1000) $$, 'its answer is still saved');
select lives_ok($$ select public.finish_session(current_setting('test.sit')::uuid) $$, 'and it is handed in');
reset role;
select is((select status::text from public.training_sessions where id = current_setting('test.sit')::uuid), 'completed', 'the dropped paper''s sitting is completed');

-- ══ Nothing deleted ══════════════════════════════════════════════════════

select is((select count(*)::int from public.papers where slug like 'papn-%' and status = 'published'), 5, 'every paper stays published');

select * from finish();
rollback;
