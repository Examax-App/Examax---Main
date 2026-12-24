-- The builder's settings in start_session (migration 20261223200000_builder_filters): papers, years, "Tylko nowe",
-- shares and order; the counts say what a start delivers; Free is refused the Pro ones.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(72);

-- ══ Fixtures ═════════════════════════════════════════════════════════════
-- Three exams (E8, matura basic and extended) in three subjects; three papers each (2091, 2092, 2093) of 12 tasks.
-- Topic a has tasks 1–9 of every paper, topic b 10–12: b runs short first.
insert into public.exams (code, name, kind, level, has_papers, sort_order) values
  ('bfe', 'E8 test', 'e8', null, true, 91), ('bfp', 'PP test', 'matura', 'basic', true, 92), ('bfr', 'PR test', 'matura', 'extended', true, 93);
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1), ('polish', 'Polski', 'live', 2), ('english', 'Angielski', 'live', 3) on conflict (code) do update set status = 'live';
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;

insert into public.topics (subject_id, parent_id, kind, key, slug, name, sort_order)
select s.id, null, 'chapter', 'bf.' || s.code, 'bf-' || s.code, 'Rozdział', 97 from public.subjects s where s.code in ('math', 'polish', 'english');
insert into public.topics (subject_id, parent_id, kind, key, slug, name, sort_order)
select c.subject_id, c.id, 'topic', c.key || '.' || t, c.slug || '-' || t, 'Temat ' || t, 1 from public.topics c cross join unnest(array['a', 'b']) t where c.key like 'bf.%' and c.kind = 'chapter';

insert into public.papers (slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select e.code || '-' || s.code || '-' || y, e.id, s.id, (select id from public.syllabus_versions where code = 'matura-2023'), y, 'main', 'exam', make_date(y, 5, 5), 180, true, true, 12, 'published'
from public.exams e cross join public.subjects s cross join generate_series(2091, 2093) y where e.code in ('bfe', 'bfp', 'bfr') and s.code in ('math', 'polish', 'english');
insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select p.id, n::text, 'closed_single', p.slug || ' zadanie ' || n, '[{"key":"A","md":"1"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'
from public.papers p cross join generate_series(1, 12) n where p.slug like 'bf%';
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by)
select t.id, tp.id, true, 'human' from public.tasks t join public.papers p on p.id = t.paper_id join public.subjects s on s.id = p.subject_id
join public.topics tp on tp.key = 'bf.' || s.code || '.' || case when t.number::int <= 9 then 'a' else 'b' end where p.slug like 'bf%';

insert into auth.users (id, email) values ('bfbbbbbb-0000-4000-8000-000000000001', 'bf-max@test.local'), ('bfbbbbbb-0000-4000-8000-000000000002', 'bf-free@test.local');
update public.user_plans set plan = 'max' where user_id = 'bfbbbbbb-0000-4000-8000-000000000001';

-- A student for each exam and subject: the app allows only so many starts a minute.
insert into auth.users (id, email) select ('bfcccccc-0000-4000-8000-00000000000' || n)::uuid, 'bf-' || n || '@test.local' from generate_series(1, 9) n;
update public.user_plans set plan = 'max' where user_id::text like 'bfcccccc%';
create temporary table wanted (exam text, subject text, what text, filters jsonb, papers text[], years int[], session_id uuid, counted int, student int) on commit drop;
grant all on wanted to authenticated;
insert into wanted (exam, subject, what, filters, papers, years, student)
select e, s, w.what, w.filters,
  case when w.what in ('paper', 'both') then array[e || '-' || s || '-2092', e || '-' || s || '-2093'] end,
  case when w.what in ('years', 'both') then array[2091, 2092] end, dense_rank() over (order by e, s)
from unnest(array['bfe', 'bfp', 'bfr']) e cross join unnest(array['math', 'polish', 'english']) s
cross join lateral (values
  ('paper', jsonb_build_object('papers', array[e || '-' || s || '-2092', e || '-' || s || '-2093'])),
  ('years', '{"years":[2091,2092]}'::jsonb),
  ('both', jsonb_build_object('papers', array[e || '-' || s || '-2092', e || '-' || s || '-2093'], 'years', array[2091, 2092]))) w(what, filters);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bfbbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $$
begin
  for n in 1 .. 9 loop
    perform set_config('request.jwt.claims', format('{"sub":"bfcccccc-0000-4000-8000-00000000000%s","role":"authenticated"}', n), true);
    update wanted set session_id = public.start_session('practice', 'learning', subject, null, null, filters || jsonb_build_object('exams', array[exam], 'count', 60, 'difficulty', 'mixed')),
      counted = public.topic_task_total(array[exam], subject, '{}', 'mixed', papers, years)
    where student = n;
  end loop;
end;
$$;
reset role;

