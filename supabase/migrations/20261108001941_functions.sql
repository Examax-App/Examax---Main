-- Server-side functions (docs/database/SCHEMA.md §5–§6, §9).
--
-- RPCs live in public: security definer, search_path '', EXECUTE revoked from
-- public and anon and granted to authenticated only, and each checks
-- auth.uid() itself. Internal helpers live in private, which is not exposed,
-- and have no grant to anon or authenticated.
--
-- Error codes (PostgREST returns them as the error's `code`):
--   EX401 not signed in        EX403 not the caller's row
--   EX404 unknown/unpublished  EX405 not allowed in this session's mode
--   EX409 in a simulation in progress
--   EX410 deadline passed, already answered, or session finished
--   EX413 over a size limit    EX422 invalid input    EX429 rate limit

-- ══ Internal helpers (private) ═══════════════════════════════════════════

create function private.fail(p_code text, p_message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = p_code, message = p_message;
end;
$$;

-- A task a student may see: it and its paper are both published.
create function private.task_visible(p_task uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.tasks t join public.papers p on p.id = t.paper_id
    where t.id = p_task and t.status = 'published' and p.status = 'published'
  );
$$;

-- While a student sits a simulation (in progress, before its deadline), its
-- tasks are refused in every other session of theirs.
create function private.task_locked_by_simulation(p_user uuid, p_task uuid, p_session uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.training_sessions s
    join public.session_tasks st on st.session_id = s.id
    where s.user_id = p_user
      and s.kind = 'simulation'
      and s.status = 'in_progress'
      and s.deadline > now()
      and st.task_id = p_task
      and s.id is distinct from p_session
  );
$$;

-- At most 30 submissions per student per rolling minute.
create function private.check_rate_limit(p_user uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if (select count(*) from public.attempts a where a.user_id = p_user and a.created_at > now() - interval '1 minute') >= 30 then
    perform private.fail('EX429', 'rate_limited');
  end if;
end;
$$;

-- The normalised answer has the shape its task type expects (SCHEMA.md §9:
-- the app normalises what the student typed; SQL only compares).
create function private.valid_answer(p_type public.task_type, p_answer jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  items jsonb;
  item_type text;
begin
  if p_answer is null or jsonb_typeof(p_answer) <> 'object' then
    return false;
  end if;
  case p_type
    -- coalesce: a missing key gives null, which must count as invalid.
    when 'closed_single' then
      return coalesce(jsonb_typeof(p_answer -> 'choice') = 'string' and char_length(p_answer ->> 'choice') between 1 and 4, false);
    when 'open_short', 'open_long' then
      return coalesce(jsonb_typeof(p_answer -> 'text') = 'string', false);
    when 'closed_multi' then items := p_answer -> 'choices'; item_type := 'string';
    when 'true_false' then items := p_answer -> 'statements'; item_type := 'boolean';
    when 'match' then items := p_answer -> 'gaps'; item_type := 'string';
    when 'numeric' then items := p_answer -> 'values'; item_type := 'number';
  end case;
  if items is null or jsonb_typeof(items) <> 'array' then
    return false;
  end if;
  if jsonb_array_length(items) not between 1 and 20 then
    return false;
  end if;
  return not exists (select 1 from jsonb_array_elements(items) e where jsonb_typeof(e) <> item_type);
end;
$$;

-- Compares a normalised answer with the locked key. Letters and booleans
-- exactly; numbers with grade()'s tolerance (|a − b| < 1e-6 + |b|·1e-4),
-- unordered lists as multisets. true_false and match may give part marks
-- when the key carries CKE's rule: "partial": [{"min_correct": 3, "points": 1}].
-- Open types return nulls: they are marked later.
create function private.grade_closed(p_type public.task_type, p_answer jsonb, p_key jsonb, p_max smallint, out correct boolean, out points smallint)
language plpgsql
immutable
set search_path = ''
as $$
declare
  given_items jsonb;
  key_items jsonb;
  total int;
  matched int;
  given numeric[];
  expected numeric[];
  used boolean[];
  hit boolean;
begin
  correct := false;
  points := 0;
  if p_type in ('open_short', 'open_long') then
    correct := null;
    points := null;
    return;
  end if;

  if p_type = 'closed_single' then
    correct := upper(p_answer ->> 'choice') = upper(p_key ->> 'choice');

  elsif p_type = 'closed_multi' then
    correct := (select array_agg(distinct upper(x) order by upper(x)) from jsonb_array_elements_text(p_answer -> 'choices') x)
             = (select array_agg(distinct upper(x) order by upper(x)) from jsonb_array_elements_text(p_key -> 'choices') x);

  elsif p_type in ('true_false', 'match') then
    given_items := case p_type when 'true_false' then p_answer -> 'statements' else p_answer -> 'gaps' end;
    key_items := case p_type when 'true_false' then p_key -> 'statements' else p_key -> 'gaps' end;
    total := jsonb_array_length(key_items);
    matched := 0;
    if jsonb_array_length(given_items) = total then
      select count(*) into matched
      from generate_series(0, total - 1) k
      where upper(given_items ->> k) = upper(key_items ->> k);
    end if;
    correct := matched = total;
    if not correct and jsonb_typeof(p_key -> 'partial') = 'array' then
      select coalesce(max((r ->> 'points')::smallint), 0) into points
      from jsonb_array_elements(p_key -> 'partial') r
      where matched >= (r ->> 'min_correct')::int;
      points := least(points, p_max);
    end if;

  elsif p_type = 'numeric' then
    given := array(select x::numeric from jsonb_array_elements_text(p_answer -> 'values') x);
    expected := array(select x::numeric from jsonb_array_elements_text(p_key -> 'values') x);
    if cardinality(expected) > 0 and cardinality(given) = cardinality(expected) then
      correct := true;
      if coalesce((p_key ->> 'ordered')::boolean, false) then
        for i in 1 .. cardinality(expected) loop
          if not abs(given[i] - expected[i]) < 1e-6 + abs(expected[i]) * 1e-4 then
            correct := false;
            exit;
          end if;
        end loop;
      else
        used := array_fill(false, array[cardinality(expected)]);
        for i in 1 .. cardinality(given) loop
          hit := false;
          for j in 1 .. cardinality(expected) loop
            if not used[j] and abs(given[i] - expected[j]) < 1e-6 + abs(expected[j]) * 1e-4 then
              used[j] := true;
              hit := true;
              exit;
            end if;
          end loop;
          if not hit then
            correct := false;
            exit;
          end if;
        end loop;
      end if;
    end if;
  end if;

  if correct then
    points := p_max;
  end if;
end;
$$;

-- The key and Examax's help, returned only after an attempt is recorded.
create function private.reveal_payload(p_task uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'answer', s.answer,
    'criteria', s.criteria,
    'official_solution_md', s.official_solution_md,
    'explanation', case when e.task_id is null then null else jsonb_build_object(
      'hints', to_jsonb(e.hints),
      'steps', to_jsonb(e.steps),
      'mistakes', to_jsonb(e.mistakes),
      'explanation_md', e.explanation_md
    ) end
  )
  from public.task_solutions s
  left join public.task_explanations e on e.task_id = s.task_id and e.status = 'published'
  where s.task_id = p_task;
$$;

-- lib/dashboard/engine.ts statsFor's progress, 0–100: coverage and recent
-- accuracy together; 100 once mastered (10+ answered, ≥ 90 % of the last ten).
-- The app's "Znam to" and lesson flags live with the roadmap, not here.
create function private.mastery_score(p_answered int, p_recent boolean[])
returns smallint
language sql
immutable
set search_path = ''
as $$
  select case
    when p_answered = 0 then 0
    when p_answered >= 10 and (select count(*) filter (where r) from unnest(p_recent) r)::numeric / greatest(cardinality(p_recent), 1) >= 0.9 then 100
    else round(
      least(p_answered / 10.0, 1) * 55
      + ((select count(*) filter (where r) from unnest(p_recent) r)::numeric / greatest(cardinality(p_recent), 1)) * 45 * least(p_answered / 3.0, 1)
    )
  end::smallint;
$$;

-- is_first: the first attempt to become final for a (user, task). The unique
-- partial index decides a race; the loser keeps false.
create function private.assign_first_attempt(p_attempt uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  a public.attempts;
begin
  select * into a from public.attempts where id = p_attempt;
  if exists (select 1 from public.attempts x where x.user_id = a.user_id and x.task_id = a.task_id and x.is_first) then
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

-- Counts a first, marked attempt on every topic its task is tagged with
-- (a concept counts on its topic).
create function private.apply_attempt_to_mastery(p_attempt uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  a public.attempts;
  topic uuid;
begin
  select * into a from public.attempts where id = p_attempt;
  if a.id is null or not a.is_first or a.correct is null then
    return;
  end if;
  for topic in
    select distinct case when tp.kind = 'concept' then tp.parent_id else tp.id end
    from public.task_topics tt
    join public.topics tp on tp.id = tt.topic_id
    where tt.task_id = a.task_id and tp.kind in ('topic', 'concept')
  loop
    insert into public.user_topic_mastery as m (user_id, topic_id, answered, correct, recent, wrong_streak, last_practiced_at)
    values (a.user_id, topic, 1, a.correct::int, array[a.correct], case when a.correct then 0 else 1 end, a.created_at)
    on conflict (user_id, topic_id) do update set
      answered = m.answered + 1,
      correct = m.correct + excluded.correct,
      recent = (m.recent || excluded.recent)[greatest(1, cardinality(m.recent) - 8):],
      wrong_streak = case when a.correct then 0 else m.wrong_streak + 1 end,
      last_practiced_at = greatest(m.last_practiced_at, excluded.last_practiced_at);
    update public.user_topic_mastery m
    set score = private.mastery_score(m.answered, m.recent)
    where m.user_id = a.user_id and m.topic_id = topic;
  end loop;
end;
$$;

-- Recomputes a student's mastery from their first attempts (if the formula changes).
create function private.rebuild_mastery(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  attempt_id uuid;
begin
  delete from public.user_topic_mastery where user_id = p_user;
  for attempt_id in
    select id from public.attempts where user_id = p_user and is_first and correct is not null order by created_at, id
  loop
    perform private.apply_attempt_to_mastery(attempt_id);
  end loop;
end;
$$;

-- AI questions a day per plan. Keep in step with lib/pricing.ts
-- (AI_DAILY_LIMIT) and lib/dashboard/plans.ts (Max: 500).
create function private.ai_daily_limit(p_plan public.plan_tier)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'free' then 3 when 'pro' then 150 when 'max' then 500 end;
$$;

-- CKE's task order: "2" before "10", "13.1" before "13.2".
create function private.task_number_order(p_number text)
returns int[]
language sql
immutable
set search_path = ''
as $$
  select string_to_array(p_number, '.')::int[];
$$;

-- ══ RPCs (public, authenticated only) ════════════════════════════════════

-- Starts a practice, diagnostic, roadmap session or simulation sitting.
create function public.start_session(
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

  if p_kind = 'simulation' then
    if p_mode <> 'exam' or p_paper_id is null or p_task_ids is not null then perform private.fail('EX422', 'invalid_simulation'); end if;
    select * into paper from public.papers p where p.id = p_paper_id and p.status = 'published' and p.subject_id = subject;
    if paper.id is null then perform private.fail('EX404', 'unknown_paper'); end if;
    ids := array(
      select t.id from public.tasks t
      where t.paper_id = paper.id and t.status = 'published'
      order by private.task_number_order(t.number)
    );
    if cardinality(ids) = 0 then perform private.fail('EX404', 'empty_paper'); end if;
    deadline := now() + make_interval(mins => paper.minutes);
  else
    if p_mode = 'exam' or p_paper_id is not null then perform private.fail('EX422', 'invalid_mode'); end if;
    if p_task_ids is null or cardinality(p_task_ids) not between 1 and 200 then perform private.fail('EX422', 'invalid_task_count'); end if;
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
  end if;

  if exists (select 1 from unnest(ids) x where private.task_locked_by_simulation(uid, x, null)) then
    perform private.fail('EX409', 'task_in_simulation');
  end if;

  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline)
  values (uid, p_exam_profile_id, p_kind, p_mode, subject, paper.id, p_filters, deadline)
  returning id into new_session;

  insert into public.session_tasks (session_id, task_id, position)
  select new_session, u.task_id, u.n from unnest(ids) with ordinality as u(task_id, n);

  return new_session;
end;
$$;

-- The only way to answer. The attempt is recorded BEFORE the key is read.
--   learning/review: graded now; a wrong first try returns {correct:false,
--     retry:true} and nothing more; a right answer or the second try reveals.
--   test/exam: stored as pending (a newer answer supersedes it); nothing is
--     graded or revealed until finish_session.
--   open answers: awaiting_marking; the solution comes once the answer is final.
create function public.submit_attempt(p_session_task_id uuid, p_answer jsonb, p_answer_raw text default null, p_time_ms int default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  st public.session_tasks;
  s public.training_sessions;
  t public.tasks;
  key jsonb;
  g record;
  attempt uuid;
  try smallint;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;

  select * into st from public.session_tasks where id = p_session_task_id for update;
  if st.id is null then perform private.fail('EX404', 'unknown_session_task'); end if;
  select * into s from public.training_sessions where id = st.session_id;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;
  if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
  if s.kind = 'simulation' and now() >= s.deadline then perform private.fail('EX410', 'deadline_passed'); end if;
  if st.revealed_at is not null then perform private.fail('EX410', 'already_answered'); end if;
  if not private.task_visible(st.task_id) then perform private.fail('EX404', 'unknown_task'); end if;
  if private.task_locked_by_simulation(uid, st.task_id, s.id) then perform private.fail('EX409', 'task_in_simulation'); end if;
  perform private.check_rate_limit(uid);

  if p_answer is null then perform private.fail('EX422', 'invalid_answer'); end if;
  if pg_column_size(p_answer) > 8192 or char_length(coalesce(p_answer_raw, '')) > 5000 then perform private.fail('EX413', 'answer_too_large'); end if;
  if p_time_ms is not null and p_time_ms < 0 then perform private.fail('EX422', 'invalid_time'); end if;

  select * into t from public.tasks where id = st.task_id;
  if not private.valid_answer(t.type, p_answer) then perform private.fail('EX422', 'invalid_answer'); end if;
  try := st.tries + 1;

  -- test / exam: saved, not graded.
  if s.mode in ('test', 'exam') then
    update public.attempts set status = 'superseded' where session_task_id = st.id and status = 'pending';
    insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, answer_raw, status, time_ms, hints_used)
    values (uid, t.id, s.id, st.id, try, p_answer, p_answer_raw, 'pending', p_time_ms, st.hints_used);
    update public.session_tasks set tries = try where id = st.id;
    return jsonb_build_object('status', 'pending', 'saved', true);
  end if;

  -- learning / review: record first.
  insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, answer_raw, status, time_ms, hints_used)
  values (uid, t.id, s.id, st.id, try, p_answer, p_answer_raw,
          case when t.type in ('open_short', 'open_long') then 'awaiting_marking' else 'graded' end::public.attempt_status,
          p_time_ms, st.hints_used)
  returning id into attempt;

  if t.type in ('open_short', 'open_long') then
    perform private.assign_first_attempt(attempt);
    update public.session_tasks set tries = try, revealed_at = now() where id = st.id;
    return jsonb_build_object('status', 'awaiting_marking', 'final', true, 'max_points', t.max_points, 'solution', private.reveal_payload(t.id));
  end if;

  select answer into key from public.task_solutions where task_id = t.id;
  if key is null then perform private.fail('EX404', 'no_key'); end if;
  select * into g from private.grade_closed(t.type, p_answer, key, t.max_points);
  update public.attempts set correct = g.correct, points = g.points, marked_by = 'sql' where id = attempt;

  if try = 1 and private.assign_first_attempt(attempt) then
    perform private.apply_attempt_to_mastery(attempt);
  end if;

  if g.correct or try >= 2 then
    update public.session_tasks set tries = try, revealed_at = now() where id = st.id;
    return jsonb_build_object('status', 'graded', 'final', true, 'correct', g.correct, 'points', g.points, 'max_points', t.max_points, 'solution', private.reveal_payload(t.id));
  end if;

  update public.session_tasks set tries = try where id = st.id;
  return jsonb_build_object('status', 'graded', 'final', false, 'correct', false, 'retry', true);
end;
$$;

-- Hands a session in (also after a simulation's deadline): grades every
-- pending answer, sets is_first, updates mastery, closes the session and
-- returns each task's result. A solution comes only with a recorded attempt.
create function public.finish_session(p_session_id uuid, p_how text default 'completed')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.training_sessions;
  a record;
  t public.tasks;
  key jsonb;
  g record;
  results jsonb;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  select * into s from public.training_sessions where id = p_session_id for update;
  if s.id is null then perform private.fail('EX404', 'unknown_session'); end if;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;
  if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
  if p_how not in ('completed', 'ended') then perform private.fail('EX422', 'invalid_finish'); end if;

  for a in
    select x.id, x.task_id, x.answer
    from public.attempts x
    join public.session_tasks st on st.id = x.session_task_id
    where x.session_id = s.id and x.status = 'pending'
    order by st.position
  loop
    select * into t from public.tasks where id = a.task_id;
    if t.type in ('open_short', 'open_long') then
      update public.attempts set status = 'awaiting_marking' where id = a.id;
      perform private.assign_first_attempt(a.id);
    else
      select answer into key from public.task_solutions where task_id = t.id;
      select * into g from private.grade_closed(t.type, a.answer, key, t.max_points);
      update public.attempts set status = 'graded', correct = g.correct, points = g.points, marked_by = 'sql' where id = a.id;
      if private.assign_first_attempt(a.id) then
        perform private.apply_attempt_to_mastery(a.id);
      end if;
    end if;
  end loop;

  update public.session_tasks st
  set revealed_at = now()
  where st.session_id = s.id
    and st.revealed_at is null
    and exists (select 1 from public.attempts x where x.session_task_id = st.id);

  update public.training_sessions set status = p_how::public.session_status, finished_at = now() where id = s.id;

  -- The scored attempt: learning/review's first try, test/exam's handed-in answer.
  select coalesce(jsonb_agg(jsonb_build_object(
      'session_task_id', st.id,
      'task_id', st.task_id,
      'position', st.position,
      'max_points', tk.max_points,
      'status', la.status,
      'points', la.points,
      'correct', la.correct,
      'answer_raw', la.answer_raw,
      'solution', case when la.id is null then null else private.reveal_payload(st.task_id) end
    ) order by st.position), '[]'::jsonb)
  into results
  from public.session_tasks st
  join public.tasks tk on tk.id = st.task_id
  left join lateral (
    select x.id, x.status, x.points, x.correct, x.answer_raw
    from public.attempts x
    where x.session_task_id = st.id and x.status <> 'superseded'
    order by case when s.mode in ('learning', 'review') then x.try_number else -x.try_number end
    limit 1
  ) la on true
  where st.session_id = s.id;

  return jsonb_build_object(
    'session_id', s.id,
    'status', p_how,
    'points', (select coalesce(sum((r ->> 'points')::int), 0) from jsonb_array_elements(results) r),
    'max_points', (select coalesce(sum((r ->> 'max_points')::int), 0) from jsonb_array_elements(results) r),
    'results', results
  );
end;
$$;

-- Hint n of a task, only after hints 1..n-1 and before the task is answered;
-- never in test or exam mode.
create function public.get_hint(p_session_task_id uuid, p_n int)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  st public.session_tasks;
  s public.training_sessions;
  hint text;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  select * into st from public.session_tasks where id = p_session_task_id for update;
  if st.id is null then perform private.fail('EX404', 'unknown_session_task'); end if;
  select * into s from public.training_sessions where id = st.session_id;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;
  if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
  if s.mode not in ('learning', 'review') then perform private.fail('EX405', 'hints_not_allowed'); end if;
  if st.revealed_at is not null then perform private.fail('EX410', 'already_answered'); end if;
  if not private.task_visible(st.task_id) then perform private.fail('EX404', 'unknown_task'); end if;
  if private.task_locked_by_simulation(uid, st.task_id, s.id) then perform private.fail('EX409', 'task_in_simulation'); end if;
  if p_n is null or p_n < 1 or p_n > 3 or p_n > st.hints_used + 1 then perform private.fail('EX422', 'invalid_hint'); end if;

  select e.hints[p_n] into hint from public.task_explanations e where e.task_id = st.task_id and e.status = 'published';
  if hint is null then perform private.fail('EX404', 'no_hint'); end if;

  update public.session_tasks set hints_used = greatest(hints_used, p_n) where id = st.id;
  return hint;
end;
$$;

-- "Daj inny przykład": a visible task on the same concept, then the same
-- topic, not already in the session and not in a simulation in progress,
-- placed straight after the given position. Null when there is none.
create function public.add_session_task(p_session_id uuid, p_after_position int)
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

  update public.session_tasks set position = position + 1 where session_id = s.id and position > p_after_position;
  insert into public.session_tasks (session_id, task_id, position) values (s.id, pick, p_after_position + 1) returning id into added;
  return added;
end;
$$;

-- One AI question from today's allowance (Europe/Warsaw day). Returns what is
-- left, or refuses at the plan's limit. Called by the server's AI route with
-- the student's own session; students cannot write ai_usage_daily otherwise.
create function public.consume_ai_question()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  lim int;
  used smallint;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  lim := private.ai_daily_limit(coalesce((select p.plan from public.user_plans p where p.user_id = uid), 'free'));
  insert into public.ai_usage_daily as u (user_id, day, questions_used)
  values (uid, (now() at time zone 'Europe/Warsaw')::date, 1)
  on conflict (user_id, day) do update set questions_used = u.questions_used + 1
  where u.questions_used < lim
  returning questions_used into used;
  if used is null then perform private.fail('EX429', 'ai_daily_limit'); end if;
  return lim - used;
end;
$$;

-- ══ Privileges ═══════════════════════════════════════════════════════════

revoke execute on function
  private.fail(text, text),
  private.task_visible(uuid),
  private.task_locked_by_simulation(uuid, uuid, uuid),
  private.check_rate_limit(uuid),
  private.valid_answer(public.task_type, jsonb),
  private.grade_closed(public.task_type, jsonb, jsonb, smallint),
  private.reveal_payload(uuid),
  private.mastery_score(int, boolean[]),
  private.assign_first_attempt(uuid),
  private.apply_attempt_to_mastery(uuid),
  private.rebuild_mastery(uuid),
  private.ai_daily_limit(public.plan_tier),
  private.task_number_order(text)
from public, anon, authenticated;

revoke execute on function
  public.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid),
  public.submit_attempt(uuid, jsonb, text, int),
  public.finish_session(uuid, text),
  public.get_hint(uuid, int),
  public.add_session_task(uuid, int),
  public.consume_ai_question()
from public, anon;

grant execute on function
  public.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid),
  public.submit_attempt(uuid, jsonb, text, int),
  public.finish_session(uuid, text),
  public.get_hint(uuid, int),
  public.add_session_task(uuid, int),
  public.consume_ai_question()
to authenticated;
