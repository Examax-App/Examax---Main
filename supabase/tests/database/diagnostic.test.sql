-- 5b Part B (14 Dec 2026): the diagnostic pick (one easy/medium official task per roadmap topic, closed first, the
-- repeats rule), the session's origin and exam profile, and my_diagnostics() (20261214120000_diagnostic).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('d1a90000-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'diag.ch', 'diag-ch', 'Rozdział', 96),
  ('d1a90000-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'd1a90000-0000-4000-8000-000000000001', 'topic', 'diag.ch.t1', 'diag-t1', 'Temat 1', 1),
  ('d1a90000-0000-4000-8000-000000000003', (select id from public.subjects where code = 'math'), 'd1a90000-0000-4000-8000-000000000001', 'topic', 'diag.ch.t2', 'diag-t2', 'Temat 2', 2),
  ('d1a90000-0000-4000-8000-000000000004', (select id from public.subjects where code = 'math'), 'd1a90000-0000-4000-8000-000000000001', 'topic', 'diag.ch.t3', 'diag-t3', 'Temat 3', 3),
  ('d1a90000-0000-4000-8000-000000000005', (select id from public.subjects where code = 'math'), 'd1a90000-0000-4000-8000-000000000001', 'topic', 'diag.ch.t4', 'diag-t4', 'Temat 4', 4);

-- An exam paper and a próbny one.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('d1a91111-0000-4000-8000-000000000001', 'diag-exam', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2091, 'main', 'exam', '2091-05-05', 180, true, true, 7, 'published'),
  ('d1a91111-0000-4000-8000-000000000002', 'diag-probny', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2090, 'main', 'probny', null, null, true, true, null, 'published');

-- t1: two closed (easy, medium) and an open easy one. t2: an open medium one and a closed hard one. t3: hard only.
-- t4: a closed easy one, but only in the próbny paper.
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status, difficulty) values
  ('d1a92222-0000-4000-8000-000000000001', 'd1a91111-0000-4000-8000-000000000001', '1', 'closed_single', 'T1 zamknięte A', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'easy'),
  ('d1a92222-0000-4000-8000-000000000002', 'd1a91111-0000-4000-8000-000000000001', '2', 'closed_single', 'T1 zamknięte B', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'medium'),
  ('d1a92222-0000-4000-8000-000000000003', 'd1a91111-0000-4000-8000-000000000001', '3', 'open_short', 'T1 otwarte', null, 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'easy'),
  ('d1a92222-0000-4000-8000-000000000004', 'd1a91111-0000-4000-8000-000000000001', '4', 'open_short', 'T2 otwarte', null, 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'medium'),
  ('d1a92222-0000-4000-8000-000000000005', 'd1a91111-0000-4000-8000-000000000001', '5', 'closed_single', 'T2 trudne', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'hard'),
  ('d1a92222-0000-4000-8000-000000000006', 'd1a91111-0000-4000-8000-000000000001', '6', 'closed_single', 'T3 trudne', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'hard'),
  ('d1a92222-0000-4000-8000-000000000007', 'd1a91111-0000-4000-8000-000000000002', '1', 'closed_single', 'T4 próbny', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published', 'easy');
-- The levels as written above (the trigger's default would otherwise set them from type and points).
alter table public.tasks disable trigger tasks_set_difficulty;
update public.tasks set difficulty = case number when '1' then 'easy' when '2' then 'medium' when '3' then 'easy' when '4' then 'medium' else 'hard' end
where paper_id = 'd1a91111-0000-4000-8000-000000000001';
update public.tasks set difficulty = 'easy' where paper_id = 'd1a91111-0000-4000-8000-000000000002';
alter table public.tasks enable trigger tasks_set_difficulty;
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values
  ('d1a92222-0000-4000-8000-000000000001', 'd1a90000-0000-4000-8000-000000000002', true, 'human'),
  ('d1a92222-0000-4000-8000-000000000002', 'd1a90000-0000-4000-8000-000000000002', true, 'human'),
  ('d1a92222-0000-4000-8000-000000000003', 'd1a90000-0000-4000-8000-000000000002', true, 'human'),
  ('d1a92222-0000-4000-8000-000000000004', 'd1a90000-0000-4000-8000-000000000003', true, 'human'),
  ('d1a92222-0000-4000-8000-000000000005', 'd1a90000-0000-4000-8000-000000000003', true, 'human'),
  ('d1a92222-0000-4000-8000-000000000006', 'd1a90000-0000-4000-8000-000000000004', true, 'human'),
  ('d1a92222-0000-4000-8000-000000000007', 'd1a90000-0000-4000-8000-000000000005', true, 'human');

insert into auth.users (id, email) values
  ('d1aaaaaa-0000-4000-8000-000000000001', 'diag-1@test.local'),
  ('d1aaaaaa-0000-4000-8000-000000000002', 'diag-2@test.local');
insert into public.profiles (id) values ('d1aaaaaa-0000-4000-8000-000000000001'), ('d1aaaaaa-0000-4000-8000-000000000002') on conflict (id) do nothing;
insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence) values
  ('d1a95555-0000-4000-8000-000000000001', 'd1aaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-04', 5, 1);

select set_config('test.filters', '{"exams":["mp"],"topic_keys":["diag.ch.t1","diag.ch.t2","diag.ch.t3","diag.ch.t4"],"count":12,"difficulty":"mixed","diagnostic":true}', true);

-- ══ As the student ═══════════════════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select set_config('test.s1', public.start_session('practice', 'test', 'math', null, null, current_setting('test.filters')::jsonb, 'd1a95555-0000-4000-8000-000000000001')::text, true);

select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s1')::uuid), 2, 'one task per topic that has an easy or medium exam task: t1 and t2, not hard-only t3 nor próbny-only t4');
select ok((select task_id in ('d1a92222-0000-4000-8000-000000000001', 'd1a92222-0000-4000-8000-000000000002') from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 1), 'the first roadmap topic first, and a closed task where it has one');
select is((select task_id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 2), 'd1a92222-0000-4000-8000-000000000004'::uuid, 'an open task only for a topic with no closed easy or medium one');
select is((select origin from public.training_sessions where id = current_setting('test.s1')::uuid), 'diagnostic', 'the session is stored as a diagnostic');
select is((select exam_profile_id from public.training_sessions where id = current_setting('test.s1')::uuid), 'd1a95555-0000-4000-8000-000000000001'::uuid, 'with the exam profile the app sent');

-- The repeats rule: t1's other closed task, never shown, comes before the one shown in s1.
select set_config('test.s2', public.start_session('practice', 'test', 'math', null, null, current_setting('test.filters')::jsonb, 'd1a95555-0000-4000-8000-000000000001')::text, true);
select isnt(
  (select task_id from public.session_tasks where session_id = current_setting('test.s2')::uuid and position = 1),
  (select task_id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 1),
  'a task already shown waits behind one never shown'
);

select set_config('test.s3', public.start_session('practice', 'test', 'math', null, null, (current_setting('test.filters')::jsonb || '{"count":1}'), null)::text, true);
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s3')::uuid), 1, 'no more than the count asked');

select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, current_setting('test.filters')::jsonb, null) $$, 'EX422', 'invalid_filters', 'a diagnostic is a test');
select throws_ok($$ select public.start_session('practice', 'test', 'math', null, null, '{"exams":["mp"],"count":12,"diagnostic":true}'::jsonb, null) $$, 'EX422', 'invalid_filters', 'a diagnostic needs the roadmap''s topics');

