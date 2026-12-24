-- my_history hands out nothing that was never delivered (brief L5, 20261212150000_my_history_delivered): a row the
-- student never reached has no content and no reveal; a delivered row has no reveal before an answer while the
-- session runs, and its reveal after the end, as before.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('e5111111-0000-4000-8000-000000000001', 'history-delivered', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2091, 'main', 'probny', null, null, true, true, null, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select ('e5222222-0000-4000-8000-00000000000' || g)::uuid, 'e5111111-0000-4000-8000-000000000001', g::text, 'closed_single', 'Zadanie ' || g, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 3) g;
insert into public.task_solutions (task_id, answer) select ('e5222222-0000-4000-8000-00000000000' || g)::uuid, '{"choice":"A"}' from generate_series(1, 3) g;

insert into auth.users (id, email) values ('e5aaaaaa-0000-4000-8000-000000000001', 'history-delivered@test.local');

-- A practice of 3; only the first is shown.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e5aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.s', public.start_session('practice', 'learning', 'math', array['e5222222-0000-4000-8000-000000000001', 'e5222222-0000-4000-8000-000000000002', 'e5222222-0000-4000-8000-000000000003']::uuid[])::text, true);
select public.get_session_task(current_setting('test.s')::uuid, 1);
select set_config('test.h', public.my_history(10)::text, true);
reset role;

-- ══ While the session runs ═══════════════════════════════════════════════

select ok((current_setting('test.h')::jsonb -> 'tasks') ? 'e5222222-0000-4000-8000-000000000001', 'the delivered task''s content is there');
select ok(not ((current_setting('test.h')::jsonb -> 'tasks') ?| array['e5222222-0000-4000-8000-000000000002', 'e5222222-0000-4000-8000-000000000003']), 'an undelivered task''s content is not');
select is(jsonb_array_length(current_setting('test.h')::jsonb -> 'sessions' -> 0 -> 'tasks'), 3, 'every row is still listed, by id and position');
select ok(not (current_setting('test.h')::jsonb::text like '%"delivered%'), 'nothing about delivery itself is exposed');
select ok((select bool_and(x -> 'reveal' = 'null'::jsonb) from jsonb_array_elements(current_setting('test.h')::jsonb -> 'sessions' -> 0 -> 'tasks') x), 'no reveal before an answer: neither the delivered unanswered row nor the undelivered ones');
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s')::uuid and delivered_at is not null), 1, 'reading the history delivers nothing');

-- ══ After the end ════════════════════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e5aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select public.finish_session(current_setting('test.s')::uuid, 'ended');
select set_config('test.h', public.my_history(10)::text, true);
reset role;

select ok((select x -> 'reveal' <> 'null'::jsonb from jsonb_array_elements(current_setting('test.h')::jsonb -> 'sessions' -> 0 -> 'tasks') x where (x ->> 'position')::int = 1), 'a delivered row shows its solution after the end, as before');
select ok((select bool_and(x -> 'reveal' = 'null'::jsonb) from jsonb_array_elements(current_setting('test.h')::jsonb -> 'sessions' -> 0 -> 'tasks') x where (x ->> 'position')::int > 1), 'a row never reached has no solution, even after the end');
select ok(not ((current_setting('test.h')::jsonb -> 'tasks') ?| array['e5222222-0000-4000-8000-000000000002', 'e5222222-0000-4000-8000-000000000003']), 'nor its content');

select * from finish();
rollback;
