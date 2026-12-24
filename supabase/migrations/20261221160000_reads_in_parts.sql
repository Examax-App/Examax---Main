-- LOAD item 1 (21 Dec 2026): what a student's browser reads, in parts. Past sessions come without solutions, a report asks
-- for its own session's when it opens, a running sitting is read on its own, and the numbers (topic stats, charts,
-- readiness) come from one compact read of every answer. my_history stays as it is until nothing calls it.

-- ══ Past sessions, without solutions ══════════════════════════════════════

-- The sessions named, as my_history gives them, minus the solutions (session_solutions). Only for the functions below.
create function private.sessions_payload(p_user uuid, p_sessions uuid[])
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select x.* from public.training_sessions x where x.user_id = p_user and x.id = any (p_sessions)
  ),
  st as (
    select y.*, s.id as sid from public.session_tasks y join s on s.id = y.session_id
  )
  select jsonb_build_object(
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'kind', s.kind, 'mode', s.mode, 'subject', sub.code, 'paper_slug', p.slug, 'filters', s.filters,
        'status', s.status, 'started_at', s.started_at, 'finished_at', s.finished_at, 'deadline', s.deadline,
        'exam_profile_id', s.exam_profile_id, 'title', s.title, 'origin', s.origin, 'reason', s.reason,
        'current_position', s.current_position, 'elapsed_ms', s.elapsed_ms, 'template_id', s.template_id,
        'tasks', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'session_task_id', st.id, 'task_id', st.task_id, 'position', st.position, 'added', st.added,
            'revealed', st.revealed_at is not null, 'flagged', st.flagged, 'hints_used', st.hints_used,
            'draft_text', st.draft_text, 'marks', st.marks,
            -- What a row never reached is worth, once the session is over (finish_session says the same): it still scores 0 of it.
            'max_points', case when st.delivered_at is null and s.status <> 'in_progress' then (select t.max_points from public.tasks t where t.id = st.task_id) end,
            'attempt', (
              select jsonb_build_object('answer_raw', a.answer_raw, 'status', a.status,
                -- A result only once the student has seen it: the task revealed, or the session over.
                'correct', case when st.revealed_at is not null or s.status <> 'in_progress' then a.correct end,
                'points', case when st.revealed_at is not null or s.status <> 'in_progress' then a.points end, 'time_ms', a.time_ms, 'hints_used', a.hints_used, 'tutor_used', a.tutor_used,
                'marked_by', a.marked_by, 'created_at', a.created_at)
              from public.attempts a where a.session_task_id = st.id and a.status <> 'superseded'
              order by a.try_number desc limit 1
            ),
            'notes', (
              select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'text', n.text, 'created_at', n.created_at) order by n.created_at desc), '[]'::jsonb)
              from public.simulation_notes n where n.session_task_id = st.id
            )
          ) order by st.position), '[]'::jsonb)
          from st where st.sid = s.id
        )
      ) order by s.started_at desc)
      from s join public.subjects sub on sub.id = s.subject_id left join public.papers p on p.id = s.paper_id
    ), '[]'::jsonb),
    'tasks', coalesce((
      select jsonb_object_agg(t.id, jsonb_build_object(
        'id', t.id, 'number', t.number, 'type', t.type, 'content_md', t.content_md, 'choices', t.choices,
        'answer_spec', t.answer_spec, 'max_points', t.max_points, 'difficulty', t.difficulty,
        'topic_keys', (
          select coalesce(jsonb_agg(tp.key order by tt.is_primary desc, tp.key), '[]'::jsonb)
          from public.task_topics tt join public.topics tp on tp.id = tt.topic_id where tt.task_id = t.id
        ),
        'requirements', (
          select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'description', r.description) order by r.sort_order, r.code), '[]'::jsonb)
          from public.task_requirements tr join public.requirements r on r.id = tr.requirement_id where tr.task_id = t.id
        ),
        'source', jsonb_build_object('paper_slug', p.slug, 'source_kind', p.source_kind, 'cke_code', p.cke_code, 'year', p.year, 'page', t.source_page),
        'group', case when g.id is null then null else jsonb_build_object(
          'label', g.label, 'intro_md', g.intro_md,
          'assets', (
            select coalesce(jsonb_agg(jsonb_build_object('id', ga.id, 'position', ga.position, 'kind', ga.kind, 'alt', ga.alt, 'width', ga.width, 'height', ga.height) order by ga.position), '[]'::jsonb)
            from public.task_group_assets ga where ga.group_id = g.id
          )
        ) end,
        'assets', (
          select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'position', a.position, 'kind', a.kind, 'alt', a.alt, 'width', a.width, 'height', a.height) order by a.position), '[]'::jsonb)
          from public.task_assets a where a.task_id = t.id
        )
      ))
      from public.tasks t
      join public.papers p on p.id = t.paper_id
      left join public.task_groups g on g.id = t.group_id
      -- Content only for tasks delivered to the student (brief L5): a row never reached stays an id and a position.
      where t.id in (select st.task_id from st where st.delivered_at is not null)
    ), '{}'::jsonb)
  );
