-- BE1-gaps (23 Dec 2026). docs/database/SCHEMA.md §4b. No new tables or columns.
--  1. AI-made trainings a month: marked, counted and refused in start_session; practice_usage() shows the number.
--  2. start_session takes the session's id from the app, so a start sent twice is one session.
--  3. self_mark: the student's last mark wins, and the topic's numbers follow it.
--  4. my_activity(): Ostatnia praca, a page at a time, with its search.

-- ══ 1. AI-made trainings ══════════════════════════════════════════════════

-- Beside the other practice limits: how many trainings Korepetytor AI may make in a Warsaw month (null: no limit).
drop function private.plan_limits(public.plan_tier);
create function private.plan_limits(p_plan public.plan_tier)
returns table (per_quiz int, quizzes_daily int, questions_daily int, ai_trainings_monthly int)
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'max' then 60 when 'pro' then 40 else 20 end,
         case p_plan when 'max' then 50 when 'pro' then 30 else 15 end,
         case p_plan when 'max' then 600 when 'pro' then 300 else 100 end,
         case p_plan when 'max' then null when 'pro' then 20 else 0 end;
$$;
revoke all on function private.plan_limits(public.plan_tier) from public, anon, authenticated;

-- The student's, in every exam profile (a removed one included, as with the other limits). One never opened holds no
-- place after ten minutes: check_practice_limits deletes it at the next start.
create function private.ai_trainings_this_month(p_user uuid)
returns int
language sql
stable
set search_path = ''
as $$
  select count(*)::int from public.training_sessions s
  where s.user_id = p_user and s.origin = 'ai' and s.started_at >= private.warsaw_month_start(now())
    and (s.started_at >= now() - interval '10 minutes'
      or exists (select 1 from public.session_tasks x where x.session_id = s.id and x.delivered_at is not null)
      or exists (select 1 from public.attempts a where a.session_id = s.id));
$$;
revoke all on function private.ai_trainings_this_month(uuid) from public, anon, authenticated;

-- Once a training is marked as AI-made it stays so, whatever the app writes later; the rest of that write goes through.
create function private.keep_ai_origin()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.origin := old.origin;
  return new;
end;
$$;
revoke all on function private.keep_ai_origin() from public, anon, authenticated;
create trigger training_sessions_keep_ai_origin before update of origin on public.training_sessions
  for each row when (old.origin = 'ai' and new.origin is distinct from 'ai') execute function private.keep_ai_origin();

-- ══ 2. start_session ══════════════════════════════════════════════════════

