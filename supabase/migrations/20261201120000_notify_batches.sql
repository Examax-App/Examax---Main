-- The notifications' sender in batches (round E3, 1 Dec 2026). docs/database/SCHEMA.md §4d.
-- One query per tick instead of one per student: who already answered a task since a moment (reminders skip them), and
-- each Max student's week (the Monday summary). Counts only. The server's key only: no student can call them.

create function private.notify_studied(p_users uuid[], p_since timestamptz)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from unnest(p_users) as u (id)
  where exists (select 1 from public.attempts a where a.user_id = u.id and a.created_at >= p_since);
$$;

create function private.notify_weeks(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, answered int, correct int)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, count(a.id)::int, (count(a.id) filter (where a.correct))::int
  from unnest(p_users) as u (id)
  left join public.attempts a on a.user_id = u.id and a.is_first and a.created_at >= p_since and a.created_at < p_until
  group by u.id;
$$;

create function public.notify_studied(p_users uuid[], p_since timestamptz)
returns setof uuid
language sql
stable
security invoker
set search_path = ''
as $$ select private.notify_studied(p_users, p_since) $$;

create function public.notify_weeks(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, answered int, correct int)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.notify_weeks(p_users, p_since, p_until) $$;

revoke execute on function private.notify_studied(uuid[], timestamptz), public.notify_studied(uuid[], timestamptz),
  private.notify_weeks(uuid[], timestamptz, timestamptz), public.notify_weeks(uuid[], timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function private.notify_studied(uuid[], timestamptz), public.notify_studied(uuid[], timestamptz),
  private.notify_weeks(uuid[], timestamptz, timestamptz), public.notify_weeks(uuid[], timestamptz, timestamptz)
  to service_role;