$$;
revoke all on function private.sessions_payload(uuid, uuid[]) from public, anon, authenticated;

-- One page, newest first. p_sessions: those sessions instead (a report opened by its address, the tasks behind a list of
-- answers); one that isn't the student's is left out.
create function private.history_page(p_limit int default 20, p_before timestamptz default null, p_sessions uuid[] default null)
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
  if p_limit is null or p_limit not between 1 and 50 then perform private.fail('EX422', 'invalid_limit'); end if;
  if cardinality(p_sessions) > 50 then perform private.fail('EX422', 'invalid_sessions'); end if;
  return private.sessions_payload(uid, array(
    select x.id from public.training_sessions x
    where x.user_id = uid and x.profile_removed_at is null
      and (p_sessions is null or x.id = any (p_sessions))
      and (p_before is null or x.started_at < p_before)
    order by x.started_at desc limit p_limit
  ));
end;
$$;

-- The sitting still open, whole, in the same shape: no sessions when there is none.
create function private.running_sitting()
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
  return private.sessions_payload(uid, array(
    select x.id from public.training_sessions x
    where x.user_id = uid and x.profile_removed_at is null and x.kind = 'simulation' and x.status = 'in_progress'
    order by x.started_at desc limit 1
  ));
end;
$$;

-- ══ One session's solutions ═══════════════════════════════════════════════

