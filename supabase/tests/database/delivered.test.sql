-- What counts toward "Zadania dziś": delivered tasks only (20261121113832_delivered_tasks; SCHEMA.md §6), one task
-- at a time since 20261209180000_deliver_per_task (get_session_task, review_mistakes).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(31);

-- What the app does before it shows a task: only an opened task can be answered (SEC2).
create function pg_temp.open_tasks(session uuid) returns void language plpgsql as $$ begin perform public.get_session_task(session, st.position) from public.session_tasks st where st.session_id = session order by st.position; end $$;

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('e1111111-0000-4000-8000-000000000001', 'delivered-a', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2090, 'main', 'probny', null, null, true, true, null, 'published');
insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select 'e1111111-0000-4000-8000-000000000001', g::text, 'closed_single', 'Zadanie ' || g, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 30) g;
select set_config('test.ids', (select string_agg(t.id::text, ',' order by private.task_number_order(t.number)) from public.tasks t where t.paper_id = 'e1111111-0000-4000-8000-000000000001'), true);

insert into auth.users (id, email) values
  ('eaaaaaaa-0000-4000-8000-000000000001', 'delivered-1@test.local'),
  ('eaaaaaaa-0000-4000-8000-000000000002', 'delivered-2@test.local'),
  ('eaaaaaaa-0000-4000-8000-000000000003', 'delivered-3@test.local');

-- ══ A start is counted when its tasks are delivered ══════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.s1', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[1:3])::text, true);
reset role;

select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000001')), '(0,0)', 'a start whose tasks were never fetched leaves the counts unchanged');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.get_session_tasks(current_setting('test.s1')::uuid), '[]'::jsonb, 'asking for a practice''s tasks all at once delivers none');
select pg_temp.open_tasks(current_setting('test.s1')::uuid);
select ok(jsonb_array_length(public.get_session_tasks(current_setting('test.s1')::uuid)) = 3, 'opened, the three tasks come back');
reset role;
select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000001')), '(1,3)', 'the fetch counts the quiz and its three questions');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select public.get_session_tasks(current_setting('test.s1')::uuid);
reset role;
select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000001')), '(1,3)', 'fetching again doesn''t count twice');
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s1')::uuid and delivered_at is null), 0, 'every returned row is marked delivered');

-- ══ An undelivered start: held 10 minutes in the check, then dropped ═════

-- A start 20 minutes ago that the student never got (its fetch failed).
insert into public.training_sessions (id, user_id, kind, mode, subject_id, status, started_at)
values ('ebbbbbbb-0000-4000-8000-000000000001', 'eaaaaaaa-0000-4000-8000-000000000001', 'practice', 'learning', (select id from public.subjects where code = 'math'), 'in_progress', now() - interval '20 minutes');
insert into public.session_tasks (session_id, task_id, position)
select 'ebbbbbbb-0000-4000-8000-000000000001', x.id, x.n from unnest((string_to_array(current_setting('test.ids'), ',')::uuid[])[4:6]) with ordinality as x(id, n);
select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000001')), '(1,3)', 'a failed fetch costs nothing');

-- A start just now, not fetched yet, holds its place in the limit check (so starts can't be stacked unfetched).
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.s2', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[7:8])::text, true);
reset role;
select is((select count(*)::int from public.training_sessions where id = 'ebbbbbbb-0000-4000-8000-000000000001'), 0, 'the next start deletes a start left undelivered for 10 minutes');
select is((select count(*)::int from public.training_sessions where id = current_setting('test.s2')::uuid), 1, 'and keeps its own');
select throws_ok($$ select private.check_practice_limits('eaaaaaaa-0000-4000-8000-000000000001', 96, false) $$, 'EX429', 'daily_question_limit', 'a start waiting for its fetch is held in the check: 3 delivered + 2 pending + 96 > 100');


-- ══ One task at a time (20261209180000_deliver_per_task) ═════════════════

-- Student 2 starts 20 and is shown the first, with the second fetched ahead.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('test.p1', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[1:20])::text, true);
select is((public.get_session_task(current_setting('test.p1')::uuid, 1) ->> 'position')::int, 1, 'the first task comes back on its own');
select public.get_session_task(current_setting('test.p1')::uuid, 2);
reset role;
select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000002')), '(1,2)', 'start 20, shown 1 with 1 ahead: the quiz and 2 questions count');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select public.get_session_task(current_setting('test.p1')::uuid, 1);
select public.get_session_task(current_setting('test.p1')::uuid, 2);
reset role;
select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000002')), '(1,2)', 'fetching them again doesn''t count twice');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select public.get_session_task(current_setting('test.p1')::uuid, 10);
reset role;
select is((select row(quizzes, questions)::text from private.practice_today('eaaaaaaa-0000-4000-8000-000000000002')), '(1,3)', 'a jump to 10 counts 10 only, never the tasks between');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select ok(not (public.get_session_task(current_setting('test.p1')::uuid, 1) ?| array['answer', 'solution', 'key']), 'no answer, key or solution before an attempt');
select throws_ok(format($$ select public.get_session_task('%s', 21) $$, current_setting('test.p1')), 'EX404', 'unknown_position', 'a position past the session''s length is refused');
select throws_ok(format($$ select public.get_session_task('%s', 0) $$, current_setting('test.p1')), 'EX404', 'unknown_position', 'position 0 is refused');
select throws_ok($$ select public.get_session_task('00000000-0000-4000-8000-000000000000', 1) $$, 'EX404', 'unknown_session', 'an unknown session is refused');
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok(format($$ select public.get_session_task('%s', 3) $$, current_setting('test.p1')), 'EX404', 'unknown_session', 'another student''s session is refused, as one that doesn''t exist');
reset role;
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.p1')::uuid and delivered_at is not null), 3, 'only what was shown or fetched ahead is delivered');

