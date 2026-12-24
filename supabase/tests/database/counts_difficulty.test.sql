-- The builder's counts at a difficulty (migration 20261125160000_counts_by_difficulty): topic_task_total equals what
-- start_session delivers, with and without topics, for every level; topic_task_counts follows the difficulty.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('cdx', 'Egzamin testowy liczników', 'matura', 'basic', true, 95) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

insert into public.topics (id, subject_id, parent_id, kind, key, slug, name, sort_order) values
  ('c3333333-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), null, 'chapter', 'cdx.ch', 'cdx-ch', 'Rozdział', 96),
  ('c3333333-0000-4000-8000-000000000002', (select id from public.subjects where code = 'math'), 'c3333333-0000-4000-8000-000000000001', 'topic', 'cdx.ch.t', 'cdx-t', 'Temat', 1);

insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('c1111111-0000-4000-8000-000000000001', 'cdx-1', (select id from public.exams where code = 'cdx'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2095, 'main', 'exam', '2095-05-05', 180, true, true, 20, 'published');

insert into public.task_groups (id, paper_id, label, intro_md, source_regions) values
  ('c4444444-0000-4000-8000-000000000001', 'c1111111-0000-4000-8000-000000000001', '1', 'Wspólny wstęp.', '[{"page":2,"x":0,"y":0,"w":10,"h":10}]');

-- A group of three easy tasks (1.1–1.3); ungrouped: one easy (2), two medium numeric (3, 4), one hard proof (5).
insert into public.tasks (id, paper_id, group_id, number, type, content_md, choices, max_points, source_page, source_regions, status) values
  ('c2222222-0000-4000-8000-000000000011', 'c1111111-0000-4000-8000-000000000001', 'c4444444-0000-4000-8000-000000000001', '1.1', 'closed_single', 'Kąt prosty', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('c2222222-0000-4000-8000-000000000012', 'c1111111-0000-4000-8000-000000000001', 'c4444444-0000-4000-8000-000000000001', '1.2', 'closed_single', 'Kąt ostry', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('c2222222-0000-4000-8000-000000000013', 'c1111111-0000-4000-8000-000000000001', 'c4444444-0000-4000-8000-000000000001', '1.3', 'closed_single', 'Kąt pełny', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('c2222222-0000-4000-8000-000000000020', 'c1111111-0000-4000-8000-000000000001', null, '2', 'closed_single', 'Kąt półpełny', '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('c2222222-0000-4000-8000-000000000030', 'c1111111-0000-4000-8000-000000000001', null, '3', 'numeric', 'Podaj liczbę trzy', null, 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('c2222222-0000-4000-8000-000000000040', 'c1111111-0000-4000-8000-000000000001', null, '4', 'numeric', 'Podaj liczbę cztery', null, 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'),
  ('c2222222-0000-4000-8000-000000000050', 'c1111111-0000-4000-8000-000000000001', null, '5', 'open_long', '**Wykaż, że liczba jest parzysta.**', null, 2, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published');

-- The topic: 1.1, 1.2 (group), 3 (medium) and 5 (hard).
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) values
  ('c2222222-0000-4000-8000-000000000011', 'c3333333-0000-4000-8000-000000000002', true, 'human'),
  ('c2222222-0000-4000-8000-000000000012', 'c3333333-0000-4000-8000-000000000002', true, 'human'),
  ('c2222222-0000-4000-8000-000000000030', 'c3333333-0000-4000-8000-000000000002', true, 'human'),
  ('c2222222-0000-4000-8000-000000000050', 'c3333333-0000-4000-8000-000000000002', true, 'human');

insert into auth.users (id, email) values ('cbbbbbbb-0000-4000-8000-000000000001', 'cdx-a@test.local');
update public.user_plans set plan = 'max' where user_id = 'cbbbbbbb-0000-4000-8000-000000000001';

select is((select string_agg(number || ':' || difficulty, ' ' order by number) from public.tasks where paper_id = 'c1111111-0000-4000-8000-000000000001'),
  '1.1:easy 1.2:easy 1.3:easy 2:easy 3:medium 4:medium 5:hard', 'fixtures: the levels the counts rely on');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cbbbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- How many tasks a practice at this difficulty (and topics) actually holds: start_session with room for all of them.
reset role;
create temporary table started (topics text, difficulty text, session_id uuid) on commit drop;
grant all on started to authenticated;
set local role authenticated;
insert into started
select tk, d, public.start_session('practice', 'learning', 'math', null, null,
  jsonb_build_object('exams', array['cdx'], 'difficulty', d, 'count', 20) || case when tk = 'topic' then jsonb_build_object('topic_keys', array['cdx.ch.t']) else '{}'::jsonb end)
from (values ('none'), ('topic')) t(tk) cross join (values ('mixed'), ('easy'), ('medium'), ('hard')) d(d);
create temporary view delivered as
  select s.topics, s.difficulty, (select count(*)::int from public.session_tasks st where st.session_id = s.session_id) as n from started s;

-- ══ topic_task_total = what start_session delivers ═══════════════════════

select is(public.topic_task_total(array['cdx'], 'math', '{}', 'mixed'), (select n from delivered where topics = 'none' and difficulty = 'mixed'), 'whole subject, mixed: the count is what a practice holds');
select is(public.topic_task_total(array['cdx'], 'math', '{}', 'easy'), (select n from delivered where topics = 'none' and difficulty = 'easy'), 'whole subject, easy');
select is(public.topic_task_total(array['cdx'], 'math', '{}', 'medium'), (select n from delivered where topics = 'none' and difficulty = 'medium'), 'whole subject, medium');
select is(public.topic_task_total(array['cdx'], 'math', '{}', 'hard'), (select n from delivered where topics = 'none' and difficulty = 'hard'), 'whole subject, hard');
select is(public.topic_task_total(array['cdx'], 'math', array['cdx.ch.t'], 'mixed'), (select n from delivered where topics = 'topic' and difficulty = 'mixed'), 'a topic, mixed');
select is(public.topic_task_total(array['cdx'], 'math', array['cdx.ch.t'], 'easy'), (select n from delivered where topics = 'topic' and difficulty = 'easy'), 'a topic, easy');
select is(public.topic_task_total(array['cdx'], 'math', array['cdx.ch.t'], 'medium'), (select n from delivered where topics = 'topic' and difficulty = 'medium'), 'a topic, medium');
select is(public.topic_task_total(array['cdx'], 'math', array['cdx.ch.t'], 'hard'), (select n from delivered where topics = 'topic' and difficulty = 'hard'), 'a topic, hard');
select is(public.topic_task_total(array['cdx'], 'math', '{}'), 5, 'without a difficulty: every level, a reading group once (1 + 4)');
select is(public.topic_task_total(array['cdx'], 'math', '{}', 'easy'), 2, 'easy: the group once and task 2');

-- ══ topic_task_counts follows the difficulty ═════════════════════════════

select is((select published from public.topic_task_counts('cdx', 'math') where topic_key = 'cdx.ch.t'), 4, 'counts: every level without a difficulty');
select is((select published from public.topic_task_counts('cdx', 'math', 'hard') where topic_key = 'cdx.ch.t'), 1, 'counts: only the hard task at "hard"');
select throws_ok($$ select public.topic_task_total(array['cdx'], 'math', '{}', 'brutal') $$, 'EX422', null, 'an unknown difficulty is refused');

select * from finish();
rollback;
