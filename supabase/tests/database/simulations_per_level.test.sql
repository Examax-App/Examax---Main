-- Simulations per level (migration 20261126120000_simulations_per_level): Matura rozszerzona keeps only its newest
-- complete main-session paper per subject as a simulation; the older one is still practised. Rolls back.
begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mr', 'Matura rozszerzona', 'matura', 'extended', true, 3) on conflict (code) do nothing;

-- Two complete PR maths papers, held in 2097 and 2098.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select ('f7555555-0000-4000-8000-00000000000' || n)::uuid, 'prlv-' || n, (select id from public.exams where code = 'mr'), (select id from public.subjects where code = 'math'),
  (select id from public.syllabus_versions where code = 'matura-2023'), 2096 + n, 'main', 'exam', make_date(2096 + n, 5, 8), 180, true, true, 1, 'published'
from generate_series(1, 2) n;
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select ('f7666666-0000-4000-8000-00000000000' || n)::uuid, ('f7555555-0000-4000-8000-00000000000' || n)::uuid, '1', 'closed_single', 'Zadanie ' || n, '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'
from generate_series(1, 2) n;
insert into public.task_solutions (task_id, answer) select ('f7666666-0000-4000-8000-00000000000' || n)::uuid, '{"choice":"A"}' from generate_series(1, 2) n;

insert into auth.users (id, email) values ('f7bbbbbb-0000-4000-8000-000000000001', 'prlv@test.local');
update public.user_plans set plan = 'max' where user_id = 'f7bbbbbb-0000-4000-8000-000000000001';

select ok('f7555555-0000-4000-8000-000000000002'::uuid in (select private.simulation_paper_ids()), 'the newest PR paper is a simulation');
select ok('f7555555-0000-4000-8000-000000000001'::uuid not in (select private.simulation_paper_ids()), 'the second-newest PR paper is not');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"f7bbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'f7555555-0000-4000-8000-000000000001') $$, 'EX409', 'paper_not_simulation', 'the older PR paper is refused as a simulation');
select isnt_empty($$ select public.start_session('practice', 'test', 'math', null, 'f7555555-0000-4000-8000-000000000001') $$, 'the older PR paper is still practised');

select * from finish();
rollback;