-- A started quiz with nothing fetched isn't a quiz yet.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('test.p2', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[21:22])::text, true);
reset role;
select is((select quizzes from private.practice_today('eaaaaaaa-0000-4000-8000-000000000002')), 1, 'a quiz opened with nothing shown isn''t counted');

-- After the session ends, a task never shown stays undelivered; one already shown still reads.
update public.training_sessions set status = 'completed', finished_at = now() where id = current_setting('test.p1')::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select public.get_session_task('%s', 15) $$, current_setting('test.p1')), 'EX410', 'session_finished', 'a finished session delivers nothing new');
select is((public.get_session_task(current_setting('test.p1')::uuid, 10) ->> 'position')::int, 10, 'a task already shown still reads after the end');
reset role;

-- ══ The limit at delivery (student 3, Free: 98 earlier today) ════════════

insert into public.training_sessions (id, user_id, kind, mode, subject_id, status, started_at)
values ('ebbbbbbb-0000-4000-8000-000000000003', 'eaaaaaaa-0000-4000-8000-000000000003', 'practice', 'learning', (select id from public.subjects where code = 'math'), 'completed', private.warsaw_day_start() + (now() - private.warsaw_day_start()) / 2);
insert into public.session_tasks (session_id, task_id, position, delivered_at)
select 'ebbbbbbb-0000-4000-8000-000000000003', x.id, x.n, now() from unnest((string_to_array(current_setting('test.ids'), ',')::uuid[])[1:30]) with ordinality as x(id, n);
insert into public.training_sessions (id, user_id, kind, mode, subject_id, status, started_at)
select ('ebbbbbbb-0000-4000-8000-0000000001' || lpad(k::text, 2, '0'))::uuid, 'eaaaaaaa-0000-4000-8000-000000000003', 'practice', 'learning', (select id from public.subjects where code = 'math'), 'completed', private.warsaw_day_start() + (now() - private.warsaw_day_start()) / 2 from generate_series(1, 2) k;
insert into public.session_tasks (session_id, task_id, position, delivered_at)
select ('ebbbbbbb-0000-4000-8000-0000000001' || lpad(k::text, 2, '0'))::uuid, x.id, x.n, now() from generate_series(1, 2) k, unnest((string_to_array(current_setting('test.ids'), ',')::uuid[])[1:30]) with ordinality as x(id, n);
insert into public.training_sessions (id, user_id, kind, mode, subject_id, status, started_at)
values ('ebbbbbbb-0000-4000-8000-000000000004', 'eaaaaaaa-0000-4000-8000-000000000003', 'practice', 'learning', (select id from public.subjects where code = 'math'), 'completed', private.warsaw_day_start() + (now() - private.warsaw_day_start()) / 2);
insert into public.session_tasks (session_id, task_id, position, delivered_at)
select 'ebbbbbbb-0000-4000-8000-000000000004', x.id, x.n, now() from unnest((string_to_array(current_setting('test.ids'), ',')::uuid[])[1:8]) with ordinality as x(id, n);
select is((select questions from private.practice_today('eaaaaaaa-0000-4000-8000-000000000003')), 98, 'student 3 holds 98 questions today');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[1:3]) $$, 'EX429', 'daily_question_limit', 'the start is checked against what is left: 98 + 3 > 100');
-- Quiz A (2 tasks), its first shown (99); then quiz B of 1 fits what is left (99 + 1), and is shown (100).
select set_config('test.p3', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[1:2])::text, true);
select public.get_session_task(current_setting('test.p3')::uuid, 1);
select set_config('test.p4', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.ids'), ',')::uuid[])[3:3])::text, true);
select public.get_session_task(current_setting('test.p4')::uuid, 1);
select throws_ok(format($$ select public.get_session_task('%s', 2) $$, current_setting('test.p3')), 'EX429', 'daily_question_limit', 'with two quizzes open, the 101st question is refused when it would be shown');
reset role;

-- ══ review_mistakes, and a review at the cap (student 3, now at 100) ═════

-- Task 25 answered wrong; task 26 wrong, then right.
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status, points, correct, created_at)
select 'eaaaaaaa-0000-4000-8000-000000000003', st.task_id, st.session_id, st.id, 1, '{"choice":"B"}', 'graded', 0, false, now() - interval '2 hours'
from public.session_tasks st where st.session_id = 'ebbbbbbb-0000-4000-8000-000000000003' and st.position in (25, 26);
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status, points, correct, created_at)
select 'eaaaaaaa-0000-4000-8000-000000000003', st.task_id, st.session_id, st.id, 2, '{"choice":"A"}', 'graded', 1, true, now() - interval '1 hour'
from public.session_tasks st where st.session_id = 'ebbbbbbb-0000-4000-8000-000000000003' and st.position = 26;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is(public.review_mistakes('math'), jsonb_build_array(jsonb_build_object('task_id', (string_to_array(current_setting('test.ids'), ',')::uuid[])[25], 'subject', 'math')), 'review_mistakes: only the task still wrong, with its subject');
select is(public.review_mistakes('polish'), '[]'::jsonb, 'review_mistakes: nothing in another subject');
select set_config('test.r1', public.start_session('practice', 'review', 'math', array[(string_to_array(current_setting('test.ids'), ',')::uuid[])[25]])::text, true);
select is((public.get_session_task(current_setting('test.r1')::uuid, 1) ->> 'position')::int, 1, 'a review of verified mistakes starts and is shown at the cap');
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.review_mistakes(), '[]'::jsonb, 'another student sees none of them');
reset role;
select is((select questions from private.practice_today('eaaaaaaa-0000-4000-8000-000000000003')), 100, 'the review counted nothing');

select * from finish();
rollback;
