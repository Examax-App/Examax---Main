-- The Supabase foundation's rules, proved (docs/database/SCHEMA.md §12).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(105);

-- What the app does before it shows a task: only an opened task can be answered (SEC2).
create function pg_temp.open_tasks(session uuid) returns void language plpgsql as $$ begin perform public.get_session_task(session, st.position) from public.session_tasks st where st.session_id = session order by st.position; end $$;

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('33333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'test.ch', 'test-ch', 'Rozdział testowy', 99);
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('33333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), '33333333-0000-4000-8000-000000000001', 'topic', 'test.ch.topic', 'test-topic', 'Temat testowy', 1);
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('33333333-0000-4000-8000-000000000003', (select id from public.subjects where code = 'math'), '33333333-0000-4000-8000-000000000002', 'concept', 'test.ch.topic.concept', 'test-concept', 'Pojęcie testowe', 1);

insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('11111111-0000-4000-8000-000000000001', 'test-p1', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2099, 'main', '2099-05-05', 180, true, true, 50, 'published'),
  ('11111111-0000-4000-8000-000000000002', 'test-p2', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2099, 'additional', '2099-06-05', 180, true, true, 50, 'draft');

insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, facility, source_page, source_regions, status) values
  ('22222222-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '1', 'closed_single', 'Zadanie 1', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 0.72, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('22222222-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000001', '2', 'numeric', 'Zadanie 2', null, 1, 0.55, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('22222222-0000-4000-8000-000000000003', '11111111-0000-4000-8000-000000000001', '3', 'closed_single', 'Zadanie 3', '[{"key":"A","md":"1"}]', 1, null, 3, '[{"page":3,"x":0,"y":0,"w":10,"h":10}]', 'draft'),
  ('22222222-0000-4000-8000-000000000004', '11111111-0000-4000-8000-000000000001', '4', 'open_short', 'Zadanie 4', null, 2, 0.30, 3, '[{"page":3,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('22222222-0000-4000-8000-000000000005', '11111111-0000-4000-8000-000000000001', '5', 'true_false', 'Zadanie 5', '[{"key":"1","md":"P/F"},{"key":"2","md":"P/F"},{"key":"3","md":"P/F"}]', 2, null, 4, '[{"page":4,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('22222222-0000-4000-8000-000000000006', '11111111-0000-4000-8000-000000000002', '1', 'closed_single', 'Zadanie z arkusza w szkicu', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('22222222-0000-4000-8000-000000000007', '11111111-0000-4000-8000-000000000001', '6', 'closed_single', 'Zadanie 6', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, null, 5, '[{"page":5,"x":0,"y":0,"w":10,"h":10}]', 'published');

insert into public.task_solutions (task_id, answer, criteria) values
  ('22222222-0000-4000-8000-000000000001', '{"choice":"B"}', null),
  ('22222222-0000-4000-8000-000000000002', '{"values":[1.5,-3],"ordered":false}', null),
  ('22222222-0000-4000-8000-000000000003', '{"choice":"A"}', null),
  ('22222222-0000-4000-8000-000000000004', '{"model":"Odpowiedź wzorcowa"}', '[{"name":"Metoda","points":1,"description":"…"},{"name":"Wynik","points":1,"description":"…"}]'),
  ('22222222-0000-4000-8000-000000000005', '{"statements":[true,false,true],"partial":[{"min_correct":2,"points":1}]}', null),
  ('22222222-0000-4000-8000-000000000006', '{"choice":"A"}', null),
  ('22222222-0000-4000-8000-000000000007', '{"choice":"A"}', null);

insert into public.task_explanations (task_id, hints, steps, mistakes, explanation_md, status) values
  ('22222222-0000-4000-8000-000000000001', array['Podpowiedź 1', 'Podpowiedź 2', 'Podpowiedź 3'], array['Krok 1'], array['Błąd 1'], 'Wyjaśnienie', 'published');

insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values
  ('22222222-0000-4000-8000-000000000001', '33333333-0000-4000-8000-000000000003', true, 'human'),
  ('22222222-0000-4000-8000-000000000007', '33333333-0000-4000-8000-000000000003', true, 'human'),
  ('22222222-0000-4000-8000-000000000002', '33333333-0000-4000-8000-000000000002', true, 'human');

insert into public.task_assets (task_id, position, storage_path, alt, width, height) values
  ('22222222-0000-4000-8000-000000000001', 1, 'test-p1/1-1-aaaaaaaaaaaa.webp', 'Rysunek', 300, 200),
  ('22222222-0000-4000-8000-000000000003', 1, 'test-p1/3-1-bbbbbbbbbbbb.webp', 'Rysunek', 300, 200);

-- A shared introduction on the published paper (with a published task) and one on the draft paper.
insert into public.task_groups (id, paper_id, label, intro_md, source_regions) values
  ('44444444-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '5', 'Wstęp ![Rysunek](asset:1)', '[{"page":4,"x":0,"y":0,"w":10,"h":10}]'),
  ('44444444-0000-4000-8000-000000000002', '11111111-0000-4000-8000-000000000002', '1', 'Wstęp ![Rysunek](asset:1)', '[{"page":2,"x":0,"y":0,"w":10,"h":10}]');
update public.tasks set group_id = '44444444-0000-4000-8000-000000000001' where id = '22222222-0000-4000-8000-000000000005';
update public.tasks set group_id = '44444444-0000-4000-8000-000000000002' where id = '22222222-0000-4000-8000-000000000006';
insert into public.task_group_assets (group_id, position, storage_path, alt, width, height) values
  ('44444444-0000-4000-8000-000000000001', 1, 'test-p1/group-5-1-cccccccccccc.webp', 'Rysunek', 300, 200),
  ('44444444-0000-4000-8000-000000000002', 1, 'test-p2/group-1-1-dddddddddddd.webp', 'Rysunek', 300, 200);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a@test.local'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'b@test.local'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'c@test.local');

insert into storage.objects (bucket_id, name) values
  ('task-assets', 'test-p1/1-1-aaaaaaaaaaaa.webp'),
  ('task-assets', 'test-p1/3-1-bbbbbbbbbbbb.webp'),
  ('task-assets', 'test-p1/group-5-1-cccccccccccc.webp'),
  ('task-assets', 'test-p2/group-1-1-dddddddddddd.webp'),
  ('user-uploads', 'aaaaaaaa-0000-4000-8000-000000000001/a.png'),
  ('user-uploads', 'aaaaaaaa-0000-4000-8000-000000000002/b.png');

-- ══ Sign-up ══════════════════════════════════════════════════════════════

select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 1, 'sign-up creates the profile');
select is((select plan::text from public.user_plans where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 'free', 'sign-up creates a free plan row');
select is((select difficulty from public.tasks where id = '22222222-0000-4000-8000-000000000001'), 'easy', 'a short closed maths task is easy');
select is((select difficulty from public.tasks where id = '22222222-0000-4000-8000-000000000004'), 'medium', 'a 2-point open maths task is medium, whatever its facility (0.30)');

-- ══ anon ═════════════════════════════════════════════════════════════════

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

-- The bank is locked (20261114180833_bank_content): anon gets nothing.
select throws_ok($$ select count(*) from public.tasks $$, '42501', null, 'anon cannot read tasks');
select throws_ok($$ select count(*) from public.task_groups $$, '42501', null, 'anon cannot read task groups');
select throws_ok($$ select count(*) from public.task_topics $$, '42501', null, 'anon cannot read topic tags');
select throws_ok($$ select count(*) from public.task_assets $$, '42501', null, 'anon cannot read task figures');
select throws_ok($$ select count(*) from public.task_group_assets $$, '42501', null, 'anon cannot read group figures');
select throws_ok($$ select count(*) from public.papers $$, '42501', null, 'anon cannot read papers');
select throws_ok($$ select count(*) from public.paper_documents $$, '42501', null, 'anon cannot read paper documents');
select is((select count(*)::int from storage.objects where bucket_id = 'task-assets'), 0, 'anon can fetch no figure object');
select is((select count(*)::int from storage.objects where bucket_id = 'user-uploads'), 0, 'anon sees no uploads');
select is((select count(*)::int from public.topics where key = 'test.ch.topic'), 1, 'anon still reads the curriculum (reference data)');
select throws_ok($$ select public.get_session_tasks(gen_random_uuid()) $$, '42501', null, 'anon cannot call get_session_tasks');
select throws_ok($$ select public.search_tasks('zadanie') $$, '42501', null, 'anon cannot call search_tasks');
select throws_ok($$ select count(*) from public.saved_tasks $$, '42501', null, 'anon cannot read saved tasks');
select throws_ok($$ select count(*) from public.task_group_transcripts $$, '42501', null, 'anon cannot read transcripts');
select throws_ok($$ select count(*) from public.task_requirements $$, '42501', null, 'anon cannot read task requirements');
select throws_ok($$ select * from public.task_solutions $$, '42501', null, 'anon cannot read solutions');
select throws_ok($$ select * from public.task_explanations $$, '42501', null, 'anon cannot read explanations');
select throws_ok($$ select * from public.attempts $$, '42501', null, 'anon cannot read attempts');
select throws_ok($$ select public.ensure_profile() $$, '42501', null, 'anon cannot call ensure_profile');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000001'::uuid]) $$, '42501', null, 'anon cannot call start_session');
select throws_ok($$ select public.submit_attempt(gen_random_uuid(), '{"choice":"A"}') $$, '42501', null, 'anon cannot call submit_attempt');
select throws_ok($$ select public.finish_session(gen_random_uuid()) $$, '42501', null, 'anon cannot call finish_session');
select throws_ok($$ select public.get_hint(gen_random_uuid(), 1) $$, '42501', null, 'anon cannot call get_hint');
select throws_ok($$ select public.add_session_task(gen_random_uuid(), 1) $$, '42501', null, 'anon cannot call add_session_task');
select throws_ok($$ select public.consume_ai_session() $$, '42501', null, 'anon cannot call consume_ai_session');
select throws_ok($$ select private.ensure_profile() $$, '42501', null, 'anon cannot call the private RPC bodies directly');

reset role;

-- ══ Student A: the locked tables and the plan ════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok($$ select * from public.task_solutions $$, '42501', null, 'a student cannot read solutions');
select throws_ok($$ select * from public.task_explanations $$, '42501', null, 'a student cannot read explanations');
select throws_ok($$ update public.user_plans set plan = 'max' $$, '42501', null, 'a student cannot update their plan');
select throws_ok($$ insert into public.user_plans (user_id, plan) values ('aaaaaaaa-0000-4000-8000-000000000001', 'max') $$, '42501', null, 'a student cannot insert a plan');
select throws_ok($$ delete from public.user_plans $$, '42501', null, 'a student cannot delete their plan');
select throws_ok($$ insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status) values ('aaaaaaaa-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000001', gen_random_uuid(), gen_random_uuid(), 1, '{}', 'graded') $$, '42501', null, 'a student cannot write attempts directly');
select throws_ok($$ insert into public.ai_usage_daily (user_id, day) values ('aaaaaaaa-0000-4000-8000-000000000001', current_date) $$, '42501', null, 'a student cannot write AI usage directly');
select lives_ok($$ update public.profiles set first_name = 'Ala' where id = 'aaaaaaaa-0000-4000-8000-000000000001' $$, 'a student edits their first name');
select throws_ok($$ update public.profiles set created_at = now() $$, '42501', null, 'a student cannot edit other profile columns');
select throws_ok($$ select * from private.grade_closed('closed_single', '{"choice":"A"}', '{"choice":"A"}', 1::smallint) $$, '42501', null, 'a student cannot call any other private function');

-- ══ Learning mode: one try, reveal, first attempt ════════════════════════

select set_config('test.s1', public.start_session('practice', 'learning', 'math',
  array['22222222-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000004']::uuid[])::text, true);

select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s1')::uuid), 3, 'start_session lays out the tasks');

select pg_temp.open_tasks(current_setting('test.s1')::uuid);
select set_config('test.r', public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 1), '{"choice":"A"}')::text, true);
select ok(not (current_setting('test.r')::jsonb ? 'retry'), 'a wrong answer offers no retry (one try)');
select is(current_setting('test.r')::jsonb -> 'solution' -> 'answer' ->> 'choice', 'B', 'the first answer, even wrong, reveals the key');
select is(current_setting('test.r')::jsonb ->> 'points', '0', 'a wrong answer scores 0');
select is((select is_first from public.attempts where session_id = current_setting('test.s1')::uuid and try_number = 1), true, 'the answer is the first attempt');
select is((select answered from public.user_topic_mastery where topic_id = '33333333-0000-4000-8000-000000000002'), 1, 'the answer counts on the topic');
select is(current_setting('test.r')::jsonb -> 'solution' -> 'explanation' -> 'steps' ->> 0, 'Krok 1', 'the reveal carries Examax''s steps');
select is((select correct from public.user_topic_mastery where topic_id = '33333333-0000-4000-8000-000000000002'), 0, 'a wrong answer counts as wrong');
select is((select count(*)::int from public.attempts where session_id = current_setting('test.s1')::uuid), 1, 'one answer is stored');
select throws_ok(format($$ select public.submit_attempt('%s', '{"choice":"B"}') $$, (select id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 1)), 'EX410', null, 'an answered task takes no more answers');

select is(public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 2), '{"values":[-3, 1.5000001]}') ->> 'correct', 'true', 'numbers match unordered, within the tolerance');
select is((select answered from public.user_topic_mastery where topic_id = '33333333-0000-4000-8000-000000000002'), 2, 'a second task on the topic counts');

select set_config('test.r', public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.s1')::uuid and position = 3), '{"text":"moja odpowiedź"}', 'moja odpowiedź')::text, true);
select is(current_setting('test.r')::jsonb ->> 'status', 'awaiting_marking', 'an open answer waits for marking');
select ok(current_setting('test.r')::jsonb -> 'solution' -> 'criteria' is not null, 'a final open answer gets the criteria');

-- A repeat in a later session is stored but never counts.
select set_config('test.s2', public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000001']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.s2')::uuid);
select is(public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.s2')::uuid), '{"choice":"B"}') ->> 'correct', 'true', 'a repeat is graded');
select is((select is_first from public.attempts where session_id = current_setting('test.s2')::uuid), false, 'a repeat is not a first attempt');
select is((select answered from public.user_topic_mastery where topic_id = '33333333-0000-4000-8000-000000000002'), 2, 'a repeat does not change mastery');

-- ══ Hints and "Daj inny przykład" ════════════════════════════════════════

select set_config('test.s3', public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000001']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.s3')::uuid);
select throws_ok(format($$ select public.get_hint('%s', 2) $$, (select id from public.session_tasks where session_id = current_setting('test.s3')::uuid)), 'EX422', null, 'hint 2 needs hint 1 first');
select is(public.get_hint((select id from public.session_tasks where session_id = current_setting('test.s3')::uuid), 1), 'Podpowiedź 1', 'hint 1 comes alone');
select is(public.get_hint((select id from public.session_tasks where session_id = current_setting('test.s3')::uuid), 2), 'Podpowiedź 2', 'then hint 2');
select isnt(public.add_session_task(current_setting('test.s3')::uuid, 1), null, 'a sibling task is added');
select is((select task_id from public.session_tasks where session_id = current_setting('test.s3')::uuid and position = 2), '22222222-0000-4000-8000-000000000007'::uuid, 'the sibling shares the concept');

-- ══ Test mode: nothing until hand-in ═════════════════════════════════════

select set_config('test.s4', public.start_session('practice', 'test', 'math', array['22222222-0000-4000-8000-000000000005']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.s4')::uuid);
select set_config('test.r', public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.s4')::uuid), '{"statements":[true,true,true]}')::text, true);
select is(current_setting('test.r')::jsonb, '{"status":"pending","saved":true}'::jsonb, 'test mode only saves');
select lives_ok(format($$ select public.submit_attempt('%s', '{"statements":[true,false,false]}') $$, (select id from public.session_tasks where session_id = current_setting('test.s4')::uuid)), 'an answer can change before hand-in');
select is((select count(*)::int from public.attempts where session_id = current_setting('test.s4')::uuid and status = 'superseded'), 1, 'the earlier answer is superseded');
select throws_ok(format($$ select public.get_hint('%s', 1) $$, (select id from public.session_tasks where session_id = current_setting('test.s4')::uuid)), 'EX405', null, 'no hints in test mode');
select set_config('test.r', public.finish_session(current_setting('test.s4')::uuid)::text, true);
select is((current_setting('test.r')::jsonb ->> 'points')::int, 1, 'CKE''s part marks: two of three statements give 1 point');
select ok(current_setting('test.r')::jsonb -> 'results' -> 0 -> 'solution' is not null, 'hand-in reveals the solution of an answered task');

-- ══ Simulation: the lock and the deadline ════════════════════════════════

select set_config('test.s6', public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000002']::uuid[])::text, true);
select set_config('test.s6st', (select id from public.session_tasks where session_id = current_setting('test.s6')::uuid)::text, true);
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, '11111111-0000-4000-8000-000000000001') $$, 'EX409', 'paper_incomplete', 'a sitting needs the whole paper: no task still in review');
-- The draft task leaves the paper, which is then whole.
reset role;
update public.tasks set paper_id = '11111111-0000-4000-8000-000000000002' where id = '22222222-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('test.sim', public.start_session('simulation', 'exam', 'math', null, '11111111-0000-4000-8000-000000000001')::text, true);
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.sim')::uuid), 5, 'a sitting holds the whole paper');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000001'::uuid]) $$, 'EX409', null, 'a sitting''s tasks cannot start elsewhere');
select throws_ok(format($$ select public.submit_attempt('%s', '{"values":[1.5,-3]}') $$, (select id from public.session_tasks where session_id = current_setting('test.s6')::uuid)), 'EX409', null, 'a sitting''s tasks cannot be answered elsewhere');
select throws_ok(format($$ select public.get_hint('%s', 3) $$, (select id from public.session_tasks where session_id = current_setting('test.s3')::uuid and position = 1)), 'EX409', null, 'no hints on a sitting''s tasks elsewhere');
select pg_temp.open_tasks(current_setting('test.sim')::uuid);
select is(public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.sim')::uuid and task_id = '22222222-0000-4000-8000-000000000001'), '{"choice":"B"}') ->> 'status', 'pending', 'a sitting saves without grading');

reset role;
update public.training_sessions set deadline = now() - interval '1 second' where id = current_setting('test.sim')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok(format($$ select public.submit_attempt('%s', '{"choice":"A"}') $$, (select id from public.session_tasks where session_id = current_setting('test.sim')::uuid and task_id = '22222222-0000-4000-8000-000000000007')), 'EX410', null, 'no answers after the deadline');
select lives_ok($$ select public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000001'::uuid]) $$, 'the lock ends with the deadline');
select is(public.finish_session(current_setting('test.sim')::uuid) ->> 'status', 'completed', 'a sitting can be handed in after the deadline');

-- ══ Student B: someone else's data ═══════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);

select is((select count(*)::int from public.attempts where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'B cannot read A''s attempts');
select is((select count(*)::int from public.training_sessions where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'B cannot read A''s sessions');
select is((select count(*)::int from public.user_topic_mastery where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'B cannot read A''s mastery');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'B cannot read A''s profile');
select is((select count(*)::int from storage.objects where bucket_id = 'user-uploads'), 1, 'B sees only their own uploads');
select throws_ok(format($$ select public.submit_attempt('%s', '{"values":[1.5,-3]}') $$, current_setting('test.s6st')), 'EX404', 'unknown_session_task', 'B cannot answer in A''s session');

-- Two sessions handed in: only the first to finish counts.
select set_config('test.b1', public.start_session('practice', 'test', 'math', array['22222222-0000-4000-8000-000000000002']::uuid[])::text, true);
select set_config('test.b2', public.start_session('practice', 'test', 'math', array['22222222-0000-4000-8000-000000000002']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.b1')::uuid);
select public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.b1')::uuid), '{"values":[1.5,-3]}');
select pg_temp.open_tasks(current_setting('test.b2')::uuid);
select public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.b2')::uuid), '{"values":[1,2]}');
select public.finish_session(current_setting('test.b2')::uuid);
select public.finish_session(current_setting('test.b1')::uuid);
select is((select count(*)::int from public.attempts where task_id = '22222222-0000-4000-8000-000000000002' and is_first), 1, 'one first attempt per student and task');
select is((select session_id from public.attempts where task_id = '22222222-0000-4000-8000-000000000002' and is_first), current_setting('test.b2')::uuid, 'the first handed in is the one that counts');

-- Size limits.
select set_config('test.b3', public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000004']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.b3')::uuid);
select throws_ok(format($$ select public.submit_attempt('%s', '{"text":"x"}', repeat('x', 5001)) $$, (select id from public.session_tasks where session_id = current_setting('test.b3')::uuid)), 'EX413', null, 'answer_raw is at most 5,000 characters');
select throws_ok(format($$ select public.submit_attempt('%s', jsonb_build_object('text', repeat('x', 9000))) $$, (select id from public.session_tasks where session_id = current_setting('test.b3')::uuid)), 'EX413', null, 'the answer is at most 8 kB');
select throws_ok(format($$ select public.submit_attempt('%s', '{"choice":"A"}') $$, (select id from public.session_tasks where session_id = current_setting('test.b3')::uuid)), 'EX422', null, 'an answer of the wrong shape is refused');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', array['22222222-0000-4000-8000-000000000001'::uuid], null, jsonb_build_object('x', repeat('y', 5000))) $$, 'EX413', null, 'filters are at most 4 kB');

-- ══ Student C: rate limit and the AI allowance ═══════════════════════════

select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('test.c1', public.start_session('practice', 'test', 'math', array['22222222-0000-4000-8000-000000000001']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.c1')::uuid);
select is((select count(*)::int from (select public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.c1')::uuid), '{"choice":"A"}') from generate_series(1, 30)) x), 30, '30 submissions in a minute go through');
select throws_ok(format($$ select public.submit_attempt('%s', '{"choice":"A"}') $$, (select id from public.session_tasks where session_id = current_setting('test.c1')::uuid)), 'EX429', null, 'the 31st in a minute is refused');

select is(public.consume_ai_session() ->> 'left', '2', 'Free: 2 study sessions left after the first');
select is(public.consume_ai_session() ->> 'left', '1', 'then 1');
select is(public.consume_ai_session() ->> 'left', '0', 'then 0');
select throws_ok($$ select public.consume_ai_session() $$, 'EX429', null, 'the 4th study session on Free is refused');

reset role;

-- ══ A sign-up whose profile fails still goes through ═════════════════════

alter table public.profiles add constraint test_block_profiles check (false) not valid;
select lives_ok($$ insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000004', 'd@test.local') $$, 'a failing profile insert does not block sign-up');
select is((select count(*)::int from private.signup_failures where user_id = 'aaaaaaaa-0000-4000-8000-000000000004'), 1, 'the failure is logged');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000004'), 0, 'no half-made profile is left');
insert into auth.users (id, email) values ('aaaaaaaa-0000-4000-8000-000000000005', 'e@test.local');
alter table public.profiles drop constraint test_block_profiles;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((public.ensure_profile()).id, 'aaaaaaaa-0000-4000-8000-000000000004'::uuid, 'ensure_profile creates the missing profile on first use');
reset role;

-- ══ The backfill is idempotent ═══════════════════════════════════════════

insert into public.profiles (id) select u.id from auth.users u on conflict (id) do nothing;
insert into public.user_plans (user_id) select p.id from public.profiles p on conflict (user_id) do nothing;
select is((select count(*)::int from public.user_plans where user_id = 'aaaaaaaa-0000-4000-8000-000000000005'), 1, 'the backfill gives a missed account its rows');
select set_config('test.before', (select count(*) from public.profiles)::text || '/' || (select count(*) from public.user_plans)::text, true);
insert into public.profiles (id) select u.id from auth.users u on conflict (id) do nothing;
insert into public.user_plans (user_id) select p.id from public.profiles p on conflict (user_id) do nothing;
select is((select count(*) from public.profiles)::text || '/' || (select count(*) from public.user_plans)::text, current_setting('test.before'), 'running the backfill twice changes nothing');

-- ══ Figures may be SVG (20261108221002_figure_svg) ═══════════════════════

select ok((select 'image/svg+xml' = any(allowed_mime_types) from storage.buckets where id = 'task-assets'), 'the task-assets bucket accepts SVG figures');
select lives_ok($$insert into public.task_assets (task_id, position, storage_path, alt, width, height) values ('22222222-0000-4000-8000-000000000001', 9, 'test-p1/1-9-eeeeeeeeeeee.svg', 'Rysunek', 300, 200)$$, 'a task figure may be an SVG');
select throws_ok($$insert into public.task_assets (task_id, position, storage_path, alt, width, height) values ('22222222-0000-4000-8000-000000000001', 8, 'test-p1/1-8-eeeeeeeeeeee.svgz', 'Rysunek', 300, 200)$$, '23514', NULL, 'a figure path keeps to webp or svg');
select lives_ok($$insert into public.task_group_assets (group_id, position, storage_path, alt, width, height) values ('44444444-0000-4000-8000-000000000001', 9, 'test-p1/group-5-9-ffffffffffff.svg', 'Rysunek', 300, 200)$$, 'a group figure may be an SVG');

select * from finish();
rollback;
