-- Practice limits per plan (docs/database/SCHEMA.md §6; 20261120120000_practice_limits).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
-- now() is fixed for the whole transaction, so "earlier today" sessions are inserted at the middle
-- of today's Warsaw day so far (out of the 20-starts-a-minute window unless run in the first two
-- minutes after midnight).
begin;

create extension if not exists pgtap with schema extensions;

select plan(27);

-- What the app does before it shows a task: only an opened task can be answered (SEC2).
create function pg_temp.open_tasks(session uuid) returns void language plpgsql as $$ begin perform public.get_session_task(session, st.position) from public.session_tasks st where st.session_id = session order by st.position; end $$;

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('c3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'limits.ch', 'limits-ch', 'Rozdział', 97),
  ('c3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'c3333333-0000-4000-8000-000000000001', 'topic', 'limits.ch.t', 'limits-t', 'Temat', 1);

-- Paper A: a whole exam paper of 25 tasks. Paper B: 150 serial tasks, all on one topic.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('c1111111-0000-4000-8000-000000000001', 'limits-a', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2094, 'main', 'exam', '2094-05-05', 180, true, true, 25, 'published'),
  ('c1111111-0000-4000-8000-000000000002', 'limits-b', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2093, 'main', 'probny', null, null, true, true, null, 'published');
insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select 'c1111111-0000-4000-8000-000000000001', g::text, 'closed_single', 'Arkusz A ' || g, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 25) g;
insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select 'c1111111-0000-4000-8000-000000000002', g::text, 'closed_single', 'Seria B ' || g, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 150) g;
insert into public.task_solutions (task_id, answer) select t.id, '{"choice":"A"}' from public.tasks t where t.paper_id in ('c1111111-0000-4000-8000-000000000001', 'c1111111-0000-4000-8000-000000000002');
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) select t.id, 'c3333333-0000-4000-8000-000000000002', true, 'human' from public.tasks t where t.paper_id = 'c1111111-0000-4000-8000-000000000002';
select set_config('test.b', (select string_agg(t.id::text, ',' order by private.task_number_order(t.number)) from public.tasks t where t.paper_id = 'c1111111-0000-4000-8000-000000000002'), true);
select set_config('test.earlier', (private.warsaw_day_start() + (now() - private.warsaw_day_start()) / 2)::text, true);
select set_config('test.yesterday', (private.warsaw_day_start() - interval '1 hour')::text, true);
select set_config('test.midnight', private.warsaw_next_midnight()::text, true);

insert into auth.users (id, email) values
  ('caaaaaaa-0000-4000-8000-000000000001', 'limits-1@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000002', 'limits-2@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000003', 'limits-3@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000004', 'limits-4@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000005', 'limits-5@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000006', 'limits-6@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000007', 'limits-7@test.local'),
  ('caaaaaaa-0000-4000-8000-000000000008', 'limits-8@test.local');
update public.user_plans set plan = 'pro' where user_id = 'caaaaaaa-0000-4000-8000-000000000007';

-- A session of earlier today (or yesterday) with the first n tasks of paper B from task offset k.
create function pg_temp.seed_session(p_user uuid, p_kind public.session_kind, p_mode public.session_mode, p_at timestamptz, p_from int, p_n int)
returns uuid language plpgsql as $$
declare sid uuid;
begin
  insert into public.training_sessions (user_id, kind, mode, subject_id, paper_id, deadline, status, started_at)
  values (p_user, p_kind, p_mode, (select id from public.subjects where code = 'math'),
          case when p_kind = 'simulation' then 'c1111111-0000-4000-8000-000000000001'::uuid end,
          case when p_kind = 'simulation' then p_at + interval '3 hours' end,
          case when p_kind = 'simulation' then 'completed'::public.session_status else 'in_progress'::public.session_status end, p_at)
  returning id into sid;
  -- Delivered when started: the earlier sessions were fetched (20261121113832_delivered_tasks).
  insert into public.session_tasks (session_id, task_id, position, delivered_at)
  select sid, x.id, x.n, p_at from unnest((string_to_array(current_setting('test.b'), ',')::uuid[])[p_from : p_from + p_n - 1]) with ordinality as x(id, n);
  return sid;
end $$;