-- "Done": a completed diagnostic session, read back by its profile and subject.
select is((select count(*)::int from public.my_diagnostics()), 0, 'an unfinished diagnostic is not done');
reset role;
update public.training_sessions set status = 'ended' where id = current_setting('test.s2')::uuid;
update public.training_sessions set status = 'completed', finished_at = now() where id = current_setting('test.s1')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select exam_profile_id, subject from public.my_diagnostics() $$, $$ values ('d1a95555-0000-4000-8000-000000000001'::uuid, 'math'::text) $$, 'a completed diagnostic is done for its profile and subject; an abandoned one is not');

select set_config('request.jwt.claims', '{"sub":"d1aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.my_diagnostics()), 0, 'another student sees none of them');

reset role;

-- A plain practice is still picked by pick_tasks and stays "custom".
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"d1aaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('test.s4', public.start_session('practice', 'test', 'math', null, null, '{"exams":["mp"],"topic_keys":["diag.ch.t3"],"count":1,"difficulty":"hard"}'::jsonb, null)::text, true);
reset role;
select is((select origin from public.training_sessions where id = current_setting('test.s4')::uuid), 'custom', 'a practice without the flag stays custom');
select is((select task_id from public.session_tasks where session_id = current_setting('test.s4')::uuid), 'd1a92222-0000-4000-8000-000000000006'::uuid, 'and is picked as before (hard allowed)');

select * from finish();
rollback;
