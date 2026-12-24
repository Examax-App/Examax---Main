-- What a student's browser reads, in parts (20261221160000_reads_in_parts): past sessions without solutions, one
-- session's solutions under my_history's rule, the running sitting alone, and every answer for the numbers, never one
-- whose result hasn't been shown. Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(42);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('f3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'parts.ch', 'parts-ch', 'Rozdział', 98),
  ('f3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'f3333333-0000-4000-8000-000000000001', 'topic', 'parts.ch.a', 'parts-a', 'Temat A', 1),
  ('f3333333-0000-4000-8000-000000000003', (select id from public.subjects where code = 'math'), 'f3333333-0000-4000-8000-000000000001', 'topic', 'parts.ch.b', 'parts-b', 'Temat B', 2);
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('f1111111-0000-4000-8000-000000000001', 'reads-in-parts', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2024, 'main', 'exam', '2024-05-08', 180, false, false, 5, 'published');
-- 1–3 closed, one point each; 4 open, two points.
insert into public.tasks (id, paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select ('f2222222-0000-4000-8000-00000000000' || g)::uuid, 'f1111111-0000-4000-8000-000000000001', g::text, 'closed_single', 'Zadanie ' || g, '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 3) g;
insert into public.tasks (id, paper_id, number, type, content_md, max_points, source_page, source_regions, status) values
  ('f2222222-0000-4000-8000-000000000004', 'f1111111-0000-4000-8000-000000000001', '4', 'open_short', 'Zadanie 4', 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');
insert into public.task_solutions (task_id, answer) select ('f2222222-0000-4000-8000-00000000000' || g)::uuid, '{"choice":"A"}' from generate_series(1, 3) g;
insert into public.task_solutions (task_id, answer) values ('f2222222-0000-4000-8000-000000000004', '{"model":"x"}');
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by)
select ('f2222222-0000-4000-8000-00000000000' || g)::uuid, 'f3333333-0000-4000-8000-000000000003', true, 'human' from generate_series(1, 4) g;
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values ('f2222222-0000-4000-8000-000000000001', 'f3333333-0000-4000-8000-000000000002', false, 'human');

insert into auth.users (id, email) values
  ('faaaaaaa-0000-4000-8000-000000000001', 'parts-1@test.local'),
  ('faaaaaaa-0000-4000-8000-000000000002', 'parts-2@test.local');
insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence) values
  ('f4444444-0000-4000-8000-000000000001', 'faaaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-05', 5, 1);

-- Two sittings on one account: more than Free allows a month.
update public.user_plans set plan = 'max' where user_id = 'faaaaaaa-0000-4000-8000-000000000001';

-- The rows are written as they stand after the app's own calls, so each state is exact:
--   P (practice, running): 1 right and revealed, 2 answered but not revealed, 3 never reached.
--   E (test-mode practice, running): 1 answered, its result not shown.
--   X (simulation, running): 1 answered.
--   D (simulation, over): 1 right, 2 wrong, 3 never reached, 4 open and waiting.
--   R (practice, over) of a removed profile.
insert into public.training_sessions (id, user_id, kind, mode, subject_id, paper_id, status, started_at, finished_at, deadline, exam_profile_id, title, profile_removed_at)
select v.id::uuid, 'faaaaaaa-0000-4000-8000-000000000001', v.kind::public.session_kind, v.mode::public.session_mode, (select id from public.subjects where code = 'math'),
  case when v.kind = 'simulation' then 'f1111111-0000-4000-8000-000000000001'::uuid end, v.status::public.session_status, now() - v.ago::interval,
  case when v.status <> 'in_progress' then now() - v.ago::interval + interval '10 minutes' end, case when v.kind = 'simulation' then now() + interval '1 hour' end, 'f4444444-0000-4000-8000-000000000001', v.title, case when v.title = 'R' then now() end
from (values
  ('f5555555-0000-4000-8000-00000000000a', 'practice', 'learning', 'in_progress', '1 hour', 'P'),
  ('f5555555-0000-4000-8000-00000000000e', 'practice', 'test', 'in_progress', '2 hours', 'E'),
  ('f5555555-0000-4000-8000-000000000001', 'simulation', 'exam', 'in_progress', '3 hours', 'X'),
  ('f5555555-0000-4000-8000-00000000000d', 'simulation', 'exam', 'completed', '4 hours', 'D'),
  ('f5555555-0000-4000-8000-00000000000f', 'practice', 'learning', 'completed', '5 hours', 'R')
) v(id, kind, mode, status, ago, title);
insert into public.session_tasks (id, session_id, task_id, position, delivered_at, revealed_at)
select ('f6666666-0000-4000-8000-0000000000' || right(v.s, 1) || v.n)::uuid, ('f5555555-0000-4000-8000-00000000000' || v.s)::uuid, ('f2222222-0000-4000-8000-00000000000' || v.n)::uuid, v.n,
  case when v.delivered then now() end, case when v.revealed then now() end
from (values ('a', 1, true, true), ('a', 2, true, false), ('a', 3, false, false), ('e', 1, true, false), ('1', 1, true, false),
  ('d', 1, true, true), ('d', 2, true, true), ('d', 3, false, false), ('d', 4, true, true), ('f', 1, true, true)) v(s, n, delivered, revealed);
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, answer_raw, status, points, correct, time_ms)
select 'faaaaaaa-0000-4000-8000-000000000001', st.task_id, st.session_id, st.id, 1, '{"choice":"A"}', 'A', v.status::public.attempt_status, v.points, v.correct, 1000
from (values ('a1', 'graded', 1, true), ('a2', 'graded', 1, true), ('e1', 'graded', 1, true), ('11', 'graded', 1, true),
  ('d1', 'graded', 1, true), ('d2', 'graded', 0, false), ('d4', 'awaiting_marking', null, null), ('f1', 'graded', 1, true)) v(row, status, points, correct)
