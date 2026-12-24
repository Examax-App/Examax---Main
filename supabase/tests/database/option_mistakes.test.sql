-- Explanations by the chosen option (migration 20261126100000_option_mistakes): task_explanations.option_mistakes is
-- a jsonb object, defaults to {}, stays locked, and the reveal carries it only once the explanation is published.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(7);

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('omx', 'Egzamin testowy błędów', 'matura', 'basic', true, 96) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('d2111111-0000-4000-8000-000000000001', 'omx-1', (select id from public.exams where code = 'omx'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2096, 'main', 'exam', '2096-05-05', 180, true, true, 2, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('d2222222-0000-4000-8000-000000000001', 'd2111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Pierwsze', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('d2222222-0000-4000-8000-000000000002', 'd2111111-0000-4000-8000-000000000001', '2', 'closed_single', 'Drugie', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) values
  ('d2222222-0000-4000-8000-000000000001', '{"choice":"A"}'),
  ('d2222222-0000-4000-8000-000000000002', '{"choice":"A"}');
insert into public.task_explanations (task_id, hints, steps, option_mistakes, status) values
  ('d2222222-0000-4000-8000-000000000001', array['h1','h2','h3'], array['krok'], '{"B":"Dodanie zamiast odjęcia."}', 'published');
insert into public.task_explanations (task_id, hints, steps, status) values
  ('d2222222-0000-4000-8000-000000000002', array['h1','h2','h3'], array['krok'], 'draft');

select col_type_is('public', 'task_explanations', 'option_mistakes', 'jsonb', 'option_mistakes is jsonb');
select is((select option_mistakes from public.task_explanations where task_id = 'd2222222-0000-4000-8000-000000000002'), '{}'::jsonb, 'option_mistakes defaults to {}');
select throws_ok(
  $$update public.task_explanations set option_mistakes = '["B"]' where task_id = 'd2222222-0000-4000-8000-000000000002'$$,
  '23514', null, 'option_mistakes must be an object');
select is(private.reveal_payload('d2222222-0000-4000-8000-000000000001') -> 'explanation' -> 'option_mistakes' ->> 'B', 'Dodanie zamiast odjęcia.', 'the reveal carries the line for option B');
select ok(private.reveal_payload('d2222222-0000-4000-8000-000000000002') ->> 'explanation' is null, 'a draft explanation stays out of the reveal');
select ok(not has_column_privilege('authenticated', 'public.task_explanations', 'option_mistakes', 'select'), 'students can''t read option_mistakes');
select ok(not has_column_privilege('anon', 'public.task_explanations', 'option_mistakes', 'select'), 'anon can''t read option_mistakes');

select * from finish();
rollback;
