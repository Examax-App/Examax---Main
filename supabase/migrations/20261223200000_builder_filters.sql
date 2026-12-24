-- The builder's settings reach the training (BUILDER, 23 Dec 2026). No new column: training_sessions.filters and
-- practice_templates.filters keep them, so they come back with the training on every device.
--
-- New optional keys in start_session's p_filters. Without them everything is as before, for old sessions too.
--   papers       paper slugs, at most 20                                   Pro
--   years        exam years, at most 12                                    Pro
--   shares       per cent per topic, in topic_keys' order, 100 together    Pro
--   split_order  "mixed" (topics take turns) or "sequence"                 Pro
--   order        "random" or "paper" (by the task's number); without it, from the easiest, as before
--   solved       "new_only": tasks the student has answered are left out; without it they only come last, as before
--   settings     what the screen follows, checked and kept, never used for the pick

-- The edits below look for lines of code, never for a comment: examax-dev's functions have none.

-- ══ 1. The picker and the counts take the same filters ════════════════════

do $migration$
declare
  fn text;
  edit record;
  body text;
begin
  foreach fn in array array[
    'private.pick_tasks(uuid, uuid, text[], text[], text[], text, integer, uuid[])',
    'private.topic_task_total(text[], text, text[], text)',
    'private.topic_task_kinds(text[], text, text[], text)']
  loop
    body := pg_get_functiondef(fn::regprocedure);
    for edit in
      select e.old, e.new from (values
        ('pick', 'p_exclude uuid[])', 'p_exclude uuid[], p_papers uuid[] DEFAULT NULL, p_years integer[] DEFAULT NULL, p_new_only boolean DEFAULT false)'),
        ('pick', $$        and not (t.id = any (p_exclude))$$, $$        and not (t.id = any (p_exclude))
        and (p_papers is null or p.id = any (p_papers))
        and (p_years is null or p.year = any (p_years))
        and not (p_new_only and att.task_id is not null)$$),
        -- One task per text holds for a pick over the whole subject: a chosen paper gives all of its tasks, as a topic does.
        ('pick', $$    continue when p_topics is null and r.group_id$$, $$    continue when p_topics is null and p_papers is null and r.group_id$$),
        ('pick', $$    if not (p_topics is null and over_groups[i]$$, $$    if not (p_topics is null and p_papers is null and over_groups[i]$$),
        ('total', 'p_difficulty text DEFAULT NULL::text)', 'p_difficulty text DEFAULT NULL::text, p_papers text[] DEFAULT NULL, p_years integer[] DEFAULT NULL, p_new_only boolean DEFAULT false, p_types text[] DEFAULT NULL)'),
        ('kinds', 'p_difficulty text DEFAULT NULL::text)', 'p_difficulty text DEFAULT NULL::text, p_papers text[] DEFAULT NULL, p_years integer[] DEFAULT NULL, p_new_only boolean DEFAULT false)'),
        ('total', $$      and (p_difficulty is null or p_difficulty = 'mixed' or t.difficulty::text = p_difficulty)$$,
         $$      and (p_difficulty is null or p_difficulty = 'mixed' or t.difficulty::text = p_difficulty)
      and (p_types is null or t.type::text = any (p_types))
      and (p_papers is null or p.slug = any (p_papers))
      and (p_years is null or p.year = any (p_years))
      and not (p_new_only and t.id in (select private.answered_tasks((select auth.uid()))))$$),
        ('kinds', $$        and (p_difficulty is null or p_difficulty = 'mixed' or t.difficulty::text = p_difficulty)$$,
         $$        and (p_difficulty is null or p_difficulty = 'mixed' or t.difficulty::text = p_difficulty)
        and (p_papers is null or p.slug = any (p_papers))
        and (p_years is null or p.year = any (p_years))
        and not (p_new_only and t.id in (select private.answered_tasks((select auth.uid()))))$$),
        ('topic_task', $$case when cardinality(coalesce(p_topic_keys, '{}')) = 0 then count(distinct$$, $$case when cardinality(coalesce(p_topic_keys, '{}')) = 0 and p_papers is null then count(distinct$$),
        -- The counts say no to what start_session says no to.
        ('topic_task', $$  return ($$, $$  if p_new_only is null or cardinality(p_papers) not between 1 and 20 or cardinality(p_years) not between 1 and 12
     or exists (select 1 from unnest(p_papers) x where x is null or char_length(x) > 80) then
    perform private.fail('EX422', 'invalid_filters');
  end if;
  return ($$),
        ('total', $$  return ($$, $$  if cardinality(p_types) not between 1 and 12 or exists (select 1 from unnest(p_types) x where x is null or char_length(x) > 40) then
    perform private.fail('EX422', 'invalid_filters');
  end if;
  return ($$)
      ) as e (part, old, new)
      where position(e.part in fn) > 0
    loop
      if (length(body) - length(replace(body, edit.old, ''))) / length(edit.old) <> 1 then
        raise exception '% is not as expected at: %', fn, left(edit.old, 60);
      end if;
      body := replace(body, edit.old, edit.new);
    end loop;
    -- Another list of arguments is another function: the old one goes, so no call can mean either.
    if fn like '%topic_task%' then execute 'drop function ' || replace(fn, 'private.', 'public.'); end if;
    execute 'drop function ' || fn;
    execute body;
  end loop;
end;
$migration$;

-- The tasks the student has answered, a repeated task under its first paper's id, as pick_tasks knows them.
create function private.answered_tasks(p_user uuid)
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select distinct coalesce(t.duplicate_of, t.id) from public.attempts a join public.tasks t on t.id = a.task_id where a.user_id = p_user;
$$;

create function public.topic_task_total(p_exams text[], p_subject text, p_topic_keys text[] default '{}', p_difficulty text default null,
  p_papers text[] default null, p_years int[] default null, p_new_only boolean default false, p_types text[] default null)
returns int
language sql
stable
security invoker
set search_path = ''
as $$ select private.topic_task_total(p_exams, p_subject, p_topic_keys, p_difficulty, p_papers, p_years, p_new_only, p_types) $$;

create function public.topic_task_kinds(p_exams text[], p_subject text, p_topic_keys text[] default '{}', p_difficulty text default null,
  p_papers text[] default null, p_years int[] default null, p_new_only boolean default false)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.topic_task_kinds(p_exams, p_subject, p_topic_keys, p_difficulty, p_papers, p_years, p_new_only) $$;

revoke all on function private.pick_tasks(uuid, uuid, text[], text[], text[], text, int, uuid[], uuid[], int[], boolean), private.answered_tasks(uuid)
  from public, anon, authenticated;
revoke all on function
  private.topic_task_total(text[], text, text[], text, text[], int[], boolean, text[]), public.topic_task_total(text[], text, text[], text, text[], int[], boolean, text[]),
  private.topic_task_kinds(text[], text, text[], text, text[], int[], boolean), public.topic_task_kinds(text[], text, text[], text, text[], int[], boolean)
  from public, anon;
grant execute on function
  private.topic_task_total(text[], text, text[], text, text[], int[], boolean, text[]), public.topic_task_total(text[], text, text[], text, text[], int[], boolean, text[]),
  private.topic_task_kinds(text[], text, text[], text, text[], int[], boolean), public.topic_task_kinds(text[], text, text[], text, text[], int[], boolean)
  to authenticated;

-- ══ 2. Order and shares ═══════════════════════════════════════════════════

-- The tasks of one text stay together, in their own order. "paper": by the main number (a text's first one), then the newer
-- paper, as a sheet runs; "random" shuffles the texts and the single tasks; anything else leaves the order alone.
create function private.order_tasks(p_ids uuid[], p_order text)
returns uuid[]
language sql
volatile
set search_path = ''
as $$
  with x as materialized (
    select u.id, u.n, coalesce(t.group_id, t.id) as unit, private.task_number_order(t.number) as number, p.year, p.slug
    from unnest(p_ids) with ordinality as u(id, n)
    join public.tasks t on t.id = u.id
    join public.papers p on p.id = t.paper_id
  ),
  units as materialized (select unit, min(number) as first, random() as shuffle from x group by unit)
  select coalesce(case
    when p_order = 'random' then array_agg(x.id order by units.shuffle, x.unit, x.number, x.n)
    when p_order = 'paper' then array_agg(x.id order by units.first[1], x.year desc, x.slug, units.first, x.unit, x.number, x.n)
    else array_agg(x.id order by x.n) end, '{}')
  from x join units on units.unit = x.unit;
$$;

-- Proporcje: each topic's part of the count (largest remainder), picked as a training on that topic alone would be. What a
-- topic can't fill goes to the others, the biggest share first, so the training is short only when all of them are.
create function private.pick_split(
  p_user uuid, p_subject uuid, p_exams text[], p_topics text[], p_types text[], p_difficulty text, p_count int, p_exclude uuid[],
  p_papers uuid[], p_years int[], p_new_only boolean, p_shares int[], p_split_order text, p_order text
)
returns uuid[]
language plpgsql
volatile
set search_path = ''
as $$
declare
  quota int[];
  picked uuid[] := '{}';
  topic_of int[] := '{}';
  got uuid[];
  i int;
begin
  select array_agg(q.base + (q.rank <= p_count - q.total)::int order by q.n) into quota
  from (
    select s.n, floor(s.share * p_count / 100.0)::int as base,
      sum(floor(s.share * p_count / 100.0)::int) over () as total,
      row_number() over (order by s.share * p_count / 100.0 - floor(s.share * p_count / 100.0) desc, s.share desc, s.n) as rank
    from unnest(p_shares) with ordinality as s(share, n)
  ) q;

  for i in 1 .. cardinality(p_topics) loop
    continue when quota[i] = 0;
    got := private.pick_tasks(p_user, p_subject, p_exams, array[p_topics[i]], p_types, p_difficulty, quota[i], p_exclude || picked, p_papers, p_years, p_new_only);
    picked := picked || got;
    topic_of := topic_of || array_fill(i, array[cardinality(got)]);
  end loop;
  for i in select s.n from unnest(p_shares) with ordinality as s(share, n) where s.share > 0 order by s.share desc, s.n loop
    exit when cardinality(picked) >= p_count;
    got := private.pick_tasks(p_user, p_subject, p_exams, array[p_topics[i]], p_types, p_difficulty, p_count - cardinality(picked), p_exclude || picked, p_papers, p_years, p_new_only);
    picked := picked || got;
    topic_of := topic_of || array_fill(i, array[cardinality(got)]);
  end loop;

  -- Inside a topic the chosen order (without one, from the easiest); then topic after topic, or the topics in turns. With a
  -- chosen order a text's tasks in one topic move as one: their place is the middle of what they take up.
  return array(
    select r.id from (
      select q.*, avg(q.place - 0.5) over (partition by q.topic, q.unit) / q.size as turn
      from (
        select o.id, x.topic, case when p_order is null then t.id else coalesce(t.group_id, t.id) end as unit,
          row_number() over (partition by x.topic order by o.n) as place, count(*) over (partition by x.topic) as size
        from unnest(private.order_tasks(
          array(select t.id from public.tasks t join public.papers p on p.id = t.paper_id where t.id = any (picked)
                order by case t.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end, private.task_number_order(t.number), p.year desc, p.slug), p_order)) with ordinality as o(id, n)
        join (select unnest(picked) as id, unnest(topic_of) as topic) x on x.id = o.id
        join public.tasks t on t.id = o.id
      ) q
    ) r
    order by case when p_split_order = 'sequence' then r.topic else r.turn end, r.topic, r.place
  );
end;
$$;

-- What the screen follows: only known names with known values.
create function private.valid_practice_settings(p_settings jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_settings) = 'object' and not exists (
    select 1 from jsonb_each(case when jsonb_typeof(p_settings) = 'object' then p_settings else '{}' end) s
    where not coalesce(case s.key
      when 'formulas' then s.value in ('"shown"', '"hidden"')
      when 'points' then s.value in ('"shown"', '"hidden"')
      when 'explain' then s.value in ('"steps"', '"short"', '"examples"', '"off"')
      when 'hints' then s.value in ('"3"', '"2"', '"1"', '"off"')
      when 'similar' then s.value in ('"on"', '"off"')
      when 'chat' then s.value in ('"during"', '"after"', '"off"')
    end, false));
$$;
revoke all on function private.order_tasks(uuid[], text), private.valid_practice_settings(jsonb),
  private.pick_split(uuid, uuid, text[], text[], text[], text, int, uuid[], uuid[], int[], boolean, int[], text, text)
  from public, anon, authenticated;

-- ══ 3. start_session ══════════════════════════════════════════════════════

do $migration$
declare
  body text := pg_get_functiondef('private.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid)'::regprocedure);
  edit record;
begin
  for edit in
    select * from (values
      ($$  start_id uuid;
begin$$, $$  start_id uuid;
  f_papers uuid[];
  f_years int[];
  f_shares int[];
  f_split text;
  f_order text;
  f_solved text;
begin$$),
      ($$  p_filters := p_filters - 'start_id' - 'ai';$$, $$  p_filters := p_filters - 'start_id' - 'ai';
  if p_filters ? 'settings' and not private.valid_practice_settings(p_filters -> 'settings') then perform private.fail('EX422', 'invalid_filters'); end if;$$),
      ($$      f_diagnostic := coalesce((p_filters ->> 'diagnostic')::boolean, false);$$, $$      f_diagnostic := coalesce((p_filters ->> 'diagnostic')::boolean, false);
      -- Papers by slug, those of this subject; one that isn't there matches nothing, so the training never widens.
      f_papers := case when p_filters ? 'papers' then array(select p.id from public.papers p where p.subject_id = subject and p.slug in (select jsonb_array_elements_text(p_filters -> 'papers'))) end;
      f_years := case when p_filters ? 'years' then array(select x::int from jsonb_array_elements_text(p_filters -> 'years') x) end;
      f_shares := case when p_filters ? 'shares' then array(select x::int from jsonb_array_elements_text(p_filters -> 'shares') with ordinality as u(x, n) order by n) end;
      f_split := p_filters ->> 'split_order';
      f_order := p_filters ->> 'order';
      f_solved := p_filters ->> 'solved';$$),
      ($$    if f_count > lim.per_quiz then$$, $$    if (p_filters ? 'papers' and jsonb_array_length(p_filters -> 'papers') not between 1 and 20)
       or (p_filters ? 'years' and (cardinality(f_years) not between 1 and 12 or array_position(f_years, null) is not null))
       or (p_filters ? 'shares' and (cardinality(f_shares) is distinct from cardinality(f_topics) or array_position(f_shares, null) is not null
         or exists (select 1 from unnest(f_shares) x where x not between 0 and 100) or (select sum(x) from unnest(f_shares) x) <> 100))
       or (p_filters ? 'split_order' and (f_shares is null or f_split is null or f_split not in ('mixed', 'sequence')))
       or (p_filters ? 'order' and (f_order is null or f_order not in ('random', 'paper')))
       or (p_filters ? 'solved' and f_solved is distinct from 'new_only')
       or (f_diagnostic and p_filters ?| array['papers', 'years', 'shares', 'order', 'solved']) then
      perform private.fail('EX422', 'invalid_filters');
    end if;
    -- "Arkusze CKE", "Lata egzaminów" and "Proporcje" are Pro.
    if p_filters ?| array['papers', 'years', 'shares'] and private.user_plan(uid) = 'free' then perform private.fail('EX403', 'filters_not_in_plan'); end if;
    if f_count > lim.per_quiz then$$),
      ($$      ids := private.pick_tasks(uid, subject, f_exams, f_topics, f_types, f_difficulty, f_count, f_exclude);$$, $$      if f_shares is not null then
        ids := private.pick_split(uid, subject, f_exams, f_topics, f_types, f_difficulty, f_count, f_exclude, f_papers, f_years, f_solved is not null, f_shares, f_split, f_order);
      else
        ids := private.pick_tasks(uid, subject, f_exams, f_topics, f_types, f_difficulty, f_count, f_exclude, f_papers, f_years, f_solved is not null);
        if f_order is not null then ids := private.order_tasks(ids, f_order); end if;
      end if;$$)
    ) as e (old, new)
  loop
    if (length(body) - length(replace(body, edit.old, ''))) / length(edit.old) <> 1 then
      raise exception 'private.start_session is not as expected at: %', left(edit.old, 60);
    end if;
    body := replace(body, edit.old, edit.new);
  end loop;
  execute body;
end;
$migration$;
