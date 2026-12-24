-- A training without chosen topics (migration 20261224100000_topic_spread): at most ceil(count * 0.3) tasks from one
-- topic, the weakest first; a narrow choice still gets its full count; a chosen topic is untouched.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(5);

-- One exam, twenty papers. Topic a has 60 tasks (a third through its concept), topics b to l five each.
insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('tsp', 'PP test', 'matura', 'basic', true, 92);
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do update set status = 'live';
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.topics (subject_id, parent_id, kind, key, slug, name, sort_order) select id, null, 'chapter', 'ts', 'ts', 'Rozdział', 97 from public.subjects where code = 'math';
insert into public.topics (subject_id, parent_id, kind, key, slug, name, sort_order)
select c.subject_id, c.id, 'topic', 'ts.' || t, 'ts-' || t, 'Temat ' || t, 1 from public.topics c cross join unnest(string_to_array('a b c d e f g h i j k l', ' ')) t where c.key = 'ts';
insert into public.topics (subject_id, parent_id, kind, key, slug, name, sort_order) select subject_id, id, 'concept', 'ts.a.x', 'ts-a-x', 'Pojęcie', 1 from public.topics where key = 'ts.a';
insert into public.papers (slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select 'ts-' || y, e.id, s.id, (select id from public.syllabus_versions where code = 'matura-2023'), y, 'main', 'exam', make_date(y, 5, 5), 180, true, true, 6, 'published'
from public.exams e cross join public.subjects s cross join generate_series(2071, 2090) y where e.code = 'tsp' and s.code = 'math';
insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select (select id from public.papers where slug = 'ts-' || (2071 + n % 20)), n::text, 'closed_single', 'Zadanie ' || n, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 115) n;
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by)
select t.id, tp.id, true, 'human' from public.tasks t join public.papers p on p.id = t.paper_id
join public.topics tp on tp.key = case when t.number::int <= 40 then 'ts.a' when t.number::int <= 60 then 'ts.a.x' else 'ts.' || substr('bcdefghijkl', 1 + (t.number::int - 61) / 5, 1) end where p.slug like 'ts-%';
insert into auth.users (id, email) values ('7a000000-0000-4000-8000-000000000001', 'ts@test.local');
insert into public.user_topic_mastery (user_id, topic_id, answered, correct, score) select '7a000000-0000-4000-8000-000000000001', id, 6, 1, 15 from public.topics where key = 'ts.a';

create temporary view main as
  select t.id, case when tp.key like 'ts.a%' then 'ts.a' else tp.key end as topic from public.tasks t join public.papers p on p.id = t.paper_id
  join public.task_topics tt on tt.task_id = t.id and tt.is_primary join public.topics tp on tp.id = tt.topic_id where p.slug like 'ts-%';
create function pg_temp.pick(p_count int, p_topics text[], p_exclude uuid[]) returns uuid[] language sql volatile as $$
  select private.pick_tasks('7a000000-0000-4000-8000-000000000001', (select id from public.subjects where code = 'math'), array['tsp'], p_topics, null, 'mixed', p_count, p_exclude) $$;
create function pg_temp.of_a(p uuid[]) returns int language sql as $$ select count(*)::int from unnest(p) x join main m on m.id = x where m.topic = 'ts.a' $$;

create temporary table drawn on commit drop as select pg_temp.pick(10, null, '{}') as ids from generate_series(1, 10);
select is((select array_agg(distinct cardinality(ids)) from drawn), array[10], 'ten asked, ten given');
select is((select array_agg(distinct pg_temp.of_a(ids)) from drawn), array[3], 'the weak topic leads with three, its concept counted with it');
select is((select max(c) from (select count(*) as c from (select row_number() over () as run, ids from drawn) d, unnest(d.ids) x join main m on m.id = x group by d.run, m.topic) q), 3::bigint, 'no topic takes more');
select is(pg_temp.of_a(pg_temp.pick(10, null, array(select id from main where topic <> 'ts.a'))), 10, 'only one topic left: still ten');
select is(pg_temp.of_a(pg_temp.pick(10, array['ts.a'], '{}')), 10, 'a chosen topic is not capped');

select * from finish();
rollback;
