-- Papers from the bank (R6).
--
-- - list_papers: the published papers a student can open, newest first, with what the
--   list shows (published tasks and their points), whether the paper can be sat as a
--   simulation (an exam paper, source_kind 'exam') and whether every task is published.
-- - start_session: a practice may take p_paper_id ("Arkusz jako trening"): the paper's
--   published tasks in order, no clock, any kind of paper.
-- Same shape as the other RPCs: the body in private (security definer, search_path ''),
-- a security invoker wrapper in public, EXECUTE for authenticated only.

create function private.list_papers(p_exam text default null, p_subject text default null)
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
  if p_exam is not null and p_exam not in ('e8', 'matura') then perform private.fail('EX422', 'invalid_exam'); end if;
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
        and (p_exam is null or e.kind = p_exam)
        and (p_subject is null or s.code = p_subject)
    ) listed
  ), '[]'::jsonb);
end;
$$;

create function public.list_papers(p_exam text default null, p_subject text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.list_papers(p_exam, p_subject);
$$;

revoke execute on function private.list_papers(text, text), public.list_papers(text, text) from public, anon;
grant execute on function private.list_papers(text, text), public.list_papers(text, text) to authenticated;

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
  f_exam text;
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
      f_exam := p_filters ->> 'exam';
      f_topics := case when p_filters ? 'topic_keys' then array(select jsonb_array_elements_text(p_filters -> 'topic_keys')) end;
      f_types := case when p_filters ? 'types' then array(select jsonb_array_elements_text(p_filters -> 'types')) end;
      f_difficulty := coalesce(p_filters ->> 'difficulty', 'mixed');
      f_count := coalesce((p_filters ->> 'count')::int, 10);
      f_exclude := case when p_filters ? 'exclude_ids' then array(select x::uuid from jsonb_array_elements_text(p_filters -> 'exclude_ids') x) else '{}' end;
    exception when others then
      perform private.fail('EX422', 'invalid_filters');
    end;
    if f_count not between 1 and 60
       or cardinality(f_exclude) > 200
       or cardinality(coalesce(f_topics, '{}')) > 50
       or f_difficulty not in ('easy', 'medium', 'hard', 'mixed')
       or exists (select 1 from unnest(coalesce(f_types, '{}')) x where x not in ('closed_single', 'closed_multi', 'true_false', 'match', 'numeric', 'open_short', 'open_long')) then
      perform private.fail('EX422', 'invalid_filters');
    end if;

    ids := private.pick_tasks(uid, subject, f_exam, f_topics, f_types, f_difficulty, f_count, f_exclude);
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
