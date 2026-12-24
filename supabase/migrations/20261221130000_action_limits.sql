-- SEC2 item 6 (21 Dec 2026): a limit per student and minute on what the Data API lets them write, however they call it.
-- The app's own routes have theirs; this one also holds for a call straight to the database. Not limited here: functions
-- that only read (they run read-only, so they can't count, and see the student's own rows or public numbers), and
-- start_session, submit_attempt, set_topic_prefs and consume_ai_session, which count their own rows.

-- ══ The counter: one row per student, action and minute ════════════════════

-- Only the last day's searches are in it; they start again from nothing.
delete from private.rate_events;
alter table private.rate_events add column hits integer not null default 1;
drop index private.rate_events_user_action_created_idx;
create unique index rate_events_user_action_created_idx on private.rate_events (user_id, action, created_at);

create or replace function private.check_action_rate(p_user uuid, p_action text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  cap int;
  n int;
begin
  if p_action = 'start_session' then
    if (select count(*) from public.training_sessions s where s.user_id = p_user and s.started_at > now() - interval '1 minute') >= 20
       or (select count(*) from public.training_sessions s where s.user_id = p_user and s.started_at > now() - interval '1 day') >= 200 then
      perform private.fail('EX429', 'rate_limited');
    end if;
    return;
  end if;
  cap := case p_action
    when 'search' then 30
    when 'add_task' then 30
    when 'agent' then 60
    when 'finish' then 60
    when 'hint' then 60
    when 'session_task' then 120
    when 'session_tasks' then 60
    when 'write:exam_profiles' then 60
    when 'write:push_subscriptions' then 30
    -- What the app keeps while offline is sent at once, up to 500 changes (lib/dashboard/sync.ts), and a refused one is
    -- lost: these stay above that.
    when 'memory' then 600
    when 'self_mark' then 600
    else case when p_action like 'write:%' then 600 end
  end;
  if cap is null then perform private.fail('EX422', 'unknown_action'); end if;
  insert into private.rate_events as r (user_id, action, created_at) values (p_user, p_action, date_trunc('minute', now()))
  on conflict (user_id, action, created_at) do update set hits = r.hits + 1
  returning r.hits into n;
  if n > cap then perform private.fail('EX429', 'rate_limited'); end if;
  if n = 1 then
    delete from private.rate_events r where r.user_id = p_user and r.action = p_action and r.created_at < now() - interval '1 hour';
  end if;
end;
$$;

-- ══ The functions a student can call ═══════════════════════════════════════

-- One line each, put into the function as it stands, right after it knows who calls. The migration stops if the line it
-- goes after isn't there exactly once.
do $do$
declare
  f record;
  def text;
  signed_in constant text := $l$if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;$l$;
begin
  for f in
    select * from (values
      ('private.get_session_task(uuid, integer)', 'session_task'),
      ('private.add_session_task(uuid, integer)', 'add_task'),
      ('private.get_hint(uuid, integer)', 'hint'),
      ('private.finish_session(uuid, text)', 'finish'),
      ('private.self_mark(uuid, integer)', 'self_mark'),
      ('private.add_memory(text, text, uuid, uuid)', 'memory'),
      ('private.put_memory(uuid, text, text, text, text, uuid)', 'memory'),
      ('private.create_tutor_agent(text, text, text, text, text[], text, uuid)', 'agent')
    ) v(name, action)
  loop
    def := pg_get_functiondef(f.name::regprocedure);
    if (length(def) - length(replace(def, signed_in, ''))) <> length(signed_in) then raise exception '% has no single sign-in check', f.name; end if;
    execute replace(def, signed_in, signed_in || format(E'\n  perform private.check_action_rate(uid, %L);', f.action));
  end loop;
  def := pg_get_functiondef('private.get_session_tasks(uuid)'::regprocedure);
  if position('payload := private.session_tasks_payload(p_session_id);' in def) = 0 then raise exception 'get_session_tasks has changed'; end if;
  execute replace(def, 'payload := private.session_tasks_payload(p_session_id);',
    E'payload := private.session_tasks_payload(p_session_id);\n  perform private.check_action_rate((select auth.uid()), ''session_tasks'');');
end;
$do$;

-- ══ The tables a student can write to ══════════════════════════════════════

-- Before the statement, so a refused one changes nothing. Only a student's own statement counts, never what a function
-- or the server writes for them (their role isn't "authenticated").
create function private.check_write_rate()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then perform private.check_action_rate((select auth.uid()), 'write:' || tg_table_name); end if;
  return null;
end;
$$;
revoke execute on function private.check_write_rate() from public, anon, authenticated;

do $do$
declare
  t text;
begin
  foreach t in array array['ai_chats', 'ai_messages', 'exam_profiles', 'notifications', 'practice_templates', 'profiles', 'push_subscriptions',
                           'saved_tasks', 'session_tasks', 'simulation_notes', 'training_sessions', 'tutor_agents', 'tutor_memory', 'user_settings'] loop
    execute format('create trigger %I before insert or update or delete on public.%I for each statement when (current_user = ''authenticated'') execute function private.check_write_rate()', t || '_write_rate', t);
  end loop;
end;
$do$;
