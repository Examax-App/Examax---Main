-- "Zadania dziś" as the bank counts them (2026-11-25, director): the sidebar's row and the builder's limit line read
-- the student's practice today from the server instead of the local store. practice_today is the count the limit
-- check (private.check_practice_limits) enforces; this returns it with the plan's limits and when they come back.
-- Counts only, the caller's own. docs/database/SCHEMA.md §4a.

create function private.practice_usage()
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
    'plan', plan
  );
end;
$$;

create function public.practice_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.practice_usage() $$;

revoke execute on function private.practice_usage(), public.practice_usage() from public, anon;
grant execute on function private.practice_usage(), public.practice_usage() to authenticated;