-- ══ Papers and years ═════════════════════════════════════════════════════
create temporary view got as
  select w.*, (select count(*)::int from public.session_tasks st where st.session_id = w.session_id) as n from wanted w;
select is(n, counted, format('%s %s, %s: the count is what the start delivers', exam, subject, what)) from got order by exam, subject, what;
select results_eq($$ select distinct what, n from got order by 1 $$, $$ values ('both', 12), ('paper', 24), ('years', 24) $$, 'two papers, two years, and the one paper in both');
select is((select count(*)::int from wanted w join public.session_tasks st on st.session_id = w.session_id join public.tasks t on t.id = st.task_id join public.papers p on p.id = t.paper_id
  where not (p.slug = any (coalesce(w.papers, array[p.slug])) and p.year = any (coalesce(w.years, array[p.year::int])))), 0, 'no task from another paper or year');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bfbbbbbb-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((public.topic_task_kinds(array['bfe'], 'math', '{}', 'mixed', array['bfe-math-2092']) ->> 'choice')::int, 12, 'the kinds follow the paper');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":5,"papers":["bfe-polish-2092"]}') $$, 'EX404', null, 'another subject''s paper matches nothing, never everything');

-- ══ Shares ═══════════════════════════════════════════════════════════════
reset role;
create temporary view split as
  select st.session_id, st.position, tp.key, t.number::int as number from public.session_tasks st join public.tasks t on t.id = st.task_id join public.task_topics tt on tt.task_id = t.id join public.topics tp on tp.id = tt.topic_id;
create temporary table s (name text, id uuid) on commit drop; grant all on s to authenticated;
set local role authenticated;
insert into s select 'seq', public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":10,"topic_keys":["bf.math.a","bf.math.b"],"shares":[70,30],"split_order":"sequence"}');
insert into s select 'mix', public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":10,"topic_keys":["bf.math.a","bf.math.b"],"shares":[50,50],"split_order":"mixed","order":"paper"}');
insert into s select 'short', public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":20,"topic_keys":["bf.math.a","bf.math.b"],"shares":[20,80],"split_order":"sequence"}');
insert into s select 'round', public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":7,"topic_keys":["bf.math.a","bf.math.b"],"shares":[50,50]}');
insert into s select 'paper', public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":12,"papers":["bfe-math-2092"],"order":"paper"}');
reset role;
select is((select array_agg(right(key, 1) order by position) from split join s on s.id = session_id where name = 'seq'), array['a','a','a','a','a','a','a','b','b','b'], '70/30, topic after topic');
select is((select array_agg(right(key, 1) order by position) from split join s on s.id = session_id where name = 'mix'), array['a','b','a','b','a','b','a','b','a','b'], '50/50, in turns');
select is((select array_agg(count order by key) from (select key, count(*)::int from split join s on s.id = session_id where name = 'short' group by key) x), array[11, 9], 'b has 9 of its 16: a gives the other 7, 20 in all');
select is((select array_agg(count order by key) from (select key, count(*)::int from split join s on s.id = session_id where name = 'round' group by key) x), array[4, 3], '7 at 50/50 is 4 and 3');
select is((select array_agg(number order by position) from split join s on s.id = session_id where name = 'paper'), array[1,2,3,4,5,6,7,8,9,10,11,12], 'as in the sheet: by number');

-- ══ "Tylko nowe" ═════════════════════════════════════════════════════════
insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, status, points, correct)
select 'bfbbbbbb-0000-4000-8000-000000000001', st.task_id, st.session_id, st.id, 1, '{}', 'graded', 1, true from public.session_tasks st join s on s.id = st.session_id where s.name = 'paper';
set local role authenticated;
select is(public.topic_task_total(array['bfe'], 'math', '{}', 'mixed', null, null, true), 24, 'the twelve answered are not counted');
select is(public.topic_task_total(array['bfe'], 'math', '{}', 'mixed'), 36, 'by default they are');
select throws_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":5,"papers":["bfe-math-2092"],"solved":"new_only"}') $$, 'EX404', null, 'nothing new in that paper: the empty state');
select lives_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":5,"papers":["bfe-math-2092"]}') $$, 'without it they come back, as today');