join public.session_tasks st on st.id = ('f6666666-0000-4000-8000-0000000000' || v.row)::uuid;

update public.attempts set hints_used = 2 where session_task_id = 'f6666666-0000-4000-8000-0000000000d1';
insert into public.ai_chats (user_id, title, context_session_task_id) values ('faaaaaaa-0000-4000-8000-000000000001', 'O zadaniu', 'f6666666-0000-4000-8000-0000000000d2');

-- ══ As the student ═══════════════════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"faaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

select set_config('t.page', public.history_page()::text, true);
select is((select jsonb_agg(x -> 'title') from jsonb_array_elements(current_setting('t.page')::jsonb -> 'sessions') x), '["P", "E", "X", "D"]'::jsonb, 'the page is newest first, without a removed profile''s session');
select ok(current_setting('t.page') not like '%reveal"%', 'no solution anywhere in it');
select ok(not (current_setting('t.page')::jsonb -> 'tasks') ? 'f2222222-0000-4000-8000-000000000003', 'nor the content of a task never reached');
select is((select x -> 'tasks' -> 0 -> 'attempt' -> 'correct' from jsonb_array_elements(current_setting('t.page')::jsonb -> 'sessions') x where x ->> 'title' = 'P'), 'true'::jsonb, 'a revealed answer carries its result');
select is((select x -> 'tasks' -> 1 -> 'attempt' -> 'correct' from jsonb_array_elements(current_setting('t.page')::jsonb -> 'sessions') x where x ->> 'title' = 'P'), 'null'::jsonb, 'one not revealed yet doesn''t');
select is((select x -> 'tasks' -> 0 -> 'attempt' -> 'points' from jsonb_array_elements(current_setting('t.page')::jsonb -> 'sessions') x where x ->> 'title' = 'X'), 'null'::jsonb, 'nor one of a running sitting');
select is(jsonb_array_length(public.history_page(2) -> 'sessions'), 2, 'the limit holds');
select is((select jsonb_agg(x -> 'title') from jsonb_array_elements(public.history_page(20, now() - interval '150 minutes') -> 'sessions') x), '["X", "D"]'::jsonb, 'the next page starts before the cursor');
select throws_ok($$select public.history_page(51)$$, 'EX422', 'invalid_limit', 'at most 50 at once');
select is((select jsonb_agg(s -> 4) from jsonb_array_elements(public.my_answers() -> 'sessions') s), '[1, 0, 0, 0]'::jsonb, 'each session says whether it is running or completed');
select is((select jsonb_agg(s -> 9) from jsonb_array_elements(public.my_answers() -> 'sessions') s where s ->> 1 = 'practice'), '[1, 2]'::jsonb, 'a training says how many of its tasks counted against the daily limit');

