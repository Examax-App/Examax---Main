-- Scrape ceiling and the duplicate race (docs/database/SCHEMA.md §5–§6).
--
-- - start_session takes at most 60 task ids (as picking does): EX422.
-- - At most 300 distinct new tasks served per student per Europe/Warsaw day,
--   counted on their sessions started today; tasks served before today don't
--   count. start_session and add_session_task refuse beyond it: EX429
--   daily_task_limit.
-- - assign_first_attempt takes a transaction advisory lock on (user,
--   canonical task), so two copies answered at once can't both be first.

-- ══ The daily cap ════════════════════════════════════════════════════════

create function private.check_daily_tasks(p_user uuid, p_new uuid[])
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  day_start timestamptz := date_trunc('day', now() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw';
  served int;
begin
  with today as (
    select st.task_id from public.session_tasks st join public.training_sessions s on s.id = st.session_id
    where s.user_id = p_user and s.started_at >= day_start
    union
    select x from unnest(p_new) x
  )
  select count(*) into served
  from today d
  where not exists (
    select 1 from public.session_tasks st join public.training_sessions s on s.id = st.session_id
    where s.user_id = p_user and s.started_at < day_start and st.task_id = d.task_id
  );
  if served > 300 then
    perform private.fail('EX429', 'daily_task_limit');
  end if;
end;
$$;

revoke execute on function private.check_daily_tasks(uuid, uuid[]) from public, anon, authenticated;

-- ══ start_session: ≤ 60 ids, the daily cap ═══════════════════════════════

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

  elsif p_task_ids is not null then
    if p_mode = 'exam' or p_paper_id is not null then perform private.fail('EX422', 'invalid_mode'); end if;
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
    if p_mode = 'exam' or p_paper_id is not null then perform private.fail('EX422', 'invalid_mode'); end if;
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

    -- (a) must match, published, canonical, not simulation-locked;
    -- (b) not had yet first; (c) weakest topics first when no topic is chosen;
    -- (d) difficulty: a requested level only; "mixed" spreads across the
    --     levels, tasks without a CKE figure after them; (e) newer papers; (f) random.
    ids := array(
      with locked as (
        select st.task_id from public.training_sessions s join public.session_tasks st on st.session_id = s.id
        where s.user_id = uid and s.kind = 'simulation' and s.status = 'in_progress' and s.deadline > now()
      ),
      had as (
        select distinct coalesce(xt.duplicate_of, xt.id) as task_id
        from public.attempts a join public.tasks xt on xt.id = a.task_id
        where a.user_id = uid and a.is_first
      ),
      candidates as (
        select t.id, t.difficulty, p.year,
          (h.task_id is not null) as had_it,
          case when f_topics is null then (
            select min(m.score) from public.task_topics tt
            join public.topics tp on tp.id = tt.topic_id
            join public.user_topic_mastery m on m.user_id = uid and m.topic_id = case when tp.kind = 'concept' then tp.parent_id else tp.id end
            where tt.task_id = t.id
          ) end as weakness
        from public.tasks t
        join public.papers p on p.id = t.paper_id
        join public.exams e on e.id = p.exam_id
        left join had h on h.task_id = t.id
        where t.status = 'published' and p.status = 'published' and p.subject_id = subject
          and t.duplicate_of is null
          and (f_exam is null or e.code = f_exam)
          and (f_types is null or t.type::text = any (f_types))
          and (f_difficulty = 'mixed' or t.difficulty = f_difficulty)
          and not (t.id = any (f_exclude))
          and t.id not in (select l.task_id from locked l)
          and (f_topics is null or exists (
            select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
            where tt.task_id = t.id and exists (select 1 from unnest(f_topics) k where tp.key = k or tp.key like k || '.%')
          ))
      ),
      ranked as (
        select c.*, random() as tie,
          row_number() over (partition by c.had_it, c.difficulty order by coalesce(c.weakness, 101), c.year desc, random()) as spread
        from candidates c
      )
      select r.id from ranked r
      order by r.had_it, coalesce(r.weakness, 101), (r.difficulty is null), r.spread, r.year desc, r.tie
      limit f_count
    );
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

-- ══ add_session_task: the daily cap ══════════════════════════════════════

create or replace function private.add_session_task(p_session_id uuid, p_after_position int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.training_sessions;
  base uuid;
  pick uuid;
  added uuid;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  select * into s from public.training_sessions where id = p_session_id for update;
  if s.id is null then perform private.fail('EX404', 'unknown_session'); end if;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;
  if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
  if s.kind = 'simulation' then perform private.fail('EX405', 'not_in_simulation'); end if;

  select task_id into base from public.session_tasks where session_id = s.id and position = p_after_position;
  if base is null then perform private.fail('EX404', 'unknown_position'); end if;

  with base_tags as (
    select tp.id, tp.kind, case when tp.kind = 'concept' then tp.parent_id else tp.id end as topic_level
    from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
    where tt.task_id = base and tp.kind in ('topic', 'concept')
  ),
  candidates as (
    select t.id, p.year, t.number,
      min(case
        when tp.kind = 'concept' and tp.id in (select b.id from base_tags b where b.kind = 'concept') then 0
        when (case when tp.kind = 'concept' then tp.parent_id else tp.id end) in (select b.topic_level from base_tags b) then 1
      end) as rank
    from public.tasks t
    join public.papers p on p.id = t.paper_id
    join public.task_topics tt on tt.task_id = t.id
    join public.topics tp on tp.id = tt.topic_id
    where t.status = 'published' and p.status = 'published' and p.subject_id = s.subject_id
      and t.duplicate_of is null
      and t.id <> base
      and not exists (select 1 from public.session_tasks x where x.session_id = s.id and x.task_id = t.id)
      and not private.task_locked_by_simulation(uid, t.id, s.id)
    group by t.id, p.year, t.number
  )
  select c.id into pick
  from candidates c
  where c.rank is not null
  order by c.rank, c.year desc, private.task_number_order(c.number)
  limit 1;

  if pick is null then
    return null;
  end if;
  perform private.check_daily_tasks(uid, array[pick]);

  update public.session_tasks set position = position + 1 where session_id = s.id and position > p_after_position;
  insert into public.session_tasks (session_id, task_id, position) values (s.id, pick, p_after_position + 1) returning id into added;
  return added;
end;
$$;

-- ══ assign_first_attempt: one first attempt per canonical task, even in a race ══

create or replace function private.assign_first_attempt(p_attempt uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  a public.attempts;
  canonical uuid;
begin
  select * into a from public.attempts where id = p_attempt;
  select coalesce(t.duplicate_of, t.id) into canonical from public.tasks t where t.id = a.task_id;
  -- Two copies of one task answered at the same moment (two sessions) wait for each other here.
  perform pg_advisory_xact_lock(hashtext(a.user_id::text || ':' || canonical::text));
  if exists (
    select 1 from public.attempts x join public.tasks xt on xt.id = x.task_id
    where x.user_id = a.user_id and x.is_first and coalesce(xt.duplicate_of, xt.id) = canonical
  ) then
    return false;
  end if;
  begin
    update public.attempts set is_first = true where id = p_attempt;
  exception when unique_violation then
    return false;
  end;
  return true;
end;
$$;