-- ══ What is refused, and kept ════════════════════════════════════════════
select throws_ok(format($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":5,"topic_keys":["bf.math.a","bf.math.b"]}'::jsonb || %L) $$, x), 'EX422', null, 'refused: ' || x)
from unnest(array['{"shares":[70,20]}', '{"shares":[100]}', '{"split_order":"mixed"}', '{"order":"easy"}', '{"solved":"skip"}', '{"settings":{"hints":"9"}}', '{"settings":{"other":"on"}}']) x;
reset role;
select is((select filters -> 'shares' from public.training_sessions where id = (select id from s where name = 'seq')), '[70, 30]'::jsonb, 'the training keeps its settings');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bfbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
select throws_ok(format($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":5,"topic_keys":["bf.math.a","bf.math.b"]}'::jsonb || %L) $$, x), 'EX403', null, 'Free is refused: ' || x)
from unnest(array['{"years":[2091]}', '{"papers":["bfe-math-2092"]}', '{"shares":[70,30]}']) x;
select lives_ok($$ select public.start_session('practice', 'learning', 'math', null, null, '{"exams":["bfe"],"count":5,"order":"random","solved":"new_only","settings":{"formulas":"hidden","points":"shown","explain":"short","hints":"1","similar":"off","chat":"after"}}') $$, 'the rest is on every plan');


-- ══ Tasks that share one text ════════════════════════════════════════════
-- Per paper (2091, 2092): 1 and 2 alone; text A is 3.1, 3.2 (closed) and 3.3 (open); text B is 4, 5, 6 (as Polish numbers them).
reset role;
insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('bfg', 'Teksty', 'matura', 'basic', true, 94);
insert into public.papers (slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status)
select 'bfg-' || y, (select id from public.exams where code = 'bfg'), (select id from public.subjects where code = 'english'), (select id from public.syllabus_versions where code = 'matura-2023'), y, 'main', 'exam', make_date(y, 5, 5), 180, true, true, 12, 'published' from generate_series(2091, 2092) y;
insert into public.task_groups (paper_id, label, intro_md, source_regions) select p.id, l, 'Tekst ' || l, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]' from public.papers p cross join unnest(array['A', 'B']) l where p.slug like 'bfg-%';
insert into public.tasks (paper_id, group_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select p.id, (select g.id from public.task_groups g where g.paper_id = p.id and g.label = v.g), v.n, v.t::public.task_type, p.slug || ' z ' || v.n, case when v.t = 'closed_single' then '[{"key":"A","md":"1"}]'::jsonb end, 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published'
from public.papers p cross join (values ('1', null, 'closed_single'), ('2', null, 'closed_single'), ('3.1', 'A', 'closed_single'), ('3.2', 'A', 'closed_single'), ('3.3', 'A', 'open_long'), ('4', 'B', 'closed_single'), ('5', 'B', 'closed_single'), ('6', 'B', 'closed_single')) v(n, g, t) where p.slug like 'bfg-%';
-- Text B and task 1 are topic b, the rest topic a.
insert into public.task_topics (task_id, topic_id, is_primary, tagged_by) select t.id, tp.id, true, 'human' from public.tasks t join public.papers p on p.id = t.paper_id join public.topics tp on tp.key = 'bf.english.' || case when t.number in ('1', '4', '5', '6') then 'b' else 'a' end where p.slug like 'bfg-%';
create temporary view label as select t.id, right(p.year::text, 1) || ':' || t.number as l, t.group_id from public.tasks t join public.papers p on p.id = t.paper_id where p.slug like 'bfg-%';
insert into auth.users (id, email) values ('bfbbbbbb-0000-4000-8000-000000000003', 'bf-g@test.local');
update public.user_plans set plan = 'max' where user_id = 'bfbbbbbb-0000-4000-8000-000000000003';

create temporary table texts (what text, filters jsonb, topics text[], papers text[], years int[], types text[], wanted int, n int, counted int, kinds int) on commit drop;
grant all on texts to authenticated;
insert into texts (what, filters, topics, papers, years, types, wanted) values
  ('no filter', '{}', '{}', null, null, null, 8),
  ('one paper', '{"papers":["bfg-2092"]}', '{}', array['bfg-2092'], null, null, 8),
  ('two papers', '{"papers":["bfg-2092","bfg-2091"]}', '{}', array['bfg-2092', 'bfg-2091'], null, null, 16),
  ('one year', '{"years":[2092]}', '{}', null, array[2092], null, 4),
  ('paper and year', '{"papers":["bfg-2092"],"years":[2092]}', '{}', array['bfg-2092'], array[2092], null, 8),
  ('one topic', '{"topic_keys":["bf.english.b"]}', array['bf.english.b'], null, null, null, 8),
  ('two kinds in one text', '{"types":["closed_single","open_long"]}', '{}', null, null, array['closed_single', 'open_long'], 8),
  ('one kind', '{"types":["open_long"]}', '{}', null, null, array['open_long'], 2);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bfbbbbbb-0000-4000-8000-000000000003","role":"authenticated"}', true);
do $$
declare r record; started_id uuid;
begin
  for r in select * from texts loop
    started_id := public.start_session('practice', 'learning', 'english', null, null, r.filters || '{"exams":["bfg"],"count":60}');
    update texts set n = (select count(*) from public.session_tasks st where st.session_id = started_id),
      counted = public.topic_task_total(array['bfg'], 'english', r.topics, 'mixed', r.papers, r.years, false, r.types),
      kinds = (select sum(value::int) from jsonb_each_text(public.topic_task_kinds(array['bfg'], 'english', r.topics, 'mixed', r.papers, r.years))) where what = r.what;
  end loop;
end;
$$;
select is(array[n, counted], array[wanted, wanted], 'texts, ' || what || ': delivered and counted') from texts order by what;
select is((select kinds from texts where what = 'one paper'), 8, 'the kinds of a paper add up to all its tasks');
select throws_ok($$ select public.topic_task_total(array['bfg'], 'english', '{}', 'mixed', null, null, false, '{}') $$, 'EX422', null, 'an empty list of kinds is refused');

reset role;
create temporary table ord (what text, run int, l text[], g uuid[]) on commit drop;
create function pg_temp.keep(p_what text, p_run int, p_ids uuid[]) returns void language sql as $$
  insert into ord select p_what, p_run, array_agg(x.l order by u.n), array_agg(coalesce(x.group_id, x.id) order by u.n) from unnest(p_ids) with ordinality u(id, n) join label x on x.id = u.id $$;
-- How many times a text (or a single task) starts: more than its number of units means one was split.
create function pg_temp.starts(p uuid[]) returns int language sql as $$ select count(*)::int from generate_subscripts(p, 1) i where i = 1 or p[i] <> p[i - 1] $$;

select pg_temp.keep('paper', 1, private.order_tasks(array(select id from label order by random()), 'paper'));
select pg_temp.keep('random', n, private.order_tasks(array(select id from label order by random()), 'random')) from generate_series(1, 40) n;
select is((select l from ord where what = 'paper'), array['2:1','1:1','2:2','1:2','2:3.1','2:3.2','2:3.3','1:3.1','1:3.2','1:3.3','2:4','2:5','2:6','1:4','1:5','1:6'], 'as in the sheet: the newer paper''s text whole, then the older one''s');
select is((select array_agg(distinct pg_temp.starts(g)) from ord where what = 'random'), array[8], 'random, 40 times: no text is split');
select ok((select bool_and(array_position(l, '2:3.1') < array_position(l, '2:3.2') and array_position(l, '2:3.2') < array_position(l, '2:3.3') and array_position(l, '1:4') < array_position(l, '1:5')) from ord where what = 'random'), 'random: a text''s tasks keep their own order');
select ok((select count(distinct l) from ord where what = 'random') > 30, 'random: the texts do move');

create function pg_temp.split(p_split text, p_order text) returns uuid[] language sql volatile as $$
  select private.pick_split('bfbbbbbb-0000-4000-8000-000000000003', (select id from public.subjects where code = 'english'), array['bfg'], array['bf.english.a', 'bf.english.b'], null, 'mixed', 16, '{}', null, null, false, array[50, 50], p_split, p_order) $$;
select pg_temp.keep('mixed random', n, pg_temp.split('mixed', 'random')) from generate_series(1, 20) n;
select pg_temp.keep('sequence random', n, pg_temp.split('sequence', 'random')) from generate_series(1, 20) n;
select pg_temp.keep('mixed paper', 1, pg_temp.split('mixed', 'paper'));
select pg_temp.keep('mixed default', 1, pg_temp.split('mixed', null));
select is((select array_agg(distinct cardinality(l)) from ord where what like 'mixed%' or what like 'sequence%'), array[16], 'shares: all sixteen');
select is((select array_agg(distinct pg_temp.starts(g)) from ord where what = 'mixed random'), array[8], 'topics in turns, 20 times: a text in one topic is never split');
select is((select array_agg(distinct pg_temp.starts(g)) from ord where what = 'sequence random'), array[8], 'topic after topic: nor here');
select is((select pg_temp.starts(g) from ord where what = 'mixed paper'), 8, 'nor as in the sheet');
select ok((select bool_or(array_position(l, '2:1') between 2 and 15 or array_position(l, '1:1') between 2 and 15) from ord where what = 'mixed random'), 'and the topics still mix');
-- The default stays as today: from the easiest, whatever the text.
select is((select array_agg(d order by n) from (select t.difficulty::text as d, u.n from unnest(private.pick_tasks('bfbbbbbb-0000-4000-8000-000000000003', (select id from public.subjects where code = 'english'), array['bfg'], null, null, 'mixed', 60, '{}', array(select id from public.papers where slug = 'bfg-2092'))) with ordinality u(id, n) join public.tasks t on t.id = u.id) x),
  (select array_agg(t.difficulty::text order by case t.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end) from public.tasks t join public.papers p on p.id = t.paper_id where p.slug = 'bfg-2092'), 'the default is still from the easiest');

select * from finish();
rollback;
