-- The real bank's rules, proved (docs/database/SCHEMA.md §3, §5–§7;
-- migrations 20261114180833_bank_content and 20261114181001_bank_functions).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(59);

-- What the app does before it shows a task: only an opened task can be answered (SEC2).
create function pg_temp.open_tasks(session uuid) returns void language plpgsql as $$ begin perform public.get_session_task(session, st.position) from public.session_tasks st where st.session_id = session order by st.position; end $$;

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('b3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'bank.ch', 'bank-ch', 'Rozdział', 98),
  ('b3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'b3333333-0000-4000-8000-000000000001', 'topic', 'bank.ch.weak', 'weak', 'Słaby temat', 1),
  ('b3333333-0000-4000-8000-000000000003', (select id from public.subjects where code = 'math'), 'b3333333-0000-4000-8000-000000000001', 'topic', 'bank.ch.strong', 'strong', 'Mocny temat', 2);

-- An exam paper, a próbny paper and a draft paper.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('b1111111-0000-4000-8000-000000000001', 'bank-exam', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2098, 'main', 'exam', '2098-05-05', 180, true, true, 50, 'published'),
  ('b1111111-0000-4000-8000-000000000002', 'bank-probny', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2097, 'main', 'probny', null, null, true, true, null, 'published'),
  ('b1111111-0000-4000-8000-000000000003', 'bank-draft', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2096, 'main', 'exam', '2096-05-05', 180, true, true, 50, 'draft');

insert into public.paper_documents (paper_id, kind, part, url, cke_code) values
  ('b1111111-0000-4000-8000-000000000001', 'arkusz', null, 'https://cke.gov.pl/bank-exam.pdf', 'MMAP-P0-100-9805'),
  ('b1111111-0000-4000-8000-000000000003', 'arkusz', null, 'https://cke.gov.pl/bank-draft.pdf', null);

insert into public.task_groups (id, paper_id, label, intro_md, source_regions) values
  ('b4444444-0000-4000-8000-000000000001', 'b1111111-0000-4000-8000-000000000001', '3', 'Nagranie: posłuchaj.', '[{"page":2,"x":0,"y":0,"w":10,"h":10}]');
insert into public.task_group_transcripts (group_id, transcript_md) values ('b4444444-0000-4000-8000-000000000001', 'TRANSKRYPCJA NAGRANIA');

-- 1 easy (weak topic), 2 hard (strong topic), 3 no facility (listening group), 4 a copy of 1 on the próbny paper, 5 on the draft paper.
insert into public.tasks (id, paper_id, group_id, number, type, content_md, choices, max_points, facility, source_page, source_regions, status) values
  ('b2222222-0000-4000-8000-000000000001', 'b1111111-0000-4000-8000-000000000001', null, '1', 'closed_single', 'Oblicz pierwiastek z liczby szesnaście', '[{"key":"A","md":"4"},{"key":"B","md":"8"}]', 1, 0.80, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('b2222222-0000-4000-8000-000000000002', 'b1111111-0000-4000-8000-000000000001', null, '2', 'closed_single', 'Wyznacz miejsce zerowe funkcji', '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 0.30, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('b2222222-0000-4000-8000-000000000003', 'b1111111-0000-4000-8000-000000000001', 'b4444444-0000-4000-8000-000000000001', '3', 'closed_single', 'Którą odpowiedź usłyszałeś?', '[{"key":"A","md":"tak"},{"key":"B","md":"nie"}]', 1, null, 3, '[{"page":3,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('b2222222-0000-4000-8000-000000000004', 'b1111111-0000-4000-8000-000000000002', null, '7', 'closed_single', 'Oblicz pierwiastek z liczby szesnaście', '[{"key":"A","md":"4"},{"key":"B","md":"8"}]', 1, null, 4, '[{"page":4,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('b2222222-0000-4000-8000-000000000005', 'b1111111-0000-4000-8000-000000000003', null, '1', 'closed_single', 'Zadanie w szkicu', '[{"key":"A","md":"1"}]', 1, 0.50, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
update public.tasks set duplicate_of = 'b2222222-0000-4000-8000-000000000001' where id = 'b2222222-0000-4000-8000-000000000004';
-- Task 2 is hard by the transcriber's override (effort, 20261115093024_effort_and_repeats).
update public.tasks set difficulty = 'hard', checks = '{"difficulty_basis":"test: model the function"}' where id = 'b2222222-0000-4000-8000-000000000002';

insert into public.task_solutions (task_id, answer, criteria, official_solution_md) values
  ('b2222222-0000-4000-8000-000000000001', '{"choice":"A"}', '[{"name":"1 pkt","points":1,"description":"poprawna"}]', 'Rozwiązanie CKE'),
  ('b2222222-0000-4000-8000-000000000002', '{"choice":"B"}', null, null),
  ('b2222222-0000-4000-8000-000000000003', '{"choice":"A"}', null, null),
  ('b2222222-0000-4000-8000-000000000004', '{"choice":"A"}', null, null),
  ('b2222222-0000-4000-8000-000000000005', '{"choice":"A"}', null, null);

insert into public.task_explanations (task_id, hints, steps, mistakes, explanation_md, why_md, next_time_md, tutor_notes, status) values
  ('b2222222-0000-4000-8000-000000000001', array['H1', 'H2', 'H3'], array['Krok'], array['Błąd'], 'Wyjaśnienie', 'Bo 4·4 = 16', 'Sprawdź kwadrat wyniku', '{"key_idea":"pierwiastek","prerequisites":[],"ask_first":[]}', 'published');

insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values
  ('b2222222-0000-4000-8000-000000000001', 'b3333333-0000-4000-8000-000000000002', true, 'human'),
  ('b2222222-0000-4000-8000-000000000004', 'b3333333-0000-4000-8000-000000000002', true, 'human'),
  ('b2222222-0000-4000-8000-000000000002', 'b3333333-0000-4000-8000-000000000003', true, 'human'),
  ('b2222222-0000-4000-8000-000000000003', 'b3333333-0000-4000-8000-000000000003', true, 'human');

insert into public.requirements (id, syllabus_version_id, subject_id, parent_id, code, description) values
  ('b5555555-0000-4000-8000-000000000001', (select id from public.syllabus_versions where code = 'matura-2023'), (select id from public.subjects where code = 'math'), null, 'B.I.', 'Liczby rzeczywiste.'),
  ('b5555555-0000-4000-8000-000000000002', (select id from public.syllabus_versions where code = 'matura-2023'), (select id from public.subjects where code = 'math'), 'b5555555-0000-4000-8000-000000000001', 'B.I.2)', 'Uczeń oblicza pierwiastki.');
insert into public.task_requirements (task_id, requirement_id) values ('b2222222-0000-4000-8000-000000000001', 'b5555555-0000-4000-8000-000000000002');

insert into public.task_assets (task_id, position, kind, storage_path, alt, width, height) values
  ('b2222222-0000-4000-8000-000000000001', 1, 'figure', 'bank-exam/1-1-aaaaaaaaaaaa.svg', 'Rysunek', 300, 200),
  ('b2222222-0000-4000-8000-000000000002', 1, 'figure', 'bank-exam/2-1-bbbbbbbbbbbb.svg', 'Rysunek', 300, 200);
insert into public.task_group_assets (group_id, position, kind, storage_path, alt, width, height) values
  ('b4444444-0000-4000-8000-000000000001', 1, 'audio', 'bank-exam/group-3-1-cccccccccccc.mp3', 'Nagranie', null, null);

insert into storage.objects (bucket_id, name) values
  ('task-assets', 'bank-exam/1-1-aaaaaaaaaaaa.svg'),
  ('task-assets', 'bank-exam/2-1-bbbbbbbbbbbb.svg'),
  ('task-audio', 'bank-exam/group-3-1-cccccccccccc.mp3');

insert into auth.users (id, email) values
  ('baaaaaaa-0000-4000-8000-000000000001', 'bank-a@test.local'),
  ('baaaaaaa-0000-4000-8000-000000000002', 'bank-b@test.local'),
  ('baaaaaaa-0000-4000-8000-000000000003', 'bank-c@test.local');

-- A weak topic for student A.
insert into public.user_topic_mastery (user_id, topic_id, answered, correct, score) values
  ('baaaaaaa-0000-4000-8000-000000000001', 'b3333333-0000-4000-8000-000000000002', 5, 1, 10),
  ('baaaaaaa-0000-4000-8000-000000000001', 'b3333333-0000-4000-8000-000000000003', 5, 5, 90);

-- ══ Schema rules ═════════════════════════════════════════════════════════

select throws_ok($$ insert into public.papers (slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, minutes, formula_sheet, calculator, points_total) values ('bank-bad', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2095, 'main', 'exam', 180, true, true, 50) $$, '23514', null, 'an exam paper needs its date');
select throws_ok($$ insert into public.paper_documents (paper_id, kind, url) values ('b1111111-0000-4000-8000-000000000001', 'arkusz', 'https://example.com/x.pdf') $$, '23514', null, 'documents link to cke.gov.pl only');
select throws_ok($$ insert into public.task_assets (task_id, position, kind, storage_path, alt) values ('b2222222-0000-4000-8000-000000000002', 2, 'figure', 'bank-exam/2-2-dddddddddddd.mp3', 'x') $$, '23514', null, 'a figure cannot be an mp3');
select throws_ok($$ update public.tasks set duplicate_of = id where id = 'b2222222-0000-4000-8000-000000000002' $$, '23514', null, 'a task is not its own duplicate');
select ok((select search_tsv @@ to_tsquery('simple', 'szesnascie') from public.tasks where id = 'b2222222-0000-4000-8000-000000000001'), 'the search vector ignores accents');

-- ══ Student A ════════════════════════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"baaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select throws_ok($$ select count(*) from public.tasks $$, '42501', null, 'a student cannot read tasks directly');
select throws_ok($$ select count(*) from public.task_assets $$, '42501', null, 'a student cannot read figures directly');
select throws_ok($$ select count(*) from public.task_group_transcripts $$, '42501', null, 'a student cannot read transcripts');
select is((select count(*)::int from public.papers where slug like 'bank-%'), 2, 'a student reads published papers only');
select is((select count(*)::int from public.paper_documents where paper_id = 'b1111111-0000-4000-8000-000000000001'), 1, 'a student reads a published paper''s documents');
select is((select count(*)::int from public.paper_documents where paper_id = 'b1111111-0000-4000-8000-000000000003'), 0, 'not a draft paper''s');
select is((select count(*)::int from public.requirements where code like 'B.I.%'), 2, 'requirements are reference data');
select is((select count(*)::int from storage.objects where bucket_id in ('task-assets', 'task-audio') and name like 'bank-exam/%'), 0, 'no file before the task is served');

-- Picking: unseen first, weakest topic first, canonical only, the draft never.
select set_config('test.p1', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"mp","count":10}')::text, true);
select is((select array_agg(task_id order by position) from public.session_tasks where session_id = current_setting('test.p1')::uuid),
  array['b2222222-0000-4000-8000-000000000001', 'b2222222-0000-4000-8000-000000000003', 'b2222222-0000-4000-8000-000000000002']::uuid[],
  'picking: canonical published tasks only, in sheet order (easy, then hard)');
select is((select count(*)::int from storage.objects where bucket_id = 'task-assets' and name = 'bank-exam/1-1-aaaaaaaaaaaa.svg'), 1, 'a figure of a served task is readable');
select is((select count(*)::int from storage.objects where bucket_id = 'task-audio' and name = 'bank-exam/group-3-1-cccccccccccc.mp3'), 1, 'a group recording of a served task is readable');

-- No leaks before an answer.
select is(public.get_session_tasks(current_setting('test.p1')::uuid), '[]'::jsonb, 'a practice''s tasks don''t come all at once: none before it is opened');
select pg_temp.open_tasks(current_setting('test.p1')::uuid);
select set_config('test.gst', public.get_session_tasks(current_setting('test.p1')::uuid)::text, true);
select is(jsonb_array_length(current_setting('test.gst')::jsonb), 3, 'get_session_tasks returns the session''s tasks');
select ok(current_setting('test.gst') !~ '"(answer|criteria|official_solution_md|hints|steps|mistakes|explanation|explanation_md|why_md|next_time_md|tutor_notes|transcript|transcript_md)"', 'get_session_tasks leaks no key, solution, help or transcript');
select ok(current_setting('test.gst') !~ 'TRANSKRYPCJA|Rozwiązanie CKE|Bo 4·4', 'nor their text');
select is(current_setting('test.gst')::jsonb -> 0 -> 'requirements' -> 0 ->> 'code', 'B.I.2)', 'a task carries its CKE requirement');
select is(current_setting('test.gst')::jsonb -> 1 -> 'group' -> 'assets' -> 0 ->> 'kind', 'audio', 'a listening group carries its recording');
select is(current_setting('test.gst')::jsonb -> 0 -> 'source' ->> 'source_kind', 'exam', 'the source names its kind');
select set_config('test.srch', public.search_tasks('szesnaście')::text, true);
select is(jsonb_array_length(current_setting('test.srch')::jsonb), 1, 'search finds the canonical task only');
select ok(current_setting('test.srch') !~ '"(answer|criteria|official_solution_md|hints|steps|mistakes|explanation|transcript_md)"', 'search leaks nothing');
select ok(public.add_session_task(current_setting('test.p1')::uuid, 1) is null, 'no other canonical task on the concept: the copy is never added');

-- Difficulty: a requested level picks only that level.
select set_config('test.p2', public.start_session('practice', 'learning', 'math', null, null, '{"difficulty":"hard","count":10}')::text, true);
select is((select array_agg(task_id) from public.session_tasks where session_id = current_setting('test.p2')::uuid), array['b2222222-0000-4000-8000-000000000002']::uuid[], 'difficulty "hard" picks only hard tasks');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"count":61}') $$, 'EX422', null, 'at most 60 tasks');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"types":["essay"]}') $$, 'EX422', null, 'unknown types are refused');
-- The builder's "Typy zadań" (round E5): filters.types takes only those types; the app sends a kind as its whole split
-- (Zamknięte = closed_single, closed_multi, true_false, match; Otwarte = open_long), as topic_task_kinds counts it.
reset role;
update public.tasks set type = 'open_long', choices = null where id = 'b2222222-0000-4000-8000-000000000002';
set local role authenticated;
select set_config('test.pk', public.start_session('practice', 'learning', 'math', null, null, '{"types":["open_long"],"count":10}')::text, true);
select is((select array_agg(task_id) from public.session_tasks where session_id = current_setting('test.pk')::uuid), array['b2222222-0000-4000-8000-000000000002']::uuid[], 'types: "Otwarte" alone picks only open tasks');
select set_config('test.pk', public.start_session('practice', 'learning', 'math', null, null, '{"types":["closed_single","closed_multi","true_false","match"],"count":10}')::text, true);
select ok((select bool_and(task_id <> 'b2222222-0000-4000-8000-000000000002') and count(*) > 0 from public.session_tasks where session_id = current_setting('test.pk')::uuid), 'types: "Zamknięte" picks closed tasks and never the open one');
reset role;
update public.tasks set type = 'closed_single', choices = '[{"key":"A","md":"1"},{"key":"B","md":"2"}]' where id = 'b2222222-0000-4000-8000-000000000002';
set local role authenticated;

-- One try, the reveal, duplicates.
select set_config('test.r', public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.p1')::uuid and position = 1), '{"choice":"B"}')::text, true);
select is(current_setting('test.r')::jsonb -> 'solution' -> 'answer' ->> 'choice', 'A', 'one try: a wrong answer reveals the key');
select is(current_setting('test.r')::jsonb -> 'solution' -> 'explanation' ->> 'why_md', 'Bo 4·4 = 16', 'the reveal carries Examax''s why');
select is(current_setting('test.r')::jsonb -> 'solution' -> 'explanation' ->> 'written_by', 'examax', 'labelled as Examax''s');
select ok(not (current_setting('test.r')::jsonb -> 'solution' -> 'explanation' ? 'tutor_notes'), 'tutor notes stay with the tutor');
select is(current_setting('test.r')::jsonb -> 'solution' -> 'also' -> 0 ->> 'paper_slug', 'bank-probny', 'the reveal lists the other source');
select set_config('test.r', public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.p1')::uuid and position = 2), '{"choice":"A"}')::text, true);
select is(current_setting('test.r')::jsonb -> 'solution' ->> 'transcript_md', 'TRANSKRYPCJA NAGRANIA', 'the transcript comes with the result');

select set_config('test.p3', public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000004']::uuid[])::text, true);
select pg_temp.open_tasks(current_setting('test.p3')::uuid);
select public.submit_attempt((select id from public.session_tasks where session_id = current_setting('test.p3')::uuid), '{"choice":"A"}');
select is((select is_first from public.attempts where session_id = current_setting('test.p3')::uuid), false, 'a copy of a task already had does not count again');

-- Simulations: exam papers only.
select throws_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'b1111111-0000-4000-8000-000000000002') $$, 'EX422', null, 'a próbny paper cannot be a simulation');

-- Saved tasks.
select lives_ok($$ insert into public.saved_tasks (user_id, task_id, note) values ('baaaaaaa-0000-4000-8000-000000000001', 'b2222222-0000-4000-8000-000000000001', 'Wrócić') $$, 'a task had in a session can be saved');
select throws_ok($$ insert into public.saved_tasks (user_id, task_id) values ('baaaaaaa-0000-4000-8000-000000000001', 'b2222222-0000-4000-8000-000000000005') $$, '42501', null, 'a task never served cannot be saved');
select lives_ok($$ update public.saved_tasks set note = 'Zrobione' where task_id = 'b2222222-0000-4000-8000-000000000001' $$, 'the note is editable');
select throws_ok($$ update public.saved_tasks set created_at = now() $$, '42501', null, 'only the note is editable');

-- ══ Student B ════════════════════════════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"baaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select public.get_session_tasks('%s') $$, current_setting('test.p1')), 'EX404', 'unknown_session', 'B cannot read A''s session tasks');
select is((select count(*)::int from public.saved_tasks), 0, 'B cannot read A''s saved tasks');
select is((select count(*)::int from public.training_sessions where user_id = 'baaaaaaa-0000-4000-8000-000000000001'), 0, 'B cannot read A''s sessions');
select is((select count(*)::int from storage.objects where bucket_id in ('task-assets', 'task-audio') and name like 'bank-exam/%'), 0, 'B cannot fetch files of A''s tasks');
select throws_ok($$ insert into public.saved_tasks (user_id, task_id) values ('baaaaaaa-0000-4000-8000-000000000001', 'b2222222-0000-4000-8000-000000000002') $$, '42501', null, 'B cannot save into A''s list');

-- ══ Rate limits (student C) ══════════════════════════════════════════════

-- C is on Max, so these starts stay under the plan's daily quizzes (limits.test.sql tests those).
reset role;
update public.user_plans set plan = 'max' where user_id = 'baaaaaaa-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"baaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from (select public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000002']::uuid[]) from generate_series(1, 20)) x), 20, '20 starts in a minute go through');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000002']::uuid[]) $$, 'EX429', null, 'the 21st start in a minute is refused');
select is((select count(*)::int from (select public.search_tasks('funkcji') from generate_series(1, 30)) x), 30, '30 searches in a minute go through');
select throws_ok($$ select public.search_tasks('funkcji') $$, 'EX429', null, 'the 31st search in a minute is refused');
select throws_ok($$ select public.search_tasks('x') $$, 'EX422', null, 'a one-letter query is refused');

