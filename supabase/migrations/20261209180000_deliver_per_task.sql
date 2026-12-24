-- A question counts when it is shown (brief L, 9 Dec 2026; docs/database/SCHEMA.md §6).
--
-- The rule stays the user's of 21 Nov (20261121113832_delivered_tasks): a question counts once it is delivered,
-- not when the session is created and not when it is answered. What changes is the delivery: the practice now
-- fetches one task at a time (the one on screen, and the next one ahead), so a question the student never reached
-- is never delivered and never counts.
--
-- - get_session_task(session, position): one task of the student's own session, marked delivered the first time.
--   Owner only; content only, no key or solution before an attempt (as get_session_tasks). A position outside the
--   session is refused (EX404 unknown_position). A first delivery in a counting session (or of an added task, as
--   today) is refused at the day's limit (EX429 daily_question_limit, with resets_at): possible only with several
--   quizzes open at once, since start_session already checks the count against what is left today. After the
--   session ends, a task never delivered stays undelivered (EX410 session_finished).
-- - review_mistakes(subject): the student's verified mistakes (private.is_verified_mistake), newest first, at most
--   60, for "Powtórz błędy" where this browser holds none: a review of exactly these never counts (start_session).
-- - Unchanged: get_session_tasks (a simulation sitting still takes its whole sheet), the counts
--   (private.practice_today), the start check and the 10-minute hold for unfetched starts.

-- ══ get_session_task ════════════════════════════════════════════════════

create function private.get_session_task(p_session_id uuid, p_position int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.training_sessions;
  st public.session_tasks;
  lim record;
  today record;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  -- The session's row, locked: two fetches of the same session can't both pass the limit.
  select * into s from public.training_sessions where id = p_session_id for update;
  if s.id is null then perform private.fail('EX404', 'unknown_session'); end if;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;

  select * into st from public.session_tasks where session_id = s.id and position = p_position;
  if st.id is null then perform private.fail('EX404', 'unknown_position'); end if;

  if st.delivered_at is null then
    if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
    if private.session_counts(s.kind, s.mode) or (st.added and s.mode <> 'exam') then
      select * into lim from private.plan_limits(private.user_plan(uid));
      select * into today from private.practice_today(uid);
      if today.questions + 1 > lim.questions_daily then perform private.fail_limit('daily_question_limit'); end if;
    end if;
    update public.session_tasks set delivered_at = now() where id = st.id;
  end if;

  -- The same payload as get_session_tasks (no key, no solution), for this one row.
  return (select x from jsonb_array_elements(private.session_tasks_payload(s.id)) x where (x ->> 'session_task_id')::uuid = st.id);
end;
$$;

create function public.get_session_task(p_session_id uuid, p_position int)
returns jsonb
language sql
volatile
security invoker
set search_path = ''
as $$ select private.get_session_task(p_session_id, p_position) $$;

revoke execute on function private.get_session_task(uuid, int), public.get_session_task(uuid, int) from public, anon;
grant execute on function private.get_session_task(uuid, int), public.get_session_task(uuid, int) to authenticated;

-- ══ review_mistakes ══════════════════════════════════════════════════════

-- The student's own verified mistakes: tasks whose latest graded answer (any copy) is wrong, still published, in the
-- subject when given. Newest mistake first, at most 60 (the largest quiz); each with its subject's code.
create function private.review_mistakes(p_subject text default null)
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
  if p_subject is not null and char_length(p_subject) > 16 then perform private.fail('EX422', 'unknown_subject'); end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('task_id', m.task_id, 'subject', m.subject) order by m.at desc), '[]'::jsonb)
    from (
      select a.task_id, sj.code as subject, max(a.created_at) as at
      from public.attempts a
      join public.tasks t on t.id = a.task_id and t.status = 'published'
      join public.papers p on p.id = t.paper_id and p.status = 'published'
      join public.subjects sj on sj.id = p.subject_id
      where a.user_id = uid and a.status = 'graded' and a.correct = false
        and (p_subject is null or sj.code = p_subject)
        and private.is_verified_mistake(uid, a.task_id)
      group by a.task_id, sj.code
      order by max(a.created_at) desc
      limit 60
    ) m
  );
end;
$$;

create function public.review_mistakes(p_subject text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.review_mistakes(p_subject) $$;

revoke execute on function private.review_mistakes(text), public.review_mistakes(text) from public, anon;
grant execute on function private.review_mistakes(text), public.review_mistakes(text) to authenticated;
