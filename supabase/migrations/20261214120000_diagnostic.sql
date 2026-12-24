-- 5b Part B (14 Dec 2026): the diagnostic quiz, one per subject, picked and recorded on the server.
--
-- start_session's filters take `diagnostic: true` (with `topic_keys`, the subject's roadmap in its order). The pick is
-- private.pick_diagnostic: one official task per roadmap topic, easy or medium only, a closed (auto-graded) task where
-- the topic has one and an open one only where it has none, with pick_tasks' repeats rule (never shown first, then
-- shown, then attempted). Up to the count asked (the app asks min(12, per_quiz)); the per-quiz check is unchanged.
-- The session is stored with origin 'diagnostic' and the exam profile the app sends, so "done" (a completed
-- diagnostic session for that profile and subject) is read back from the server in any browser.
-- Everything else in start_session is as in 20261125120000_newest_simulations.

create or replace function private.pick_diagnostic(p_user uuid, p_subject uuid, p_exams text[], p_topics text[], p_count int)
returns uuid[]
language plpgsql
set search_path = ''
as $$
declare
  picked uuid[] := '{}';
  picked_groups uuid[] := '{}';
  topic text;
  r record;
begin
  foreach topic in array coalesce(p_topics, '{}') loop
    exit when cardinality(picked) >= p_count;
    select t.id, t.group_id into r
    from public.tasks t
    join public.papers p on p.id = t.paper_id
    join public.exams e on e.id = p.exam_id
    left join lateral (
      select max(a.created_at) as last_at from public.attempts a
      join public.tasks xt on xt.id = a.task_id
      where a.user_id = p_user and coalesce(xt.duplicate_of, xt.id) = t.id
    ) att on true
    left join lateral (
      select max(s.started_at) as last_at from public.training_sessions s
      join public.session_tasks st on st.session_id = s.id
      join public.tasks xt on xt.id = st.task_id
      where s.user_id = p_user and s.started_at > now() - interval '30 days' and coalesce(xt.duplicate_of, xt.id) = t.id
    ) shw on true
    where t.status = 'published' and p.status = 'published' and p.subject_id = p_subject
      and p.source_kind = 'exam'
      and t.duplicate_of is null
      and t.difficulty in ('easy', 'medium')
      and (p_exams is null or e.code = any (p_exams))
      and not (t.id = any (picked))
      and not coalesce(t.group_id = any (picked_groups), false)
      and not private.task_locked_by_simulation(p_user, t.id, null)
      and exists (
        select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
        where tt.task_id = t.id and (tp.key = topic or tp.key like topic || '.%')
      )
    order by
      (t.type in ('open_short', 'open_long')),
      case when att.last_at is not null then 2 when shw.last_at is not null then 1 else 0 end,
      coalesce(att.last_at, shw.last_at) nulls first,
      random()
    limit 1;
    if r.id is not null then
      picked := picked || r.id;
      picked_groups := picked_groups || r.group_id;
    end if;
    r := null;
  end loop;
  return picked;
end;
$$;

revoke all on function private.pick_diagnostic(uuid, uuid, text[], text[], int) from public, anon, authenticated;

create or replace function private.start_session(
  p_kind public.session_kind,
  p_mode public.session_mode,
  p_subject text,
  p_task_ids uuid[] default null,
  p_paper_id uuid default null,
  p_filters jsonb default '{}',
  p_exam_profile_id uuid default null
) returns uuid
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
  f_diagnostic boolean;
  origin text := 'custom';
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
    -- Picking from the filters: {exam, topic_keys[], types[], difficulty, count ≤ 60, exclude_ids[] ≤ 200, diagnostic}.
    if p_mode = 'exam' then perform private.fail('EX422', 'invalid_mode'); end if;
    begin
      -- One exam code ("exam") or several ("exams": a matura extended student also sits the PP paper).
      f_exams := case when p_filters ? 'exams' then array(select jsonb_array_elements_text(p_filters -> 'exams')) when p_filters ? 'exam' then array[p_filters ->> 'exam'] end;
      f_topics := case when p_filters ? 'topic_keys' then array(select jsonb_array_elements_text(p_filters -> 'topic_keys')) end;
      f_types := case when p_filters ? 'types' then array(select jsonb_array_elements_text(p_filters -> 'types')) end;
      f_difficulty := coalesce(p_filters ->> 'difficulty', 'mixed');
      f_count := coalesce((p_filters ->> 'count')::int, 10);
      f_exclude := case when p_filters ? 'exclude_ids' then array(select x::uuid from jsonb_array_elements_text(p_filters -> 'exclude_ids') x) else '{}' end;
      f_diagnostic := coalesce((p_filters ->> 'diagnostic')::boolean, false);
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
    -- The diagnostic is a test over the subject's roadmap: it needs the roadmap's topics.
    if f_diagnostic and (p_mode <> 'test' or cardinality(coalesce(f_topics, '{}')) = 0) then perform private.fail('EX422', 'invalid_filters'); end if;
    if f_count > lim.per_quiz then perform private.fail('EX422', 'quiz_too_long'); end if;

    if f_diagnostic then
      ids := private.pick_diagnostic(uid, subject, f_exams, f_topics, f_count);
      origin := 'diagnostic';
    else
      ids := private.pick_tasks(uid, subject, f_exams, f_topics, f_types, f_difficulty, f_count, f_exclude);
    end if;
    if cardinality(ids) = 0 then perform private.fail('EX404', 'no_tasks'); end if;
  end if;

  if exists (select 1 from unnest(ids) x where private.task_locked_by_simulation(uid, x, null)) then
    perform private.fail('EX409', 'task_in_simulation');
  end if;
  -- A whole paper as a training is exempt from the per-quiz length only (above); simulations and reviews don't count.
  if private.session_counts(p_kind, p_mode) then
    perform private.check_practice_limits(uid, cardinality(ids), true);
  end if;

  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline, origin)
  values (uid, p_exam_profile_id, p_kind, p_mode, subject, paper.id, p_filters, deadline, origin)
  returning id into new_session;

  insert into public.session_tasks (session_id, task_id, position)
  select new_session, u.task_id, u.n from unnest(ids) with ordinality as u(task_id, n);

  return new_session;
end;
$$;

-- The student's finished diagnostics: which exam profile and subject each completed one was for. Owner only, no content.
create or replace function public.my_diagnostics()
returns table (exam_profile_id uuid, subject text)
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct s.exam_profile_id, sub.code
  from public.training_sessions s
  join public.subjects sub on sub.id = s.subject_id
  where s.user_id = (select auth.uid()) and s.origin = 'diagnostic' and s.status = 'completed' and s.exam_profile_id is not null;
$$;

revoke all on function public.my_diagnostics() from public, anon;
grant execute on function public.my_diagnostics() to authenticated;