-- The error DETAIL of a refused call.
create function pg_temp.detail_of(p_sql text) returns text language plpgsql as $$
declare d text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return d;
end $$;
grant execute on function pg_temp.detail_of(text) to authenticated;

-- ══ The numbers and the day ══════════════════════════════════════════════

select is((select row(per_quiz, quizzes_daily, questions_daily)::text from private.plan_limits('free')), '(20,15,100)', 'Free: 20 per quiz, 15 quizzes and 100 questions a day');
select is((select row(per_quiz, quizzes_daily, questions_daily)::text from private.plan_limits('pro')), '(40,30,300)', 'Pro: 40 per quiz, 30 quizzes and 300 questions a day');
select is((select row(per_quiz, quizzes_daily, questions_daily)::text from private.plan_limits('max')), '(60,50,600)', 'Max: 60 per quiz, 50 quizzes and 600 questions a day');
delete from public.user_plans where user_id = 'caaaaaaa-0000-4000-8000-000000000006';
select is(private.user_plan('caaaaaaa-0000-4000-8000-000000000006'), 'free'::public.plan_tier, 'no plan row is Free');
select ok(
  private.warsaw_next_midnight() > now() and private.warsaw_next_midnight() <= now() + interval '1 day'
  and (private.warsaw_next_midnight() at time zone 'Europe/Warsaw')::time = '00:00'
  and private.warsaw_next_midnight() - private.warsaw_day_start() between interval '23 hours' and interval '25 hours',
  'the day runs from Warsaw midnight to the next');

-- Earlier today for student 2: 14 counting quizzes; plus simulations and reviews that don't count.
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000002', 'practice', 'learning', current_setting('test.earlier')::timestamptz, k, 1) from generate_series(1, 14) k;
-- Fixtures, so with triggers off: a Free student would be refused a second sitting since E1's simulation limit.
set local session_replication_role = replica;
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000002', 'simulation', 'exam', current_setting('test.earlier')::timestamptz, 1, 1) from generate_series(1, 3);
set local session_replication_role = origin;
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000002', 'practice', 'review', current_setting('test.earlier')::timestamptz, 20, 1) from generate_series(1, 3);
-- Student 3: 99 questions earlier today in one counting quiz.
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000003', 'practice', 'test', current_setting('test.earlier')::timestamptz, 1, 99);
-- Student 4: one wrong and one right answer yesterday, then 100 questions today.
select set_config('test.s4', pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000004', 'practice', 'learning', current_setting('test.yesterday')::timestamptz, 140, 2)::text, true);
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status, points, correct, created_at)
select 'caaaaaaa-0000-4000-8000-000000000004', st.task_id, st.session_id, st.id, 1, '{"choice":"B"}', 'graded', case when st.position = 2 then 1 else 0 end, st.position = 2, current_setting('test.yesterday')::timestamptz
from public.session_tasks st where st.session_id = current_setting('test.s4')::uuid;
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000004', 'practice', 'learning', current_setting('test.earlier')::timestamptz, 1, 100);
-- Student 8: one wrong answer yesterday, then 99 questions today.
select set_config('test.s8y', pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000008', 'practice', 'learning', current_setting('test.yesterday')::timestamptz, 140, 1)::text, true);
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status, points, correct, created_at)
select 'caaaaaaa-0000-4000-8000-000000000008', st.task_id, st.session_id, st.id, 1, '{"choice":"B"}', 'graded', 0, false, current_setting('test.yesterday')::timestamptz
from public.session_tasks st where st.session_id = current_setting('test.s8y')::uuid;
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000008', 'practice', 'learning', current_setting('test.earlier')::timestamptz, 1, 99);
-- Student 5: 100 questions in simulations today. Student 6: 100 questions and 15 quizzes yesterday.
set local session_replication_role = replica;
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000005', 'simulation', 'exam', current_setting('test.earlier')::timestamptz, (k - 1) * 25 + 1, 25) from generate_series(1, 4) k;
set local session_replication_role = origin;
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000006', 'practice', 'learning', current_setting('test.yesterday')::timestamptz, 1, 100);
select pg_temp.seed_session('caaaaaaa-0000-4000-8000-000000000006', 'practice', 'learning', current_setting('test.yesterday')::timestamptz, k, 1) from generate_series(101, 114) k;

set local role authenticated;

-- ══ Per quiz (student 1, Free; student 7, Pro) ═══════════════════════════

