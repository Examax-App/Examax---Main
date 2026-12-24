-- PR2 (16 Dec 2026): the Max weekly summary's "temat do powtórki" is a curriculum topic, the one the roadmap shows.
-- Tags are mostly concepts under a topic (math.liczby.potegi-i-pierwiastki.dzialania-na-potegach), so grouping by the
-- tag itself almost never reached two answers and named a concept when it did. Each tag now rolls up to its topic (the
-- key's first three segments); an answer counts once per topic. The rest is as before (20261208120000): at least two
-- first answers in the topic, the lowest share correct, then the most answered. Grants are kept (create or replace).

create or replace function private.notify_week_topics(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, topics int, weakest_topic text)
language sql
stable
security definer
set search_path = ''
as $$
  -- Each tag rolled up to its curriculum topic (the key's first three segments), the topic the roadmap shows. An answer
  -- counts once per topic, however many of its tags fall under it.
  with tagged as (
    select distinct a.id as attempt_id, a.user_id, a.correct, t.id as topic_id, t.name
    from public.attempts a
    join public.task_topics tt on tt.task_id = a.task_id
    join public.topics tag on tag.id = tt.topic_id
    join public.topics t on t.key = split_part(tag.key, '.', 1) || '.' || split_part(tag.key, '.', 2) || '.' || split_part(tag.key, '.', 3)
    where a.user_id = any (p_users) and a.is_first and a.created_at >= p_since and a.created_at < p_until
  ), per_topic as (
    select tagged.user_id, tagged.topic_id, tagged.name, count(*) as answered, count(*) filter (where tagged.correct) as correct
    from tagged
    group by tagged.user_id, tagged.topic_id, tagged.name
  )
  select
    u.id,
    (select count(*)::int from per_topic p where p.user_id = u.id),
    (
      select p.name
      from per_topic p
      where p.user_id = u.id and p.answered >= 2
      order by p.correct::numeric / p.answered, p.answered desc, p.name
      limit 1
    )
  from unnest(p_users) as u (id);
$$;
