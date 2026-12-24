-- The newest two simulations (2026-11-25, the user's call): per exam (code, so PP and PR apart) and subject, only the
-- two newest complete exam papers are simulations. A newer import replaces the oldest by itself. Older papers stay
-- in the bank: listed and practised as a whole paper or task by task, and their past sittings keep their reports.
-- Nothing is deleted.

-- The papers that are simulations: published exam papers with every task published (at least one), the two newest
-- (held_on, then year, then slug) per exam code and subject.
create function private.simulation_paper_ids()
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select ranked.id
  from (
    select p.id, row_number() over (partition by p.exam_id, p.subject_id order by p.held_on desc nulls last, p.year desc, p.slug desc) as n
    from public.papers p
    where p.status = 'published'
      and p.source_kind = 'exam'
      and exists (select 1 from public.tasks t where t.paper_id = p.id)
      and not exists (select 1 from public.tasks t where t.paper_id = p.id and t.status <> 'published')
  ) ranked
  where ranked.n <= 2;
$$;

revoke execute on function private.simulation_paper_ids() from public, anon, authenticated;

-- list_papers: `simulation` is now "one of the two newest complete exam papers" (was: any exam paper); `complete` as before.
create or replace function private.list_papers(p_exam text default null, p_subject text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  sims uuid[] := array(select private.simulation_paper_ids());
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
        'simulation', p.id = any(sims),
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


-- start_session: a new simulation only of one of those papers (EX409 paper_not_simulation). Otherwise unchanged from
-- 20261120120000_practice_limits.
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
  lim record;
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
  select * into lim from private.plan_limits(private.user_plan(uid));

  -- Review mode is a verified review: exactly the student's own mistakes, given as task ids.
  if p_mode = 'review' and p_task_ids is null then perform private.fail('EX422', 'not_a_review_task'); end if;

  if p_kind = 'simulation' then
    if p_mode <> 'exam' or p_paper_id is null or p_task_ids is not null then perform private.fail('EX422', 'invalid_simulation'); end if;
    select * into paper from public.papers p where p.id = p_paper_id and p.status = 'published' and p.subject_id = subject;
    if paper.id is null then perform private.fail('EX404', 'unknown_paper'); end if;
    if paper.source_kind <> 'exam' then perform private.fail('EX422', 'not_an_exam_paper'); end if;
    -- A sitting is the whole paper, all its points and its real time: a task still in review keeps it training-only.
    if exists (select 1 from public.tasks t where t.paper_id = paper.id and t.status <> 'published') then perform private.fail('EX409', 'paper_incomplete'); end if;
    -- Only the newest two complete papers per exam and subject are simulations (private.simulation_paper_ids); an older one
    -- is still practised as a whole paper, and a sitting of it already under way carries on (it never comes back here).
    if not exists (select 1 from private.simulation_paper_ids() s where s = paper.id) then perform private.fail('EX409', 'paper_not_simulation'); end if;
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
    if p_mode = 'review' and exists (select 1 from unnest(p_task_ids) x where not private.is_verified_mistake(uid, x)) then
      perform private.fail('EX422', 'not_a_review_task');
    end if;
    if cardinality(p_task_ids) > lim.per_quiz then perform private.fail('EX422', 'quiz_too_long'); end if;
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
    if f_count > lim.per_quiz then perform private.fail('EX422', 'quiz_too_long'); end if;

    ids := private.pick_tasks(uid, subject, f_exams, f_topics, f_types, f_difficulty, f_count, f_exclude);
    if cardinality(ids) = 0 then perform private.fail('EX404', 'no_tasks'); end if;
  end if;

  if exists (select 1 from unnest(ids) x where private.task_locked_by_simulation(uid, x, null)) then
    perform private.fail('EX409', 'task_in_simulation');
  end if;
  -- A whole paper as a training is exempt from the per-quiz length only (above); simulations and reviews don't count.
  if private.session_counts(p_kind, p_mode) then
    perform private.check_practice_limits(uid, cardinality(ids), true);
  end if;

  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline)
  values (uid, p_exam_profile_id, p_kind, p_mode, subject, paper.id, p_filters, deadline)
  returning id into new_session;

  insert into public.session_tasks (session_id, task_id, position)
  select new_session, u.task_id, u.n from unnest(ids) with ordinality as u(task_id, n);

  return new_session;
end;
$$;