select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[1:21]) $$, 'EX422', 'quiz_too_long', 'Free: 21 tasks in one quiz is refused');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"count":21}'::jsonb) $$, 'EX422', 'quiz_too_long', 'Free: a pick of 21 is refused');
select lives_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[1:20]) $$, 'Free: 20 tasks go through');
select lives_ok($$ select public.start_session('practice', 'test', 'math', null, 'c1111111-0000-4000-8000-000000000001') $$, 'a whole paper (25 tasks) as a training skips the per-quiz length');
select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000007","role":"authenticated"}', true);
select lives_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[1:40]) $$, 'Pro: 40 tasks go through');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[41:81]) $$, 'EX422', 'quiz_too_long', 'Pro: 41 tasks is refused');

-- ══ Quizzes a day (student 2, Free) ══════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[30:30]) $$, 'the 15th Free quiz goes through (today''s simulations and reviews not counted)');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[31:31]) $$, 'EX429', 'daily_quiz_limit', 'the 16th Free quiz is refused');

-- ══ Questions a day (student 3, Free) ════════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('test.s3', public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[1:1])::text, true);
select isnt(current_setting('test.s3'), '', 'the 100th Free question goes through (a repeat counts too)');
select throws_ok(format($$ select public.add_session_task('%s', 1) $$, current_setting('test.s3')), 'EX429', 'daily_question_limit', 'the 101st through "Daj inny przykład" is refused');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[120:120]) $$, 'EX429', 'daily_question_limit', 'the 101st Free question is refused');
select is((pg_temp.detail_of($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[120:120]) $$)::jsonb ->> 'resets_at')::timestamptz, current_setting('test.midnight')::timestamptz, 'the refusal carries resets_at, the next Warsaw midnight');
select lives_ok($$ select public.start_session('simulation', 'exam', 'math', null, 'c1111111-0000-4000-8000-000000000001') $$, 'a simulation still starts at the daily cap');

-- ══ Reviews (student 4, Free, at the cap) ════════════════════════════════

select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$ select public.start_session('practice', 'review', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[140:140]) $$, 'a review of a verified mistake goes through at the cap and doesn''t count');
select throws_ok($$ select public.start_session('practice', 'review', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[140:141]) $$, 'EX422', 'not_a_review_task', 'a review with a task answered right is refused');
select throws_ok($$ select public.start_session('practice', 'review', 'math', null, null, '{"count":5}'::jsonb) $$, 'EX422', 'not_a_review_task', 'a review without task ids is refused');

-- ══ "Daj inny przykład" in a review (student 8, Free) ════════════════════

select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000008","role":"authenticated"}', true);
select set_config('test.s8', public.start_session('practice', 'review', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[140:140])::text, true);
select isnt(public.add_session_task(current_setting('test.s8')::uuid, 1), null, 'a task added in a review goes through at 99 (the review start itself did not count)');
-- The app opens the added task: that delivers it.
select pg_temp.open_tasks(current_setting('test.s8')::uuid);
reset role;
select lives_ok($$ select private.check_practice_limits('caaaaaaa-0000-4000-8000-000000000008', 0, false) $$, 'with the add, today holds 100 questions: the 99 earlier and the added task');
select throws_ok($$ select private.check_practice_limits('caaaaaaa-0000-4000-8000-000000000008', 1, false) $$, 'EX429', 'daily_question_limit', 'a task added in a review counts toward questions per day');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000008","role":"authenticated"}', true);
select throws_ok(format($$ select public.add_session_task('%s', 1) $$, current_setting('test.s8')), 'EX429', 'daily_question_limit', 'the 101st Free question added in a review is refused (the 99 earlier plus the first add count; the review start does not)');

-- ══ What doesn't count (students 5 and 6, Free) ══════════════════════════

select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000005","role":"authenticated"}', true);
select lives_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[1:20]) $$, 'questions in today''s simulations don''t count');
select set_config('request.jwt.claims', '{"sub":"caaaaaaa-0000-4000-8000-000000000006","role":"authenticated"}', true);
select lives_ok($$ select public.start_session('practice', 'learning', 'math', (string_to_array(current_setting('test.b'), ',')::uuid[])[1:20]) $$, 'sessions started yesterday don''t count');

reset role;
select * from finish();
rollback;
