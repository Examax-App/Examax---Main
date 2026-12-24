-- One task per group, fixed (R7). picked_groups holds a NULL for every ungrouped task picked, so
-- "group = any (picked_groups)" was NULL rather than false once one was picked, and the fill-up after the
-- per-paper cap dropped every grouped task waiting there: a Polish or English pick came back short.

create or replace function private.pick_tasks(
  p_user uuid,
  p_subject uuid,
  p_exams text[],
  p_topics text[],
  p_types text[],
  p_difficulty text,
  p_count int,
  p_exclude uuid[]
)
returns uuid[]
language plpgsql
volatile
set search_path = ''
as $$
declare
  cap int := ceil(p_count / 3.0)::int;
  picked uuid[] := '{}';
  picked_papers uuid[] := '{}';
  picked_groups uuid[] := '{}';
  over_ids uuid[] := '{}';
  over_papers uuid[] := '{}';
  over_groups uuid[] := '{}';
  r record;
  i int;
begin
  -- Ranked: (1) never shown, then shown in the last 30 days but not attempted, then attempted, each
  -- oldest first; (2) weakest topics first when no topic is chosen; (3) "mixed" spreads across the
  -- levels; (4) newer papers; (5) random.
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
        ) end as weakness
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
        and t.id not in (select l.task_id from locked l)
        and (p_topics is null or exists (
          select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
          where tt.task_id = t.id and exists (select 1 from unnest(p_topics) k where tp.key = k or tp.key like k || '.%')
        ))
    )
    select c.id, c.paper_id, c.group_id
    from (
      select c.*, random() as tie,
        row_number() over (partition by c.tier, c.difficulty order by coalesce(c.weakness, 101), c.year desc, random()) as spread
      from candidates c
    ) c
    order by c.tier, c.last_at nulls first, coalesce(c.weakness, 101), c.spread, c.year desc, c.tie
  loop
    exit when cardinality(picked) >= p_count;
    -- One task per group, unless the student asked for topics.
    continue when p_topics is null and r.group_id is not null and coalesce(r.group_id = any (picked_groups), false);
    -- At most ceil(count/3) from one paper; the rest wait in case other papers run out.
    if (select count(*) from unnest(picked_papers) x where x = r.paper_id) >= cap then
      over_ids := over_ids || r.id;
      over_papers := over_papers || r.paper_id;
      over_groups := over_groups || r.group_id;
      continue;
    end if;
    picked := picked || r.id;
    picked_papers := picked_papers || r.paper_id;
    picked_groups := picked_groups || r.group_id;
  end loop;

  -- Other papers ran out: fill from the waiting ones, in rank order.
  i := 1;
  while cardinality(picked) < p_count and i <= cardinality(over_ids) loop
    -- coalesce: picked_groups holds a NULL for each ungrouped pick, and "x = any" over it is NULL, not false.
    if not (p_topics is null and over_groups[i] is not null and coalesce(over_groups[i] = any (picked_groups), false)) then
      picked := picked || over_ids[i];
      picked_groups := picked_groups || over_groups[i];
    end if;
    i := i + 1;
  end loop;

  -- Sheet order: easy → medium → hard, then the task's number, then the newer paper.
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

