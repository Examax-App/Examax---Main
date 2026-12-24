-- my_history pages and scores what was never reached (brief H1, 20261214180000_history_paging): `p_before` returns the
-- sessions started before it, newest first; an undelivered row of a finished session says its points, a running one
-- doesn't; still owner only, and still no content for an undelivered row.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(9);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('e6111111-0000-4000-8000-000000000001', 'history-paging', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2092, 'main', 'probny', null, null, true, true, null, 'published');
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select ('e6222222-0000-4000-8000-00000000000' || g)::uuid, 'e6111111-0000-4000-8000-000000000001', g::text, 'closed_single', 'Zadanie ' || g, '[{"key":"A","md":"1"}]', g, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 3) g;
insert into public.task_solutions (task_id, answer) select ('e6222222-0000-4000-8000-00000000000' || g)::uuid, '{"choice":"A"}' from generate_series(1, 3) g;

insert into auth.users (id, email) values
  ('e6aaaaaa-0000-4000-8000-000000000001', 'history-paging@test.local'),
  ('e6aaaaaa-0000-4000-8000-000000000002', 'history-other@test.local');

-- Three practices of the same three tasks; in each only the first is shown.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.s1', public.start_session('practice', 'learning', 'math', array['e6222222-0000-4000-8000-000000000001', 'e6222222-0000-4000-8000-000000000002', 'e6222222-0000-4000-8000-000000000003']::uuid[])::text, true);
select public.get_session_task(current_setting('test.s1')::uuid, 1);
select public.finish_session(current_setting('test.s1')::uuid, 'ended');
select set_config('test.s2', public.start_session('practice', 'learning', 'math', array['e6222222-0000-4000-8000-000000000001']::uuid[])::text, true);
select public.finish_session(current_setting('test.s2')::uuid, 'ended');
select set_config('test.s3', public.start_session('practice', 'learning', 'math', array['e6222222-0000-4000-8000-000000000001', 'e6222222-0000-4000-8000-000000000002']::uuid[])::text, true);
reset role;
-- One transaction has one now(): the starts are spread out by hand, s1 the oldest.
update public.training_sessions set started_at = now() - interval '3 hours' where id = current_setting('test.s1')::uuid;
update public.training_sessions set started_at = now() - interval '2 hours' where id = current_setting('test.s2')::uuid;
update public.training_sessions set started_at = now() - interval '1 hour' where id = current_setting('test.s3')::uuid;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e6aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.p1', public.my_history(2)::text, true);
select set_config('test.p2', public.my_history(2, (select (current_setting('test.p1')::jsonb -> 'sessions' -> 1 ->> 'started_at')::timestamptz))::text, true);
select throws_ok($$ select public.my_history(0) $$, 'EX422', null, 'a limit below 1 is refused');
select set_config('request.jwt.claims', '{"sub":"e6aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('test.other', public.my_history(30)::text, true);
reset role;

-- ══ Pages ════════════════════════════════════════════════════════════════

select is((select array_agg(x ->> 'id' order by o) from jsonb_array_elements(current_setting('test.p1')::jsonb -> 'sessions') with ordinality as t(x, o)),
  array[current_setting('test.s3'), current_setting('test.s2')], 'the first page: the newest two, newest first');
select is((select array_agg(x ->> 'id') from jsonb_array_elements(current_setting('test.p2')::jsonb -> 'sessions') x),
  array[current_setting('test.s1')], 'before the second''s start: only the oldest');

-- ══ Points of what was never reached ═════════════════════════════════════

select is((select array_agg((x ->> 'max_points')::int order by (x ->> 'position')::int) from jsonb_array_elements(current_setting('test.p2')::jsonb -> 'sessions' -> 0 -> 'tasks') x),
  array[null, 2, 3]::int[], 'a finished session: the undelivered rows say their points, the delivered one doesn''t');
select ok((select bool_and(x -> 'max_points' = 'null'::jsonb) from jsonb_array_elements(current_setting('test.p1')::jsonb -> 'sessions' -> 0 -> 'tasks') x), 'a running session says no points');
select ok(not ((current_setting('test.p2')::jsonb -> 'tasks') ?| array['e6222222-0000-4000-8000-000000000002', 'e6222222-0000-4000-8000-000000000003']), 'still no content for a row never reached');

-- ══ Owner only ═══════════════════════════════════════════════════════════

select is(jsonb_array_length(current_setting('test.other')::jsonb -> 'sessions'), 0, 'another student sees none of it');
set local role anon;
select throws_ok($$ select public.my_history(30, null) $$, '42501', null, 'anon: my_history');
reset role;
select is((select count(*)::int from public.session_tasks st join public.training_sessions s on s.id = st.session_id where s.user_id = 'e6aaaaaa-0000-4000-8000-000000000001' and st.delivered_at is not null), 1, 'reading the history delivers nothing');

select * from finish();
rollback;
