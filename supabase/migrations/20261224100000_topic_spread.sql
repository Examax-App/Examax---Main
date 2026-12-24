-- A training without chosen topics took its tasks by the weakest topic alone, so one weak topic filled most of it (6 of
-- 10 from one topic, 24 Dec 2026). Now at most ceil(count * 0.3) come from one topic, counted by the task's main one, the
-- weakest still first; more only when nothing else is left. Chosen topics and shares (private.pick_split) are unchanged.

CREATE OR REPLACE FUNCTION private.pick_tasks(p_user uuid, p_subject uuid, p_exams text[], p_topics text[], p_types text[], p_difficulty text, p_count integer, p_exclude uuid[], p_papers uuid[] DEFAULT NULL::uuid[], p_years integer[] DEFAULT NULL::integer[], p_new_only boolean DEFAULT false)
 RETURNS uuid[]
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  cap int := ceil(p_count / 3.0)::int;
  -- Without chosen topics no topic takes more than this, so one weak topic leads the training but never fills it.
  topic_cap int := ceil(p_count * 0.3)::int;
  picked uuid[] := '{}';
  picked_papers uuid[] := '{}';
  picked_groups uuid[] := '{}';
  picked_topics uuid[] := '{}';
  over_ids uuid[] := '{}';
  over_papers uuid[] := '{}';
  over_groups uuid[] := '{}';
  over_topics uuid[] := '{}';
  r record;
  i int;
  taken boolean[];
begin
  for r in
    with locked as (
      select st.task_id from public.training_sessions s join public.session_tasks st on st.session_id = s.id
      where s.user_id = p_user and s.kind = 'simulation' and s.status = 'in_progress' and s.deadline > now()
    ),
    attempted as (
      select coalesce(xt.duplicate_of, xt.id) as task_id, max(a.created_at) as last_at
      from public.attempts a join public.tasks xt on xt.id = a.task_id
      where a.user_id = p_user
      group by 1
    ),
    shown as (
      select coalesce(xt.duplicate_of, xt.id) as task_id, max(s.started_at) as last_at
      from public.training_sessions s
      join public.session_tasks st on st.session_id = s.id
      join public.tasks xt on xt.id = st.task_id
      where s.user_id = p_user and s.started_at > now() - interval '30 days'
      group by 1
    ),
    candidates as (
      select t.id, t.paper_id, t.group_id, t.difficulty, p.year,
        case when att.task_id is not null then 2 when shw.task_id is not null then 1 else 0 end as tier,
        coalesce(att.last_at, shw.last_at) as last_at,
        case when p_topics is null then (
          select min(m.score) from public.task_topics tt
          join public.topics tp on tp.id = tt.topic_id
          join public.user_topic_mastery m on m.user_id = p_user and m.topic_id = case when tp.kind = 'concept' then tp.parent_id else tp.id end
          where tt.task_id = t.id
        ) end as weakness,
        -- The task's one main topic (task_topics_one_primary_key), a concept counted under its topic.
        (select coalesce(case when tp.kind = 'concept' then tp.parent_id end, tp.id) from public.task_topics tt
          join public.topics tp on tp.id = tt.topic_id where tt.task_id = t.id and tt.is_primary) as main_topic
      from public.tasks t
      join public.papers p on p.id = t.paper_id
      join public.exams e on e.id = p.exam_id
      left join attempted att on att.task_id = t.id
      left join shown shw on shw.task_id = t.id
      where t.status = 'published' and p.status = 'published' and p.subject_id = p_subject
        and t.duplicate_of is null
        and (p_exams is null or e.code = any (p_exams))
        and (p_types is null or t.type::text = any (p_types))
        and (p_difficulty = 'mixed' or t.difficulty = p_difficulty)
        and not (t.id = any (p_exclude))
        and (p_papers is null or p.id = any (p_papers))
        and (p_years is null or p.year = any (p_years))
        and not (p_new_only and att.task_id is not null)
        and t.id not in (select l.task_id from locked l)
        and (p_topics is null or exists (
          select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
          where tt.task_id = t.id and exists (select 1 from unnest(p_topics) k where tp.key = k or tp.key like k || '.%')
        ))
    )
    select c.id, c.paper_id, c.group_id, c.main_topic
    from (
      select c.*, random() as tie,
        row_number() over (partition by c.tier, c.difficulty order by coalesce(c.weakness, 101), c.year desc, random()) as spread
      from candidates c
    ) c
    order by c.tier, c.last_at nulls first, coalesce(c.weakness, 101), c.spread, c.year desc, c.tie
  loop
    exit when cardinality(picked) >= p_count;
    continue when p_topics is null and p_papers is null and r.group_id is not null and coalesce(r.group_id = any (picked_groups), false);
    if (select count(*) from unnest(picked_papers) x where x = r.paper_id) >= cap
      or (p_topics is null and (select count(*) from unnest(picked_topics) x where x = r.main_topic) >= topic_cap) then
      over_ids := over_ids || r.id;
      over_papers := over_papers || r.paper_id;
      over_groups := over_groups || r.group_id;
      over_topics := over_topics || r.main_topic;
      continue;
    end if;
    picked := picked || r.id;
    picked_papers := picked_papers || r.paper_id;
    picked_groups := picked_groups || r.group_id;
    picked_topics := picked_topics || r.main_topic;
  end loop;

  -- Short of the count: first what only the paper's cap held back, then the rest, so a narrow choice is still full.
  taken := array_fill(false, array[cardinality(over_ids)]);
  for pass in 1 .. 2 loop
    i := 1;
    while cardinality(picked) < p_count and i <= cardinality(over_ids) loop
      -- coalesce: picked_groups holds a NULL for each ungrouped pick, and "x = any" over it is NULL, not false.
      if not taken[i]
        and not (p_topics is null and p_papers is null and over_groups[i] is not null and coalesce(over_groups[i] = any (picked_groups), false))
        and (pass = 2 or p_topics is not null or (select count(*) from unnest(picked_topics) x where x = over_topics[i]) < topic_cap) then
        picked := picked || over_ids[i];
        picked_groups := picked_groups || over_groups[i];
        picked_topics := picked_topics || over_topics[i];
        taken[i] := true;
      end if;
      i := i + 1;
    end loop;
  end loop;

  return array(
    select t.id
    from unnest(picked) x
    join public.tasks t on t.id = x
    join public.papers p on p.id = t.paper_id
    order by case t.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end,
      private.task_number_order(t.number), p.year desc, p.slug
  );
end;
$$;
