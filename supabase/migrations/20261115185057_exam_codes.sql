-- Several exam codes (R7). In formuła 2023 every maturzysta also sits the basic (PP) paper, so a student on the
-- extended level practises and sits from mp and mr together; the basic level stays mp only.
--
-- - pick_tasks gets an overload taking a list of exam codes (p_exams); start_session calls it. The one-code
--   version is no longer called (dropping it needs a confirmed destructive migration, so it stays for now).
-- - start_session's filters take "exams": [codes] (at most 5) or, as before, "exam": code.
-- - list_papers' p_exam also takes an exam code ('mp', 'mr'), besides a kind ('e8', 'matura'): the basic level
--   asks for 'mp', the extended for 'matura' (PP and PR). Same signature, so no drop.

create function private.pick_tasks(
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
    continue when p_topics is null and r.group_id is not null and r.group_id = any (picked_groups);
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
    if not (p_topics is null and over_groups[i] is not null and over_groups[i] = any (picked_groups)) then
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

revoke execute on function private.pick_tasks(uuid, uuid, text[], text[], text[], text, int, uuid[]) from public, anon, authenticated;

create or replace function private.list_papers(p_exam text default null, p_subject text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_exam is not null and p_exam not in ('e8', 'matura', 'mp', 'mr') then perform private.fail('EX422', 'invalid_exam'); end if;
  if p_subject is not null and char_length(p_subject) > 32 then perform private.fail('EX422', 'invalid_subject'); end if;
  return coalesce((
    select jsonb_agg(item order by item ->> 'held_on' desc nulls last, item ->> 'slug')
    from (
      select jsonb_build_object(
        'id', p.id,
        'slug', p.slug,
        'exam', e.kind,
        'level', e.level,
        'subject', s.code,
        'year', p.year,
        'session', p.session,
        'held_on', p.held_on,
        'cke_code', p.cke_code,
        'minutes', p.minutes,
        'formula_sheet', p.formula_sheet,
        'calculator', p.calculator,
        'points_total', p.points_total,
        'source_kind', p.source_kind,
        'task_count', c.published,
        'points', c.points,
        'simulation', p.source_kind = 'exam',
        'complete', c.published = c.total
      ) as item
      from public.papers p
      join public.exams e on e.id = p.exam_id
      join public.subjects s on s.id = p.subject_id and s.status = 'live'
      cross join lateral (
        select count(*) filter (where t.status = 'published') as published,
               count(*) as total,
               coalesce(sum(t.max_points) filter (where t.status = 'published'), 0) as points
        from public.tasks t where t.paper_id = p.id
      ) c
      where p.status = 'published'
        and c.published > 0
        and (p_exam is null or e.kind = p_exam or e.code = p_exam)
        and (p_subject is null or s.code = p_subject)
    ) listed
  ), '[]'::jsonb);
end;
$$;

create or replace function private.start_session(
  p_kind public.session_kind,
  p_mode public.session_mode,
  p_subject text,
  p_task_ids uuid[] default null,
  p_paper_id uuid default null,
  p_filters jsonb default '{}'::jsonb,
  p_exam_profile_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  subject uuid;
  paper public.papers;
  ids uuid[];
  new_session uuid;
  deadline timestamptz;
  f_exams text[];
  f_topics text[];
  f_types text[];
  f_difficulty text;
  f_count int;
  f_exclude uuid[];
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'object' then perform private.fail('EX422', 'invalid_filters'); end if;
  if pg_column_size(p_filters) > 4096 then perform private.fail('EX413', 'filters_too_large'); end if;

  select id into subject from public.subjects where code = p_subject and status = 'live';
  if subject is null then perform private.fail('EX422', 'unknown_subject'); end if;

  if p_exam_profile_id is not null
     and not exists (select 1 from public.exam_profiles e where e.id = p_exam_profile_id and e.user_id = uid) then
    perform private.fail('EX403', 'not_own_exam_profile');
  end if;

  perform private.check_action_rate(uid, 'start_session');

  if p_kind = 'simulation' then
    if p_mode <> 'exam' or p_paper_id is null or p_task_ids is not null then perform private.fail('EX422', 'invalid_simulation'); end if;
    select * into paper from public.papers p where p.id = p_paper_id and p.status = 'published' and p.subject_id = subject;
    if paper.id is null then perform private.fail('EX404', 'unknown_paper'); end if;
    if paper.source_kind <> 'exam' then perform private.fail('EX422', 'not_an_exam_paper'); end if;
    -- A sitting is the whole paper, all its points and its real time: a task still in review keeps it training-only.
    if exists (select 1 from public.tasks t where t.paper_id = paper.id and t.status <> 'published') then perform private.fail('EX409', 'paper_incomplete'); end if;
    ids := array(
      select t.id from public.tasks t
      where t.paper_id = paper.id and t.status = 'published'
      order by private.task_number_order(t.number)
    );
    if cardinality(ids) = 0 then perform private.fail('EX404', 'empty_paper'); end if;
    deadline := now() + make_interval(mins => paper.minutes);

  elsif p_paper_id is not null then
    -- "Arkusz jako trening": the paper's published tasks in its own order, with no clock (any kind of paper).
    if p_mode = 'exam' or p_task_ids is not null then perform private.fail('EX422', 'invalid_mode'); end if;
    select * into paper from public.papers p where p.id = p_paper_id and p.status = 'published' and p.subject_id = subject;
    if paper.id is null then perform private.fail('EX404', 'unknown_paper'); end if;
    ids := array(
      select t.id from public.tasks t
      where t.paper_id = paper.id and t.status = 'published'
      order by private.task_number_order(t.number)
    );
    if cardinality(ids) = 0 then perform private.fail('EX404', 'empty_paper'); end if;
    if cardinality(ids) > 60 then perform private.fail('EX422', 'invalid_task_count'); end if;

  elsif p_task_ids is not null then
    if p_mode = 'exam' then perform private.fail('EX422', 'invalid_mode'); end if;
    if cardinality(p_task_ids) not between 1 and 60 then perform private.fail('EX422', 'invalid_task_count'); end if;
    if cardinality(p_task_ids) <> (select count(distinct x) from unnest(p_task_ids) x) then perform private.fail('EX422', 'duplicate_tasks'); end if;
    if exists (
      select 1 from unnest(p_task_ids) x
      where not exists (
        select 1 from public.tasks t join public.papers p on p.id = t.paper_id
        where t.id = x and t.status = 'published' and p.status = 'published' and p.subject_id = subject
      )
    ) then
      perform private.fail('EX404', 'unknown_task');
    end if;
    ids := p_task_ids;

  else
    -- Picking from the filters: {exam, topic_keys[], types[], difficulty, count ≤ 60, exclude_ids[] ≤ 200}.
    if p_mode = 'exam' then perform private.fail('EX422', 'invalid_mode'); end if;
    begin
      -- One exam code ("exam") or several ("exams": a matura extended student also sits the PP paper).
      f_exams := case when p_filters ? 'exams' then array(select jsonb_array_elements_text(p_filters -> 'exams')) when p_filters ? 'exam' then array[p_filters ->> 'exam'] end;
      f_topics := case when p_filters ? 'topic_keys' then array(select jsonb_array_elements_text(p_filters -> 'topic_keys')) end;
      f_types := case when p_filters ? 'types' then array(select jsonb_array_elements_text(p_filters -> 'types')) end;
      f_difficulty := coalesce(p_filters ->> 'difficulty', 'mixed');
      f_count := coalesce((p_filters ->> 'count')::int, 10);
      f_exclude := case when p_filters ? 'exclude_ids' then array(select x::uuid from jsonb_array_elements_text(p_filters -> 'exclude_ids') x) else '{}' end;
    exception when others then
      perform private.fail('EX422', 'invalid_filters');
    end;
    if f_count not between 1 and 60
       or cardinality(coalesce(f_exams, '{}')) > 5
       or exists (select 1 from unnest(coalesce(f_exams, '{}')) x where x is null or char_length(x) > 16)
       or cardinality(f_exclude) > 200
       or cardinality(coalesce(f_topics, '{}')) > 50
       or f_difficulty not in ('easy', 'medium', 'hard', 'mixed')
       or exists (select 1 from unnest(coalesce(f_types, '{}')) x where x not in ('closed_single', 'closed_multi', 'true_false', 'match', 'numeric', 'open_short', 'open_long')) then
      perform private.fail('EX422', 'invalid_filters');
    end if;

    ids := private.pick_tasks(uid, subject, f_exams, f_topics, f_types, f_difficulty, f_count, f_exclude);
    if cardinality(ids) = 0 then perform private.fail('EX404', 'no_tasks'); end if;
  end if;

  if exists (select 1 from unnest(ids) x where private.task_locked_by_simulation(uid, x, null)) then
    perform private.fail('EX409', 'task_in_simulation');
  end if;
  perform private.check_daily_tasks(uid, ids);

  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline)
  values (uid, p_exam_profile_id, p_kind, p_mode, subject, paper.id, p_filters, deadline)
  returning id into new_session;

  insert into public.session_tasks (session_id, task_id, position)
  select new_session, u.task_id, u.n from unnest(ids) with ordinality as u(task_id, n);

  return new_session;
end;
$$;