-- By task id, for a task delivered to the student and either revealed or in a session that is over: my_history's rule.
create function private.session_solutions(p_session uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.training_sessions;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  perform private.check_action_rate(uid, 'solutions');
  select * into s from public.training_sessions x where x.id = p_session and x.user_id = uid and x.profile_removed_at is null;
  -- Someone else's session reads as one that doesn't exist.
  if s.id is null then perform private.fail('EX404', 'unknown_session'); end if;
  return (
    select coalesce(jsonb_object_agg(st.task_id, private.reveal_payload(st.task_id)), '{}'::jsonb)
    from public.session_tasks st
    where st.session_id = s.id and st.delivered_at is not null and (st.revealed_at is not null or s.status <> 'in_progress')
  );
end;
$$;

-- ══ Every answer, for the numbers ═════════════════════════════════════════

-- Rows of plain values, not objects, so that a thousand answers stay small. Positions refer to the lists beside them, from 0:
--   topics    [key]
--   tasks     [[id without dashes, [topics, the task's own first], points it is worth]]
--   sessions  [[id, kind, subject, exam profile, state, started, finished, paper, title, points, maximum, time in ms, waiting]]
--             (state: 0 running, 1 completed, 2 ended; times in seconds; from points on only for a simulation that is
--             over; a training has one number there instead: its tasks that counted against the daily limit)
--   answers   [[session, task, seconds since the session's start, correct 1/0, points, time in ms, hints, tutor 1/0]]
--             (correct and points are null for an open answer still waiting for its marking; the last two only when a hint
--             was opened or the task has a conversation with the tutor)
-- An answer is here only once its result has been shown: nothing from a sitting or a test still running, nor from a task
-- not revealed. A removed profile's sessions are left out, as in the history.
create function private.my_answers()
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
  return (
    with s as materialized (
      select x.*, row_number() over (order by x.started_at, x.id) - 1 as at
      from public.training_sessions x where x.user_id = uid and x.profile_removed_at is null
    ),
    -- Each row's latest answer, with whether its result may be told.
    a as materialized (
      select distinct on (y.session_task_id) y.session_task_id, y.session_id, y.task_id, y.status, y.correct, y.points, y.time_ms, y.hints_used, y.tutor_used, y.created_at, s.at as session_at, s.started_at
      from public.attempts y
      join s on s.id = y.session_id
      join public.session_tasks st on st.id = y.session_task_id
      where y.user_id = uid and y.status in ('graded', 'awaiting_marking')
        and (s.status <> 'in_progress' or (s.mode not in ('test', 'exam') and st.revealed_at is not null))
      order by y.session_task_id, y.try_number desc
    ),
    asked as materialized (
      select distinct c.context_session_task_id as session_task_id from public.ai_chats c where c.user_id = uid and c.context_session_task_id is not null
    ),
    t as materialized (
      select x.id, x.max_points, row_number() over (order by x.id) - 1 as at
      from public.tasks x where x.id in (select a.task_id from a)
    ),
    tt as materialized (
      select y.task_id, y.is_primary, tp.key from public.task_topics y join t on t.id = y.task_id join public.topics tp on tp.id = y.topic_id
    ),
    k as materialized (
      select d.key, row_number() over (order by d.key) - 1 as at from (select distinct tt.key from tt) d
    ),
    tagged as materialized (
      select tt.task_id, jsonb_agg(k.at order by tt.is_primary desc, tt.key) as topics from tt join k on k.key = tt.key group by tt.task_id
    ),
    -- What a finished simulation scored, as its report adds it up: a waiting answer in neither the points nor the maximum.
    score as materialized (
      select st.session_id,
        sum(case when a.status = 'graded' then coalesce(a.points, 0) else 0 end) as points,
        sum(case when a.status = 'awaiting_marking' then 0 else x.max_points end) as maximum,
        sum(coalesce(a.time_ms, 0)) as time_ms,
        count(*) filter (where a.status = 'awaiting_marking') as waiting
      from s
      join public.session_tasks st on st.session_id = s.id
      join public.tasks x on x.id = st.task_id
      left join a on a.session_task_id = st.id
      where s.kind = 'simulation' and s.status <> 'in_progress'
      group by st.session_id
    ),
    -- The tasks of a training that counted against the daily limit, as practice_today counts them.
    counted as materialized (
      select st.session_id, count(*) as n
      from s join public.session_tasks st on st.session_id = s.id
      where s.kind <> 'simulation' and st.delivered_at is not null and (st.added or private.session_counts(s.kind, s.mode))
      group by st.session_id
    )
    select jsonb_build_object(
      'topics', coalesce((select jsonb_agg(k.key order by k.at) from k), '[]'::jsonb),
      'tasks', coalesce((
        select jsonb_agg(jsonb_build_array(replace(t.id::text, '-', ''), coalesce(g.topics, '[]'::jsonb), t.max_points) order by t.at)
        from t left join tagged g on g.task_id = t.id
      ), '[]'::jsonb),
      'sessions', coalesce((
        select jsonb_agg(
          jsonb_build_array(s.id, s.kind, sub.code, s.exam_profile_id, case s.status when 'in_progress' then 0 when 'ended' then 2 else 1 end,
            floor(extract(epoch from s.started_at))::bigint, floor(extract(epoch from s.finished_at))::bigint, p.slug, s.title)
          || case when c.session_id is not null then jsonb_build_array(c.points, c.maximum, c.time_ms, c.waiting) when d.n is not null then jsonb_build_array(d.n) else '[]'::jsonb end
          order by s.at)
        from s
        join public.subjects sub on sub.id = s.subject_id
        left join public.papers p on p.id = s.paper_id
        left join score c on c.session_id = s.id
        left join counted d on d.session_id = s.id
      ), '[]'::jsonb),
      'answers', coalesce((
        select jsonb_agg(jsonb_build_array(a.session_at, t.at,
          floor(extract(epoch from a.created_at))::bigint - floor(extract(epoch from a.started_at))::bigint,
          case when a.status = 'graded' then coalesce(a.correct, false)::int end,
          case when a.status = 'graded' then coalesce(a.points, 0) end,
          a.time_ms)
          || case when a.hints_used > 0 or a.tutor_used or q.session_task_id is not null
            then jsonb_build_array(a.hints_used, (a.tutor_used or q.session_task_id is not null)::int) else '[]'::jsonb end
          order by a.created_at, a.session_task_id)
        from a join t on t.id = a.task_id left join asked q on q.session_task_id = a.session_task_id
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- ══ What a signed-in student can call ═════════════════════════════════════

create function public.history_page(p_limit int default 20, p_before timestamptz default null, p_sessions uuid[] default null)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.history_page(p_limit, p_before, p_sessions) $$;

create function public.running_sitting()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.running_sitting() $$;

create function public.session_solutions(p_session uuid)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.session_solutions(p_session) $$;

create function public.my_answers()
returns jsonb language sql stable security invoker set search_path = ''
as $$ select private.my_answers() $$;

revoke execute on function
  private.history_page(int, timestamptz, uuid[]), public.history_page(int, timestamptz, uuid[]),
  private.running_sitting(), public.running_sitting(),
  private.session_solutions(uuid), public.session_solutions(uuid),
  private.my_answers(), public.my_answers()
from public, anon;
grant execute on function
  private.history_page(int, timestamptz, uuid[]), public.history_page(int, timestamptz, uuid[]),
  private.running_sitting(), public.running_sitting(),
  private.session_solutions(uuid), public.session_solutions(uuid),
  private.my_answers(), public.my_answers()
to authenticated;

-- ══ The new action's limit ════════════════════════════════════════════════

-- 60 sessions' solutions a minute; the rest of the function as it stands. Stops if the line isn't there exactly once.
do $do$
declare
  def text := pg_get_functiondef('private.check_action_rate(uuid, text)'::regprocedure);
  line constant text := $l$when 'session_tasks' then 60$l$;
begin
  if (length(def) - length(replace(def, line, ''))) / length(line) <> 1 then raise exception 'check_action_rate is not as expected'; end if;
  execute replace(def, line, line || E'
    when ''solutions'' then 60');
end;
$do$;
