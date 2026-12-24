-- SEC2 item 9 (21 Dec 2026): another student's session or task answers exactly as one that doesn't exist.
-- Before, 'EX403 not_own_session' told the caller that the id is real. Only the refusal's words change in these six
-- functions; the ownership check, everything after it, and the grants stay as they were.
do $migration$
declare
  f record;
  body text;
  old constant text := $$perform private.fail('EX403', 'not_own_session')$$;
begin
  for f in
    select * from (values
      ('private.add_session_task(uuid, integer)', 'unknown_session'),
      ('private.finish_session(uuid, text)', 'unknown_session'),
      ('private.get_session_task(uuid, integer)', 'unknown_session'),
      ('private.session_tasks_payload(uuid)', 'unknown_session'),
      ('private.get_hint(uuid, integer)', 'unknown_session_task'),
      ('private.submit_attempt(uuid, jsonb, text, integer)', 'unknown_session_task')
    ) v(signature, word)
  loop
    body := pg_get_functiondef(f.signature::regprocedure);
    if (length(body) - length(replace(body, old, ''))) / length(old) <> 1 then
      raise exception '% does not have the old refusal exactly once', f.signature;
    end if;
    execute replace(body, old, format('perform private.fail(%L, %L)', 'EX404', f.word));
  end loop;
end;
$migration$;
