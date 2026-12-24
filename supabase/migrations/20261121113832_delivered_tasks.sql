-- What counts toward "Zadania dziś" (round 2026-11-21, C1; docs/database/SCHEMA.md §6).
--
-- The user's rule: a question counts once it has been delivered to the student,
-- not when the session was created and not when it is answered. A fetch that
-- fails costs nothing.
--
-- - session_tasks.delivered_at: set by get_session_tasks the first time it
--   returns the row (later fetches change nothing).
-- - The daily counts (private.practice_today) count delivered rows, and a quiz
--   once any of its rows is delivered.
-- - A start whose tasks are not delivered yet holds its place for 10 minutes
--   in the limit check only, so starts can't be stacked unfetched; it never
--   shows in the counts. After 10 minutes undelivered, it is deleted on the
--   student's next start.

alter table public.session_tasks add column delivered_at timestamptz;
comment on column public.session_tasks.delivered_at is 'First returned by get_session_tasks: from then on the row counts toward the day''s questions.';

-- ══ get_session_tasks marks what it returns as delivered ═════════════════

-- The payload itself stays as it was, under a new name; the RPC body records the delivery after reading it.
alter function private.get_session_tasks(uuid) rename to session_tasks_payload;

create function private.get_session_tasks(p_session_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  payload jsonb;
begin
  -- Checks the caller and their ownership (EX401 / EX404 / EX403) and builds the tasks.
  payload := private.session_tasks_payload(p_session_id);
  update public.session_tasks st set delivered_at = now() where st.session_id = p_session_id and st.delivered_at is null;
  return payload;
end;
$$;

-- The wrapper was a stable read; it now records the delivery, so it must be volatile.
alter function public.get_session_tasks(uuid) volatile;

-- ══ The counts ═══════════════════════════════════════════════════════════

-- Today's quizzes and questions as the student sees them: delivered only. A quiz counts once any of its tasks is delivered.
create function private.practice_today(p_user uuid)
returns table (quizzes int, questions int)
language sql
stable
set search_path = ''
as $$
  with day as (select private.warsaw_day_start() as start)
  select
    (select count(*)::int from public.training_sessions s
      where s.user_id = p_user and s.started_at >= (select start from day) and private.session_counts(s.kind, s.mode)
        and exists (select 1 from public.session_tasks x where x.session_id = s.id and x.delivered_at is not null)),
    (select count(*)::int from public.session_tasks st join public.training_sessions s on s.id = st.session_id
      where s.user_id = p_user and st.delivered_at is not null
        and ((private.session_counts(s.kind, s.mode) and s.started_at >= (select start from day))
             or (st.added and s.mode <> 'exam' and st.created_at >= (select start from day))));
$$;

-- p_questions more questions today, and a new quiz when p_new_quiz. Delivered counts, plus starts still waiting for
-- their fetch (under 10 minutes old). A new quiz first deletes the student's counting sessions left undelivered
-- for 10 minutes or more: the student never got them.
create or replace function private.check_practice_limits(p_user uuid, p_questions int, p_new_quiz boolean)
returns void
language plpgsql
volatile
set search_path = ''
as $$
declare
  lim record;
  day_start timestamptz := private.warsaw_day_start();
  today record;
  pending_quizzes int;
  pending_questions int;
begin
  if p_new_quiz then
    delete from public.training_sessions s
    where s.user_id = p_user and private.session_counts(s.kind, s.mode) and s.started_at < now() - interval '10 minutes'
      and not exists (select 1 from public.session_tasks x where x.session_id = s.id and x.delivered_at is not null)
      and not exists (select 1 from public.attempts a where a.session_id = s.id);
  end if;

  select * into lim from private.plan_limits(private.user_plan(p_user));
  select * into today from private.practice_today(p_user);
  select count(distinct s.id)::int, count(st.id)::int into pending_quizzes, pending_questions
  from public.training_sessions s join public.session_tasks st on st.session_id = s.id
  where s.user_id = p_user and private.session_counts(s.kind, s.mode) and s.started_at >= greatest(day_start, now() - interval '10 minutes')
    and st.delivered_at is null
    and not exists (select 1 from public.session_tasks x where x.session_id = s.id and x.delivered_at is not null);

  if p_new_quiz and today.quizzes + pending_quizzes + 1 > lim.quizzes_daily then perform private.fail_limit('daily_quiz_limit'); end if;
  if today.questions + pending_questions + p_questions > lim.questions_daily then perform private.fail_limit('daily_question_limit'); end if;
end;
$$;

revoke execute on function
  private.session_tasks_payload(uuid),
  private.practice_today(uuid),
  private.check_practice_limits(uuid, int, boolean)
from public, anon, authenticated;

revoke execute on function private.get_session_tasks(uuid) from public, anon;
grant execute on function private.get_session_tasks(uuid) to authenticated;