select is((select jsonb_agg(x -> 'title') from jsonb_array_elements(public.history_page(20, null, array['f5555555-0000-4000-8000-00000000000d', 'f5555555-0000-4000-8000-00000000000f']::uuid[]) -> 'sessions') x), '["D"]'::jsonb, 'named sessions, never a removed profile''s');
select throws_ok($$select public.history_page(20, null, array_fill('f5555555-0000-4000-8000-00000000000d'::uuid, array[51]))$$, 'EX422', 'invalid_sessions', 'at most 50 of them');

-- The running sitting.
select set_config('t.run', public.running_sitting()::text, true);
select is((select jsonb_agg(x -> 'title') from jsonb_array_elements(current_setting('t.run')::jsonb -> 'sessions') x), '["X"]'::jsonb, 'the running sitting alone');
select is(current_setting('t.run')::jsonb -> 'sessions' -> 0 -> 'tasks' -> 0 -> 'attempt' -> 'answer_raw', '"A"'::jsonb, 'with the answer saved so far');
select is(current_setting('t.run')::jsonb -> 'sessions' -> 0 -> 'tasks' -> 0 -> 'attempt' -> 'correct', 'null'::jsonb, 'and no result');
select ok((current_setting('t.run')::jsonb -> 'tasks') ? 'f2222222-0000-4000-8000-000000000001', 'its content comes with it');

-- One session's solutions.
select is((select array_agg(k order by k) from jsonb_object_keys(public.session_solutions('f5555555-0000-4000-8000-00000000000a')) k), array['f2222222-0000-4000-8000-000000000001'], 'a running practice: only the revealed task');
select is((select array_agg(k order by k) from jsonb_object_keys(public.session_solutions('f5555555-0000-4000-8000-00000000000d')) k),
  array['f2222222-0000-4000-8000-000000000001', 'f2222222-0000-4000-8000-000000000002', 'f2222222-0000-4000-8000-000000000004'], 'a finished one: every task delivered, not the one never reached');
select is(public.session_solutions('f5555555-0000-4000-8000-00000000000d') -> 'f2222222-0000-4000-8000-000000000001' -> 'answer', '{"choice":"A"}'::jsonb, 'with CKE''s answer');
select is(public.session_solutions('f5555555-0000-4000-8000-000000000001'), '{}'::jsonb, 'a running sitting: none');
select is(public.session_solutions('f5555555-0000-4000-8000-00000000000e'), '{}'::jsonb, 'a test still running: none');
select throws_ok($$select public.session_solutions('f5555555-0000-4000-8000-00000000000f')$$, 'EX404', 'unknown_session', 'a removed profile''s session is unknown');
select throws_ok($$select public.session_solutions('f5555555-0000-4000-8000-0000000000aa')$$, 'EX404', 'unknown_session', 'so is one that doesn''t exist');