reset role;
-- 200 starts in a day: move C's sessions out of the last minute, top up to 200.
update public.training_sessions set started_at = now() - interval '2 hours' where user_id = 'baaaaaaa-0000-4000-8000-000000000003';
insert into public.training_sessions (user_id, kind, mode, subject_id, started_at)
select 'baaaaaaa-0000-4000-8000-000000000003', 'practice', 'learning', (select id from public.subjects where code = 'math'), now() - interval '3 hours' from generate_series(1, 180);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"baaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select public.start_session('practice', 'learning', 'math', array['b2222222-0000-4000-8000-000000000002']::uuid[]) $$, 'EX429', null, 'the 201st start in a day is refused');
reset role;

select is((select count(*)::int from private.rate_events where user_id = 'baaaaaaa-0000-4000-8000-000000000003' and created_at < now() - interval '1 day'), 0, 'rate events older than a day are pruned');

-- ══ The 60-id ceiling and the duplicate race (20261114181740_bank_limits) ═══
-- The daily caps per plan replaced the flat 300 new tasks a day: limits.test.sql (20261120120000_practice_limits).

insert into auth.users (id, email) values ('baaaaaaa-0000-4000-8000-000000000004', 'bank-d@test.local');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"baaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select public.start_session('practice', 'learning', 'math', array(select gen_random_uuid() from generate_series(1, 61))) $$, 'EX422', null, 'at most 60 task ids');
reset role;
select ok(pg_get_functiondef('private.assign_first_attempt(uuid)'::regprocedure) ~ 'pg_advisory_xact_lock', 'the first attempt is decided under a lock on (user, canonical task)');

-- ══ anon and files ═══════════════════════════════════════════════════════

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is((select count(*)::int from storage.objects where bucket_id in ('task-assets', 'task-audio')), 0, 'anon fetches no file');
select is((select count(*)::int from public.requirements where code like 'B.I.%'), 2, 'anon reads requirements (reference data)');
reset role;

select * from finish();
rollback;
