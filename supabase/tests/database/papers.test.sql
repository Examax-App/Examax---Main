-- Papers from the bank: list_papers and a paper as a practice (migration 20261115182141_papers_from_bank).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(23);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('papx', 'Egzamin testowy', 'matura', 'basic', true, 91) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

-- 1: exam paper, one task still a draft. 2: a "zbiór" (not an exam). 3: a draft paper. 4: published, no published task.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select ('f1111111-0000-4000-8000-00000000000' || n)::uuid, 'papx-' || n, (select id from public.exams where code = 'papx'), (select id from public.subjects where code = 'math'),
  (select id from public.syllabus_versions where code = 'matura-2023'), 2080 - n, 'main', case when n = 2 then 'zbior' else 'exam' end, make_date(2080 - n, 5, 5), 170, true, true, 4,
  case when n = 3 then 'draft' else 'published' end::public.task_status
from generate_series(1, 4) n;

insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('f2222222-0000-4000-8000-000000000011', 'f1111111-0000-4000-8000-000000000001', '2', 'closed_single', 'Drugie', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('f2222222-0000-4000-8000-000000000012', 'f1111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Pierwsze', '[{"key":"A","md":"1"}]', 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('f2222222-0000-4000-8000-000000000013', 'f1111111-0000-4000-8000-000000000001', '3', 'closed_single', 'W przeglądzie', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'draft'),
  ('f2222222-0000-4000-8000-000000000021', 'f1111111-0000-4000-8000-000000000002', '1', 'closed_single', 'Ze zbioru', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('f2222222-0000-4000-8000-000000000031', 'f1111111-0000-4000-8000-000000000003', '1', 'closed_single', 'Arkusz w szkicu', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('f2222222-0000-4000-8000-000000000041', 'f1111111-0000-4000-8000-000000000004', '1', 'closed_single', 'Nieopublikowane', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'draft');

insert into public.task_solutions (task_id, answer) values
  ('f2222222-0000-4000-8000-000000000011', '{"choice":"A"}'),
  ('f2222222-0000-4000-8000-000000000012', '{"choice":"A"}'),
  ('f2222222-0000-4000-8000-000000000021', '{"choice":"A"}');

-- 5: an extended-level paper (its own exam code), one published task.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('f1111111-0000-4000-8000-000000000005', 'papx-5', (select id from public.exams where code = 'mr'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2070, 'main', 'exam', '2070-05-06', 180, true, true, 1, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('f2222222-0000-4000-8000-000000000051', 'f1111111-0000-4000-8000-000000000005', '1', 'closed_single', 'Z rozszerzenia', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values ('f2222222-0000-4000-8000-000000000051', '{"choice":"A"}');

-- 6: one paper, two single tasks and three groups of one easy task each (its own exam code, so the pick sees only it).
insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('papw', 'Egzamin testowy grup', 'matura', 'basic', true, 93) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('f1111111-0000-4000-8000-000000000006', 'papx-6', (select id from public.exams where code = 'papw'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2069, 'main', 'exam', '2069-05-06', 180, true, true, 5, 'published');
insert into public.task_groups (id, paper_id, label, intro_md, source_regions)
select ('f4444444-0000-4000-8000-00000000000' || n)::uuid, 'f1111111-0000-4000-8000-000000000006', n::text, 'Wstęp ' || n, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]' from generate_series(1, 3) n;
insert into public.tasks (id, paper_id, group_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select ('f2222222-0000-4000-8000-00000000006' || n)::uuid, 'f1111111-0000-4000-8000-000000000006', case when n <= 3 then ('f4444444-0000-4000-8000-00000000000' || n)::uuid end,
  case when n <= 3 then n || '.1' else n::text end, 'closed_single', 'Zadanie grupowe ' || n, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'
from generate_series(1, 5) n;

insert into auth.users (id, email) values ('faaaaaaa-0000-4000-8000-000000000001', 'papx-a@test.local');

-- ══ Who may call ═════════════════════════════════════════════════════════

set local role anon;
select throws_ok($$ select public.list_papers() $$, '42501', null, 'anon cannot list papers');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"faaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- ══ list_papers ══════════════════════════════════════════════════════════

select set_config('test.list', (select jsonb_agg(p) from jsonb_array_elements(public.list_papers('matura', 'math')) p where p ->> 'slug' in ('papx-1', 'papx-2', 'papx-3', 'papx-4'))::text, true);
select is(jsonb_array_length(current_setting('test.list')::jsonb), 2, 'only published papers with a published task are listed');
select is((select jsonb_agg(p ->> 'slug' order by ord) from jsonb_array_elements(current_setting('test.list')::jsonb) with ordinality as x(p, ord)), '["papx-1","papx-2"]'::jsonb, 'newest first');
select is((select (p ->> 'task_count')::int from jsonb_array_elements(current_setting('test.list')::jsonb) p where p ->> 'slug' = 'papx-1'), 2, 'counts published tasks only');
select is((select (p ->> 'points')::int from jsonb_array_elements(current_setting('test.list')::jsonb) p where p ->> 'slug' = 'papx-1'), 3, 'points of the published tasks');
select is((select (p ->> 'simulation')::boolean from jsonb_array_elements(current_setting('test.list')::jsonb) p where p ->> 'slug' = 'papx-1'), false, 'an exam paper with a task in review is not a simulation (20261125120000_newest_simulations)');
select is((select (p ->> 'complete')::boolean from jsonb_array_elements(current_setting('test.list')::jsonb) p where p ->> 'slug' = 'papx-1'), false, 'a paper with a task in review is not complete');
select is((select (p ->> 'simulation')::boolean from jsonb_array_elements(current_setting('test.list')::jsonb) p where p ->> 'slug' = 'papx-2'), false, 'a collection is never a simulation');
select is((select count(*)::int from jsonb_array_elements(public.list_papers('e8', 'math')) p where p ->> 'slug' like 'papx-%'), 0, 'filtered by exam');
select throws_ok($$ select public.list_papers('xx') $$, 'EX422', null, 'an unknown exam is refused');
select is((select jsonb_agg(p ->> 'slug' order by p ->> 'slug') from jsonb_array_elements(public.list_papers('matura', 'math')) p where p ->> 'slug' like 'papx-%'), '["papx-1","papx-2","papx-5","papx-6"]'::jsonb, 'the kind lists every level: the basic and the extended papers');
select is((select jsonb_agg(p ->> 'slug') from jsonb_array_elements(public.list_papers('mr', 'math')) p where p ->> 'slug' like 'papx-%'), '["papx-5"]'::jsonb, 'an exam code lists that level only');

-- ══ Several exam codes in a pick ═════════════════════════════════════════

select set_config('test.both', public.start_session('practice', 'learning', 'math', null, null, '{"exams":["papx","mr"],"count":10}')::text, true);
reset role;
select is((select count(distinct t.paper_id)::int from public.session_tasks st join public.tasks t on t.id = st.task_id where st.session_id = current_setting('test.both')::uuid and t.paper_id in ('f1111111-0000-4000-8000-000000000001', 'f1111111-0000-4000-8000-000000000005')), 2, 'an extended student picks from the basic and the extended papers');
set local role authenticated;
select set_config('test.one', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"mr","count":10}')::text, true);
select is((select array_agg(task_id) from public.session_tasks where session_id = current_setting('test.one')::uuid), array['f2222222-0000-4000-8000-000000000051']::uuid[], 'one code still works ("exam")');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["a","b","c","d","e","f"]}') $$, 'EX422', null, 'at most five exam codes');

-- ══ A paper as a practice ════════════════════════════════════════════════

select set_config('test.s', public.start_session('practice', 'test', 'math', null, 'f1111111-0000-4000-8000-000000000001')::text, true);
select is((select array_agg(task_id order by position) from public.session_tasks where session_id = current_setting('test.s')::uuid),
  array['f2222222-0000-4000-8000-000000000012', 'f2222222-0000-4000-8000-000000000011']::uuid[], 'the paper''s published tasks in its order');
select ok((select deadline is null and paper_id = 'f1111111-0000-4000-8000-000000000001' from public.training_sessions where id = current_setting('test.s')::uuid), 'no clock, the paper recorded');
select isnt_empty($$ select public.start_session('practice', 'learning', 'math', null, 'f1111111-0000-4000-8000-000000000002') $$, 'a collection can be practised');
select throws_ok($$ select public.start_session('practice', 'exam', 'math', null, 'f1111111-0000-4000-8000-000000000001') $$, 'EX422', null, 'a practice is never in exam mode');
select throws_ok($$ select public.start_session('practice', 'test', 'math', null, 'f1111111-0000-4000-8000-000000000003') $$, 'EX404', null, 'a draft paper is unknown');
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'f1111111-0000-4000-8000-000000000001') $$, 'EX409', 'paper_incomplete', 'an exam paper with a task in review is training-only');
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'f1111111-0000-4000-8000-000000000002') $$, 'EX422', null, 'a collection is never a simulation');

reset role;

-- Count 5 from one paper: the cap (2) holds back three, and the fill-up must take each group's task even when a
-- single task was picked first (the order is random, so twenty picks).
select is((select min(cardinality(private.pick_tasks('faaaaaaa-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), array['papw'], null, null, 'mixed', 5, '{}'))) from generate_series(1, 20)), 5, 'grouped tasks are not dropped once a single task is picked');

select * from finish();
rollback;