-- Every answer.
select set_config('t.all', public.my_answers()::text, true);
select is(jsonb_array_length(current_setting('t.all')::jsonb -> 'answers'), 4, 'the revealed one and the finished sitting''s three');
select is((select jsonb_agg(distinct s ->> 8) from jsonb_array_elements(current_setting('t.all')::jsonb -> 'answers') a, lateral (select current_setting('t.all')::jsonb -> 'sessions' -> (a ->> 0)::int as s) x), '["D", "P"]'::jsonb, 'nothing from the running sitting or the running test');
select is((select jsonb_agg(s ->> 8) from jsonb_array_elements(current_setting('t.all')::jsonb -> 'sessions') s), '["D", "X", "E", "P"]'::jsonb, 'the removed profile''s session isn''t listed');
select is((select s -> 9 from jsonb_array_elements(current_setting('t.all')::jsonb -> 'sessions') s where s ->> 8 = 'D'), '1'::jsonb, 'the finished sitting''s points');
select is((select s -> 10 from jsonb_array_elements(current_setting('t.all')::jsonb -> 'sessions') s where s ->> 8 = 'D'), '3'::jsonb, 'out of what was marked, the task never reached included');
select is((select s -> 12 from jsonb_array_elements(current_setting('t.all')::jsonb -> 'sessions') s where s ->> 8 = 'D'), '1'::jsonb, 'one answer waits');
select is((select jsonb_array_length(s) from jsonb_array_elements(current_setting('t.all')::jsonb -> 'sessions') s where s ->> 8 = 'X'), 9, 'a running sitting has no score');
select is((select count(*)::int from jsonb_array_elements(current_setting('t.all')::jsonb -> 'answers') a where a -> 3 = 'null'::jsonb and a -> 4 = 'null'::jsonb), 1, 'the waiting answer has no result');
select is((select jsonb_agg(jsonb_build_array(a -> 6, a -> 7) order by a::text) from jsonb_array_elements(current_setting('t.all')::jsonb -> 'answers') a where jsonb_array_length(a) > 6), '[[2, 0], [0, 1]]'::jsonb, 'an opened hint and a conversation with the tutor are told, each on its own answer');
select is((select count(*)::int from jsonb_array_elements(current_setting('t.all')::jsonb -> 'answers') a where jsonb_array_length(a) = 6), 2, 'and nothing on the rest');
select is((select t -> 1 from jsonb_array_elements(current_setting('t.all')::jsonb -> 'tasks') t where t ->> 0 = 'f2222222000040008000000000000001'), '[1, 0]'::jsonb, 'the task''s own topic comes first');
select is(current_setting('t.all')::jsonb -> 'topics', '["parts.ch.a", "parts.ch.b"]'::jsonb, 'topics by key, once each');

-- ══ As someone else, and signed out ═══════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"faaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok($$select public.session_solutions('f5555555-0000-4000-8000-00000000000d')$$, 'EX404', 'unknown_session', 'another student''s session is unknown');
select is(public.my_answers(), '{"tasks": [], "topics": [], "answers": [], "sessions": []}'::jsonb, 'and their answers aren''t here');
select is(public.running_sitting() -> 'sessions', '[]'::jsonb, 'nor their sitting');
select is(public.history_page(20, null, array['f5555555-0000-4000-8000-00000000000d']::uuid[]), '{"tasks": {}, "sessions": []}'::jsonb, 'nor a session asked for by its id');

select throws_ok($$select private.check_action_rate('faaaaaaa-0000-4000-8000-000000000002', 'solutions')$$, '42501', null, 'the counter itself is out of a student''s reach');
reset role;
select lives_ok($q$do $x$ begin for i in 1..60 loop perform private.check_action_rate('faaaaaaa-0000-4000-8000-000000000002', 'solutions'); end loop; begin perform private.check_action_rate('faaaaaaa-0000-4000-8000-000000000002', 'solutions'); raise exception 'not limited'; exception when sqlstate 'EX429' then null; end; end $x$$q$, 'at most 60 reads of solutions a minute');

select * from finish();
rollback;
