-- Difficulty as effort, and fewer repeats (docs/database/SCHEMA.md §3, §5;
-- migration 20261115093024_effort_and_repeats).
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(38);

-- ══ The default level ════════════════════════════════════════════════════

select is(private.default_difficulty('closed_single', 1, 'math', '**Dokończ zdanie.** Kąt ma miarę $40\degree$. Kąt przyległy ma miarę'), 'easy', 'maths: a closed task with one mental step is easy');
select is(private.default_difficulty('closed_single', 1, 'math', '**Dokończ zdanie.** Liczba $(\sqrt{32} - \sqrt{2})^2$ jest równa'), 'medium', 'maths: a closed task with a calculation is medium');
select is(private.default_difficulty('numeric', 1, 'math', 'Podaj wynik.'), 'medium', 'maths: a numeric answer is medium');
select is(private.default_difficulty('open_long', 2, 'math', '**Rozwiąż nierówność** $$3(2x^2 + 1) < 11x$$ **Zapisz obliczenia.**'), 'medium', 'maths: a 2-point open task with a short stem is medium');
select is(private.default_difficulty('open_long', 2, 'math', '**Wykaż, że dla każdej nieparzystej liczby naturalnej $n$ liczba $3n^2 + 2n + 7$ jest podzielna przez 4.**'), 'hard', 'maths: a proof is hard');
select is(private.default_difficulty('open_short', 3, 'math', 'Uzupełnij.'), 'hard', 'maths: an open task of 3 points is hard');
select is(private.default_difficulty('open_long', 2, 'math', repeat('Zarząd firmy wydzielił z budżetu kwotę na projekty. ', 6) || '**Oblicz. Zapisz obliczenia.**'), 'hard', 'maths: a word problem to model is hard');
select is(private.default_difficulty('true_false', 2, 'polish', '**Oceń prawdziwość stwierdzeń.**'), 'easy', 'Polish: a closed reading item is easy');
select is(private.default_difficulty('open_short', 1, 'polish', '**Który bohater <i>Lalki</i> został opisany we fragmencie?**'), 'easy', 'Polish: naming a fact is easy');
select is(private.default_difficulty('open_short', 1, 'polish', '**Wyjaśnij, czym różnią się cyfrowe nośniki od papieru.**'), 'medium', 'Polish: an explanation is medium');
select is(private.default_difficulty('open_long', 4, 'polish', '**Napisz notatkę syntetyzującą.**'), 'hard', 'Polish: written texts are hard');
select is(private.default_difficulty('open_short', 1, 'english', 'I''m free today so ________ if you want.'), 'medium', 'English: a transformation or gap fill is medium');
select is(private.default_difficulty('open_long', 12, 'english', '**Napisz e-mail.**'), 'hard', 'English: an e-mail is hard');

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('effx', 'Egzamin testowy', 'matura', 'basic', true, 90) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('e3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'effx.ch', 'effx-ch', 'Rozdział', 97),
  ('e3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'e3333333-0000-4000-8000-000000000001', 'topic', 'effx.ch.t', 'effx-t', 'Temat', 1);

-- Three papers: A (newest), B, C.
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select ('e1111111-0000-4000-8000-00000000000' || n)::uuid, 'effx-' || n, (select id from public.exams where code = 'effx'), (select id from public.subjects where code = 'math'),
  (select id from public.syllabus_versions where code = 'matura-2023'), 2091 - n, 'main', 'exam', make_date(2091 - n, 5, 5), 180, true, true, 50, 'published'
from generate_series(1, 3) n;

insert into public.task_groups (id, paper_id, label, intro_md, source_regions) values
  ('e4444444-0000-4000-8000-000000000001', 'e1111111-0000-4000-8000-000000000002', '1', 'Wspólny wstęp.', '[{"page":2,"x":0,"y":0,"w":10,"h":10}]');

-- A: four easy closed (1–4), one medium closed (6), one hard proof (7), three numeric (8–10, medium).
-- B: two easy closed in one group (1.1, 1.2). C: one easy closed (1).
insert into public.tasks (id, paper_id, group_id, number, type, content_md, choices, max_points, facility, source_page, source_regions, status) values
  ('e2222222-0000-4000-8000-0000000000a1', 'e1111111-0000-4000-8000-000000000001', null, '1', 'closed_single', 'Kąt prosty', '[{"key":"A","md":"1"}]', 1, 0.20, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a2', 'e1111111-0000-4000-8000-000000000001', null, '2', 'closed_single', 'Kąt ostry', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a3', 'e1111111-0000-4000-8000-000000000001', null, '3', 'closed_single', 'Kąt pełny', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a4', 'e1111111-0000-4000-8000-000000000001', null, '4', 'closed_single', 'Kąt półpełny', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a6', 'e1111111-0000-4000-8000-000000000001', null, '6', 'closed_single', 'Liczba $\sqrt{8}$ jest równa', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a7', 'e1111111-0000-4000-8000-000000000001', null, '7', 'open_long', '**Wykaż, że liczba jest parzysta.**', null, 2, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a8', 'e1111111-0000-4000-8000-000000000001', null, '8', 'numeric', 'Podaj liczbę osiem', null, 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000a9', 'e1111111-0000-4000-8000-000000000001', null, '9', 'numeric', 'Podaj liczbę dziewięć', null, 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000aa', 'e1111111-0000-4000-8000-000000000001', null, '10', 'numeric', 'Podaj liczbę dziesięć', null, 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000b1', 'e1111111-0000-4000-8000-000000000002', 'e4444444-0000-4000-8000-000000000001', '1.1', 'closed_single', 'Pierwsze z grupy', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000b2', 'e1111111-0000-4000-8000-000000000002', 'e4444444-0000-4000-8000-000000000001', '1.2', 'closed_single', 'Drugie z grupy', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('e2222222-0000-4000-8000-0000000000c1', 'e1111111-0000-4000-8000-000000000003', null, '1', 'closed_single', 'Jedyne na C', '[{"key":"A","md":"1"}]', 1, null, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');

insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values
  ('e2222222-0000-4000-8000-0000000000a1', 'e3333333-0000-4000-8000-000000000002', true, 'human'),
  ('e2222222-0000-4000-8000-0000000000b1', 'e3333333-0000-4000-8000-000000000002', true, 'human'),
  ('e2222222-0000-4000-8000-0000000000b2', 'e3333333-0000-4000-8000-000000000002', true, 'human');

insert into auth.users (id, email) values
  ('eaaaaaaa-0000-4000-8000-000000000001', 'effx-a@test.local'),
  ('eaaaaaaa-0000-4000-8000-000000000002', 'effx-b@test.local'),
  ('eaaaaaaa-0000-4000-8000-000000000003', 'effx-c@test.local'),
  ('eaaaaaaa-0000-4000-8000-000000000004', 'effx-d@test.local');

-- ══ The column ═══════════════════════════════════════════════════════════

select is((select difficulty from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a1'), 'easy', 'facility no longer sets difficulty (0.20, still easy)');
select is((select facility from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a1'), 0.200::numeric(4, 3), 'facility stays stored');
select is((select difficulty from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a7'), 'hard', 'a proof is hard on insert');
select is((select count(*)::int from public.tasks where difficulty is null), 0, 'every task has a level');
select throws_ok($$ update public.tasks set difficulty = 'advanced', checks = '{"difficulty_basis":"x"}' where id = 'e2222222-0000-4000-8000-0000000000a1' $$, '23514', null, 'only easy, medium or hard');

update public.tasks set difficulty = 'hard', checks = '{"difficulty_basis":"test: long reading"}' where id = 'e2222222-0000-4000-8000-0000000000a2';
update public.tasks set content_md = 'Kąt ostry, poprawiony' where id = 'e2222222-0000-4000-8000-0000000000a2';
select is((select difficulty from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a2'), 'hard', 'an override with its reason survives an edit');
update public.tasks set checks = checks - 'difficulty_basis' where id = 'e2222222-0000-4000-8000-0000000000a2';
select is((select difficulty from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a2'), 'easy', 'removing the reason brings back the default');
update public.tasks set difficulty = 'hard' where id = 'e2222222-0000-4000-8000-0000000000a2';
select is((select difficulty from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a2'), 'easy', 'a level written without a reason is replaced by the default');
update public.tasks set content_md = 'Liczba $\sqrt{2}$ jest' where id = 'e2222222-0000-4000-8000-0000000000a3';
select is((select difficulty from public.tasks where id = 'e2222222-0000-4000-8000-0000000000a3'), 'medium', 'without a reason, an edited stem gets its new default');
update public.tasks set content_md = 'Kąt pełny' where id = 'e2222222-0000-4000-8000-0000000000a3';

-- The import writes as service_role: the trigger must still set the level (it calls a private function).
set local role service_role;
select lives_ok($$ insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values ('e1111111-0000-4000-8000-000000000003', '9', 'closed_single', 'Zapis importu', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'draft') $$, 'service_role (the import) can write a task; the trigger sets its level');
reset role;
select is((select difficulty from public.tasks where paper_id = 'e1111111-0000-4000-8000-000000000003' and number = '9'), 'easy', 'the level written under service_role is the default');

-- ══ Spread across papers and groups (student A), sheet order (student B) ═

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select set_config('test.s3', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["closed_single"],"count":3}')::text, true);
select set_config('test.s6', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["closed_single"],"count":6}')::text, true);
select set_config('test.st', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","topic_keys":["effx.ch.t"],"count":6}')::text, true);
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select set_config('test.so', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","count":12}')::text, true);
reset role;

select is((select count(distinct t.paper_id)::int from public.session_tasks st join public.tasks t on t.id = st.task_id where st.session_id = current_setting('test.s3')::uuid), 3,
  'at most ceil(3/3) = 1 task from one paper while other papers have candidates');
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.s6')::uuid), 6, 'the paper limit gives way when the other papers run out');
select is((select count(*)::int from public.session_tasks st join public.tasks t on t.id = st.task_id where st.session_id = current_setting('test.s6')::uuid and t.group_id = 'e4444444-0000-4000-8000-000000000001'), 1,
  'no two tasks from one group');
select ok(exists (select 1 from public.session_tasks where session_id = current_setting('test.s6')::uuid and task_id = 'e2222222-0000-4000-8000-0000000000c1'), 'the small paper is still in');
select is((select count(*)::int from public.session_tasks st join public.tasks t on t.id = st.task_id where st.session_id = current_setting('test.st')::uuid and t.group_id = 'e4444444-0000-4000-8000-000000000001'), 2,
  'a topic asked for allows a whole group');
select is(
  (select array_agg(st.task_id order by st.position) from public.session_tasks st where st.session_id = current_setting('test.so')::uuid),
  (select array_agg(st.task_id order by case t.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end, private.task_number_order(t.number), p.year desc)
   from public.session_tasks st join public.tasks t on t.id = st.task_id join public.papers p on p.id = t.paper_id where st.session_id = current_setting('test.so')::uuid),
  'the session is in sheet order: easy → medium → hard, then by number');
select is((select t.difficulty from public.session_tasks st join public.tasks t on t.id = st.task_id where st.session_id = current_setting('test.so')::uuid order by st.position desc limit 1), 'hard', 'the hard task comes last');

-- ══ Repeats (students C and D, numeric tasks A8–A10) ═════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('test.r1', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["numeric"],"count":1}')::text, true);
select set_config('test.r2', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["numeric"],"count":1}')::text, true);
reset role;
select set_config('test.x', (select task_id::text from public.session_tasks where session_id = current_setting('test.r1')::uuid), true);
select set_config('test.y', (select task_id::text from public.session_tasks where session_id = current_setting('test.r2')::uuid), true);
select isnt(current_setting('test.y'), current_setting('test.x'), 'a task shown recently is not picked while one never shown is left');

-- X is attempted (the attempt row itself).
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status)
select 'eaaaaaaa-0000-4000-8000-000000000003', st.task_id, st.session_id, st.id, 1, '{"value":1}', 'graded'
from public.session_tasks st where st.session_id = current_setting('test.r1')::uuid;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('test.r3', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["numeric"],"count":2}')::text, true);
select set_config('test.r4', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["numeric"],"count":3}')::text, true);
reset role;
select ok(not exists (select 1 from public.session_tasks where session_id = current_setting('test.r3')::uuid and task_id = current_setting('test.x')::uuid),
  'never shown, then shown but not attempted, come before attempted');
select ok(exists (select 1 from public.session_tasks where session_id = current_setting('test.r3')::uuid and task_id = current_setting('test.y')::uuid),
  'a task shown but not attempted comes before one attempted');
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.r4')::uuid), 3, 'attempted tasks still come when nothing else is left');

-- D saw A8 40 days ago and A9, A10 yesterday: A8 counts as never shown.
insert into public.training_sessions (id, user_id, kind, mode, subject_id, started_at) values
  ('edddddd1-0000-4000-8000-000000000001', 'eaaaaaaa-0000-4000-8000-000000000004', 'practice', 'learning', (select id from public.subjects where code = 'math'), now() - interval '40 days'),
  ('edddddd1-0000-4000-8000-000000000002', 'eaaaaaaa-0000-4000-8000-000000000004', 'practice', 'learning', (select id from public.subjects where code = 'math'), now() - interval '1 day');
insert into public.session_tasks (session_id, task_id, position) values
  ('edddddd1-0000-4000-8000-000000000001', 'e2222222-0000-4000-8000-0000000000a8', 1),
  ('edddddd1-0000-4000-8000-000000000002', 'e2222222-0000-4000-8000-0000000000a9', 1),
  ('edddddd1-0000-4000-8000-000000000002', 'e2222222-0000-4000-8000-0000000000aa', 2);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"eaaaaaaa-0000-4000-8000-000000000004","role":"authenticated"}', true);
select set_config('test.d1', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["numeric"],"count":1}')::text, true);
-- Fewer matches than asked: what there is, no error.
select set_config('test.few', public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","difficulty":"hard","count":10}')::text, true);
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exam":"effx","types":["match"],"count":5}') $$, 'EX404', 'no_tasks', 'no match at all is EX404');
reset role;
select is((select task_id from public.session_tasks where session_id = current_setting('test.d1')::uuid), 'e2222222-0000-4000-8000-0000000000a8'::uuid,
  'a showing older than 30 days counts as never shown');
select is((select count(*)::int from public.session_tasks where session_id = current_setting('test.few')::uuid), 1, 'fewer matches than asked returns what there is');

select * from finish();
rollback;
