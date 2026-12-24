-- Brief N3 (8 Dec 2026): the Max weekly summary ("Postępy") names the week's topics and one next step.
-- Per student, from first attempts in the window: how many topics were practised, and the topic to go back to
-- (the weakest one with at least two answers, by share correct, then by most answered). Service role only, like
-- notify_weeks (20261201120000_notify_batches.sql).

create function private.notify_week_topics(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, topics int, weakest_topic text)
language sql
stable
security definer
set search_path = ''
as $$
  with per_topic as (
    select a.user_id, tt.topic_id, count(*) as answered, count(*) filter (where a.correct) as correct
    from public.attempts a
    join public.task_topics tt on tt.task_id = a.task_id
    where a.user_id = any (p_users) and a.is_first and a.created_at >= p_since and a.created_at < p_until
    group by a.user_id, tt.topic_id
  )
  select
    u.id,
    (select count(*)::int from per_topic p where p.user_id = u.id),
    (
      select t.name
      from per_topic p
      join public.topics t on t.id = p.topic_id
      where p.user_id = u.id and p.answered >= 2
      order by p.correct::numeric / p.answered, p.answered desc, t.name
      limit 1
    )
  from unnest(p_users) as u (id);
$$;

create function public.notify_week_topics(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, topics int, weakest_topic text)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.notify_week_topics(p_users, p_since, p_until) $$;

revoke execute on function private.notify_week_topics(uuid[], timestamptz, timestamptz), public.notify_week_topics(uuid[], timestamptz, timestamptz)
  from public, anon, authenticated;
grant execute on function private.notify_week_topics(uuid[], timestamptz, timestamptz), public.notify_week_topics(uuid[], timestamptz, timestamptz)
  to service_role;