-- Two more optional keys in p_filters, neither kept in the row: `ai` (true: made by Korepetytor AI) and `start_id` (the
-- session's id, chosen by the app). Both are read after check_action_rate has taken the student's lock, so two tabs can't
-- take the month's last place, and a start sent again finds the first one. The function is changed where it stands; the
-- migration stops if a line it needs isn't there exactly once.
do $migration$
declare
  body text := pg_get_functiondef('private.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid)'::regprocedure);
  edit record;
begin
  for edit in
    select * from (values
      ($$  lim record;
begin$$, $$  lim record;
  start_id uuid;
begin$$),
      ($$  select * into lim from private.plan_limits(private.user_plan(uid));$$, $$  select * into lim from private.plan_limits(private.user_plan(uid));

  begin
    start_id := (p_filters ->> 'start_id')::uuid;
  exception when invalid_text_representation then
    perform private.fail('EX422', 'invalid_filters');
  end;
  if start_id is not null then
    -- The same start sent again (its answer was lost): the session it made, counted once.
    select s.id into new_session from public.training_sessions s where s.id = start_id and s.user_id = uid;
    if new_session is not null then return new_session; end if;
    if exists (select 1 from public.training_sessions s where s.id = start_id) then perform private.fail('EX422', 'invalid_filters'); end if;
  end if;
  if p_kind = 'practice' and p_filters ->> 'ai' = 'true' and p_filters ->> 'diagnostic' is distinct from 'true' then
    if private.ai_trainings_this_month(uid) >= lim.ai_trainings_monthly then
      raise exception using errcode = 'EX429', message = 'ai_training_limit',
        detail = jsonb_build_object('resets_at', (private.warsaw_month_start(now()) at time zone 'Europe/Warsaw' + interval '1 month') at time zone 'Europe/Warsaw')::text;
    end if;
    origin := 'ai';
  end if;
  p_filters := p_filters - 'start_id' - 'ai';$$),
      ($$  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline, origin)
  values (uid, p_exam_profile_id,$$, $$  insert into public.training_sessions (id, user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline, origin)
  values (coalesce(start_id, gen_random_uuid()), uid, p_exam_profile_id,$$)
    ) as e (old, new)
  loop
    if (length(body) - length(replace(body, edit.old, ''))) / length(edit.old) <> 1 then
      raise exception 'private.start_session is not as expected at: %', left(edit.old, 60);
    end if;
    body := replace(body, edit.old, edit.new);
  end loop;
  execute body;
end;
$migration$;

create or replace function private.practice_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  plan public.plan_tier;
  lim record;
  today record;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  plan := private.user_plan(uid);
  select * into lim from private.plan_limits(plan);
  select * into today from private.practice_today(uid);
  return jsonb_build_object(
    'quizzes', today.quizzes,
    'questions', today.questions,
    'per_quiz', lim.per_quiz,
    'quizzes_daily', lim.quizzes_daily,
    'questions_daily', lim.questions_daily,
    'resets_at', private.warsaw_next_midnight(),
    'plan', plan,
    -- This Warsaw month's trainings made by Korepetytor AI, and the plan's number (null: no limit).
    'ai_trainings', private.ai_trainings_this_month(uid),
    'ai_trainings_monthly', lim.ai_trainings_monthly
  );
end;
$$;

-- ══ 3. self_mark: the last mark wins ══════════════════════════════════════

-- The numbers of one task's topics counted again from the student's first answers: what rebuild_mastery gives, for these
-- topics only. Each row is locked before its answers are read, so an answer given at the same moment is never lost.
create function private.recount_topics(p_user uuid, p_task uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  topic uuid;
  marks boolean[];
begin
  for topic in
    select distinct case when tp.kind = 'concept' then tp.parent_id else tp.id end as id
    from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
    where tt.task_id = p_task and tp.kind in ('topic', 'concept')
    order by id
  loop
    perform 1 from public.user_topic_mastery m where m.user_id = p_user and m.topic_id = topic for update;
    continue when not found;
    select coalesce(array_agg(a.correct order by a.created_at, a.id), '{}') into marks
    from public.attempts a
    where a.user_id = p_user and a.is_first and a.correct is not null
      and exists (
        select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
        where tt.task_id = a.task_id and tp.kind in ('topic', 'concept') and case when tp.kind = 'concept' then tp.parent_id else tp.id end = topic
      );
    update public.user_topic_mastery m set
      answered = cardinality(marks),
      correct = (select count(*) from unnest(marks) x where x),
      recent = marks[greatest(1, cardinality(marks) - 9):],
      wrong_streak = cardinality(marks) - coalesce((select max(n) from unnest(marks) with ordinality as u(x, n) where x), 0),
      score = private.mastery_score(cardinality(marks), marks[greatest(1, cardinality(marks) - 9):])
    where m.user_id = p_user and m.topic_id = topic;
  end loop;
end;
$$;
revoke all on function private.recount_topics(uuid, uuid) from public, anon, authenticated;

-- As before (own answer, open task, solution shown, points clamped), but an answer the student marked themselves can be
-- marked again. The row stays the same answer with the same date, so nothing counts it twice. One marked by anyone else
-- is still refused.
create or replace function private.self_mark(p_attempt uuid, p_points int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  a public.attempts;
  max_points int;
  given int;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  perform private.check_action_rate(uid, 'self_mark');
  if p_points is null then perform private.fail('EX422', 'invalid_points'); end if;
  select * into a from public.attempts x where x.id = p_attempt for update;
  if a.id is null or a.user_id <> uid then perform private.fail('EX403', 'not_your_attempt'); end if;
  if a.status <> 'awaiting_marking' and not (a.status = 'graded' and a.marked_by is not distinct from 'self') then perform private.fail('EX409', 'already_marked'); end if;
  select t.max_points into max_points from public.tasks t where t.id = a.task_id and t.type in ('open_short', 'open_long');
  if max_points is null then perform private.fail('EX422', 'not_an_open_task'); end if;
  if not exists (select 1 from public.session_tasks st where st.id = a.session_task_id and st.revealed_at is not null) then
    perform private.fail('EX403', 'not_revealed');
  end if;
  given := least(greatest(p_points, 0), max_points);
  if a.status = 'awaiting_marking' then
    update public.attempts set status = 'graded', points = given, correct = (given = max_points), marked_by = 'self' where id = a.id;
    perform private.apply_attempt_to_mastery(a.id);
  elsif a.points is distinct from given then
    update public.attempts set points = given, correct = (given = max_points) where id = a.id;
    -- The topic counts only a student's first answer to a task, and only whether it was right.
    if a.is_first and a.correct is distinct from (given = max_points) then perform private.recount_topics(uid, a.task_id); end if;
  end if;
  return jsonb_build_object('points', given, 'max_points', max_points);
end;
$$;

-- ══ 4. Ostatnia praca ═════════════════════════════════════════════════════

-- They only read names every student may read; my_activity calls them as the student.
grant execute on function private.topics_count(int), private.session_title(uuid, jsonb), private.paper_name(uuid) to authenticated;

-- One page of the student's recent work in an exam profile, newest first (time, then id), and how many lines there are.
-- Trainings and simulations come from the sessions themselves, one line each: activity_events keeps 180 days and the
-- name a training had before its own arrived. The rest (roadmap, profile, memory) comes from activity_events.
-- A session without a profile belongs to the student's first, as the app shows it. Runs with the student's own rights
-- (RLS). The search is literal, in the line's whole title. No tasks, answers or points: the app has the scores.
create function public.my_activity(p_exam_profile uuid, p_kinds text[] default null, p_search text default null, p_limit int default 20, p_offset int default 0)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select (select auth.uid()) as id,
      (select e.id from public.exam_profiles e where e.user_id = (select auth.uid()) order by e.created_at, e.id limit 1) as first_profile,
      lower(left(btrim(coalesce(p_search, '')), 100)) as needle
  ),
  lines as (
    select s.id, coalesce(s.finished_at, s.started_at) as at, k.kind, s.subject_id,
      left(case k.kind
        when 'practice_started' then 'Rozpoczęto trening: '
        when 'practice_completed' then 'Ukończono trening: '
        when 'simulation_completed' then 'Ukończono symulację: '
        else 'Przerwano symulację: ' end
        || case when s.kind = 'simulation' then coalesce(private.paper_name(s.paper_id), '') else coalesce(s.title, private.session_title(s.subject_id, s.filters)) end, 200) as title,
      case k.kind
        when 'practice_started' then '/dashboard/training/session/' || s.id
        when 'practice_completed' then '/dashboard/training/' || s.id
        else '/dashboard/simulations/attempt/' || s.id || '/report' end as href,
      s.id as session_id
    from me
    join public.training_sessions s on s.user_id = me.id
    cross join lateral (select case
      when s.kind = 'simulation' then case s.status when 'completed' then 'simulation_completed' when 'ended' then 'simulation_ended' end
      when s.status = 'in_progress' then 'practice_started' else 'practice_completed' end as kind) k
    where s.profile_removed_at is null and k.kind is not null
      and coalesce(s.exam_profile_id, me.first_profile) = p_exam_profile
    union all
    select a.id, a.created_at, a.kind, a.subject_id, a.title, a.href, null
    from me join public.activity_events a on a.user_id = me.id
    where a.kind in ('topic_status', 'roadmap_change', 'profile', 'memory')
      and (a.exam_profile_id is null or a.exam_profile_id = p_exam_profile)
  ),
  found as (
    select l.* from lines l, me
    where (p_kinds is null or l.kind = any (p_kinds))
      and (me.needle = '' or position(me.needle in lower(l.title)) > 0)
  ),
  page as (
    select * from found order by at desc, id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50) offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from found),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'at', p.at, 'kind', p.kind, 'title', p.title, 'href', p.href, 'subject', sub.code, 'session_id', p.session_id) order by p.at desc, p.id desc)
      from page p left join public.subjects sub on sub.id = p.subject_id
    ), '[]'::jsonb));
$$;

revoke all on function public.my_activity(uuid, text[], text, int, int) from public, anon;
grant execute on function public.my_activity(uuid, text[], text, int, int) to authenticated;
