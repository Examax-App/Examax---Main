-- Practice limits per plan (docs/database/SCHEMA.md §6), replacing the flat
-- 300 new tasks a day (bank_limits).
--
-- | Plan | Questions per quiz | Quizzes per day | Questions per day |
-- | Free | 20                 | 15              | 100               |
-- | Pro  | 40                 | 30              | 300               |
-- | Max  | 60                 | 50              | 600               |
--
-- - The day is Europe/Warsaw; both daily refusals carry the next midnight.
-- - A session counts when its kind is practice, diagnostic or roadmap and its
--   mode is neither exam nor review. Review mode starts only with task ids
--   that are each a verified mistake, so a review never counts; simulations
--   never count.
-- - A whole paper as a training skips only the per-quiz length.
-- - add_session_task counts one more question, in any session but a
--   simulation (a review included): its row is marked `added` and always counts.
-- - Unchanged: 20 starts a minute / 200 a day, 30 answers a minute, ≤ 60 ids.

-- ══ A task added to a session ("Daj inny przykład") ═════════════════════

alter table public.session_tasks add column added boolean not null default false;
comment on column public.session_tasks.added is 'Added by add_session_task: always counts toward questions per day, in a review too.';

-- ══ The numbers ══════════════════════════════════════════════════════════

create function private.plan_limits(p_plan public.plan_tier)
returns table (per_quiz int, quizzes_daily int, questions_daily int)
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'max' then 60 when 'pro' then 40 else 20 end,
         case p_plan when 'max' then 50 when 'pro' then 30 else 15 end,
         case p_plan when 'max' then 600 when 'pro' then 300 else 100 end;
$$;

-- The student's plan; no row is Free.
create function private.user_plan(p_user uuid)
returns public.plan_tier
language sql
stable
set search_path = ''
as $$
  select coalesce((select up.plan from public.user_plans up where up.user_id = p_user), 'free'::public.plan_tier);
$$;

-- ══ The Warsaw day ═══════════════════════════════════════════════════════

create function private.warsaw_day_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('day', now() at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw';
$$;

create function private.warsaw_next_midnight()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (date_trunc('day', now() at time zone 'Europe/Warsaw') + interval '1 day') at time zone 'Europe/Warsaw';
$$;

-- ══ What counts ══════════════════════════════════════════════════════════

create function private.session_counts(p_kind public.session_kind, p_mode public.session_mode)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_kind in ('practice', 'diagnostic', 'roadmap') and p_mode not in ('exam', 'review');
$$;

-- A task the student got wrong: their latest graded attempt on its canonical task (any copy) is not correct.
create function private.is_verified_mistake(p_user uuid, p_task uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select a.correct = false
    from public.attempts a
    join public.tasks t on t.id = a.task_id
    where a.user_id = p_user
      and a.status = 'graded'
      and coalesce(t.duplicate_of, t.id) = (select coalesce(x.duplicate_of, x.id) from public.tasks x where x.id = p_task)
    order by a.created_at desc, a.try_number desc
    limit 1
  ), false);
$$;

-- ══ The refusal with its reset time ══════════════════════════════════════

create function private.fail_limit(p_message text)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  raise exception using errcode = 'EX429', message = p_message,
    detail = jsonb_build_object('resets_at', private.warsaw_next_midnight())::text;
end;
$$;

-- p_questions more questions today, and a new quiz when p_new_quiz.
create function private.check_practice_limits(p_user uuid, p_questions int, p_new_quiz boolean)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  lim record;
  day_start timestamptz := private.warsaw_day_start();
  quizzes int;
  questions int;
begin
  select * into lim from private.plan_limits(private.user_plan(p_user));
  if p_new_quiz then
    select count(*) into quizzes from public.training_sessions s
    where s.user_id = p_user and s.started_at >= day_start and private.session_counts(s.kind, s.mode);
    if quizzes + 1 > lim.quizzes_daily then perform private.fail_limit('daily_quiz_limit'); end if;
  end if;
  -- Every row of today's counting sessions, plus every task added today in any session but a simulation.
  select count(*) into questions
  from public.session_tasks st join public.training_sessions s on s.id = st.session_id
  where s.user_id = p_user
    and ((private.session_counts(s.kind, s.mode) and s.started_at >= day_start)
         or (st.added and s.mode <> 'exam' and st.created_at >= day_start));
  if questions + p_questions > lim.questions_daily then perform private.fail_limit('daily_question_limit'); end if;
end;
$$;

revoke execute on function private.plan_limits(public.plan_tier) from public, anon, authenticated;
revoke execute on function private.user_plan(uuid) from public, anon, authenticated;
revoke execute on function private.warsaw_day_start() from public, anon, authenticated;
revoke execute on function private.warsaw_next_midnight() from public, anon, authenticated;
revoke execute on function private.session_counts(public.session_kind, public.session_mode) from public, anon, authenticated;
revoke execute on function private.is_verified_mistake(uuid, uuid) from public, anon, authenticated;
revoke execute on function private.fail_limit(text) from public, anon, authenticated;
revoke execute on function private.check_practice_limits(uuid, int, boolean) from public, anon, authenticated;

-- ══ start_session ════════════════════════════════════════════════════════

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

-- ══ add_session_task: one more question today ════════════════════════════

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
  perform private.check_practice_limits(uid, 1, false);

  update public.session_tasks set position = position + 1 where session_id = s.id and position > p_after_position;
  insert into public.session_tasks (session_id, task_id, position, added) values (s.id, pick, p_after_position + 1, true) returning id into added;
  return added;
end;
$$;

-- ══ The flat cap is gone ═════════════════════════════════════════════════

drop function private.check_daily_tasks(uuid, uuid[]);
