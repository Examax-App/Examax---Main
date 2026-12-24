-- SEC2 item 11 (21 Dec 2026): a student's training starts and opened tasks are counted one at a time.
-- start_session counted the day's trainings and tasks without a lock, so two starts at the same moment both saw room for
-- one and both got it. The lock is taken before anything is read, in the check these three actions begin with, so it is
-- always the first one and can't wait in a circle. Per student; other students never wait.
do $migration$
declare
  body text := pg_get_functiondef('private.check_action_rate(uuid, text)'::regprocedure);
  old constant text := $$begin
  if p_action = 'start_session' then$$;
begin
  if (length(body) - length(replace(body, old, ''))) / length(old) <> 1 then
    raise exception 'private.check_action_rate is not as expected';
  end if;
  execute replace(body, old, $$begin
  if p_action in ('start_session', 'add_task', 'session_task') then
    perform pg_advisory_xact_lock(hashtext('practice:' || p_user::text));
  end if;
  if p_action = 'start_session' then$$);
end;
$migration$;
