-- E2 (round 2026-11-21b): rows the app creates keep the id the app gave them, so a browser writing through never has to
-- rewire its references (a chat's tutor, a memory item) after the server answers. The two capped RPCs take an optional
-- id; without one they behave as before. A note may be inserted with its own id. docs/database/SCHEMA.md §4b.

drop function public.create_tutor_agent(text, text, text, text, text[], text);
drop function private.create_tutor_agent(text, text, text, text, text[], text);

create function private.create_tutor_agent(p_name text, p_face text, p_color text default null, p_purpose text default '', p_permissions text[] default '{}', p_tone text default null, p_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  cap int;
  created uuid;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  perform pg_advisory_xact_lock(hashtext('tutor_agents:' || uid::text));
  select l.tutor_agents into cap from private.ai_limits(private.user_plan(uid)) l;
  if (select count(*) from public.tutor_agents a where a.user_id = uid) >= cap then
    perform private.fail('EX429', 'agent_limit');
  end if;
  insert into public.tutor_agents (id, user_id, name, face, color, purpose, permissions, tone)
  values (coalesce(p_id, gen_random_uuid()), uid, p_name, p_face, p_color, coalesce(p_purpose, ''), coalesce(p_permissions, '{}'), p_tone)
  returning id into created;
  return created;
end;
$$;

create function public.create_tutor_agent(p_name text, p_face text, p_color text default null, p_purpose text default '', p_permissions text[] default '{}', p_tone text default null, p_id uuid default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.create_tutor_agent(p_name, p_face, p_color, p_purpose, p_permissions, p_tone, p_id) $$;

drop function public.add_memory(text, text, uuid);
drop function private.add_memory(text, text, uuid);
drop function private.save_memory(uuid, text, text, uuid);

-- As E1, with the item's own id when the app gives one.
create function private.save_memory(p_user uuid, p_section text, p_text text, p_exam_profile uuid default null, p_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cap int;
  saved uuid;
begin
  select l.memory_items into cap from private.ai_limits(private.user_plan(p_user)) l;
  if cap = 0 then perform private.fail('EX403', 'memory_not_in_plan'); end if;
  perform pg_advisory_xact_lock(hashtext('tutor_memory:' || p_user::text));
  if (select count(*) from public.tutor_memory m where m.user_id = p_user) >= cap then
    perform private.fail('EX429', 'memory_full');
  end if;
  insert into public.tutor_memory (id, user_id, exam_profile_id, section, text)
  values (coalesce(p_id, gen_random_uuid()), p_user, p_exam_profile, p_section, p_text)
  returning id into saved;
  return saved;
end;
$$;

create function private.add_memory(p_section text, p_text text, p_exam_profile uuid default null, p_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  return private.save_memory(uid, p_section, p_text, p_exam_profile, p_id);
end;
$$;

create function public.add_memory(p_section text, p_text text, p_exam_profile uuid default null, p_id uuid default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.add_memory(p_section, p_text, p_exam_profile, p_id) $$;

grant insert (id) on public.simulation_notes to authenticated;

revoke execute on function
  private.save_memory(uuid, text, text, uuid, uuid)
from public, anon, authenticated;

revoke execute on function
  private.create_tutor_agent(text, text, text, text, text[], text, uuid),
  private.add_memory(text, text, uuid, uuid),
  public.create_tutor_agent(text, text, text, text, text[], text, uuid),
  public.add_memory(text, text, uuid, uuid)
from public, anon;

grant execute on function
  private.create_tutor_agent(text, text, text, text, text[], text, uuid),
  private.add_memory(text, text, uuid, uuid),
  public.create_tutor_agent(text, text, text, text, text[], text, uuid),
  public.add_memory(text, text, uuid, uuid)
to authenticated;

grant execute on function private.save_memory(uuid, text, text, uuid, uuid) to service_role;
