-- The builder's "Dostępne: N" and its "Brak zadań" greying, at the chosen difficulty (2026-11-25, director). Before,
-- both ignored the difficulty, and topic_task_total counted every task of a reading group, while private.pick_tasks
-- takes one task per group when no topic is chosen: "Trudny" offered 20 and a practice started with 4. Now both take
-- `p_difficulty` (null or 'mixed' = every level) and count what start_session can deliver (pick_tasks' filter; tasks
-- held by the student's own running simulation and the client's exclude list aside). docs/database/SCHEMA.md §4a.

drop function public.topic_task_total(text[], text, text[]);
drop function private.topic_task_total(text[], text, text[]);
drop function public.topic_task_counts(text, text);
drop function private.topic_task_counts(text, text);

create function private.topic_task_total(p_exams text[], p_subject text, p_topic_keys text[], p_difficulty text default null)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_exams is null or cardinality(p_exams) not between 1 and 5
     or exists (select 1 from unnest(p_exams) x where x is null or char_length(x) > 20)
     or p_subject is null or char_length(p_subject) > 20
     or cardinality(coalesce(p_topic_keys, '{}')) > 50
     or exists (select 1 from unnest(coalesce(p_topic_keys, '{}')) k where k is null or char_length(k) > 120)
     or (p_difficulty is not null and p_difficulty not in ('mixed', 'easy', 'medium', 'hard')) then
    perform private.fail('EX422', 'invalid_filters');
  end if;
  return (
    -- Without topics a practice takes one task per reading group (pick_tasks), so a group counts once.
    select case when cardinality(coalesce(p_topic_keys, '{}')) = 0 then count(distinct coalesce(t.group_id, t.id)) else count(*) end::int
    from public.tasks t
    join public.papers p on p.id = t.paper_id
    join public.exams e on e.id = p.exam_id
    join public.subjects s on s.id = p.subject_id
    where s.code = p_subject
      and t.status = 'published' and p.status = 'published' and t.duplicate_of is null
      and (e.code = any (p_exams) or e.kind = any (p_exams))
      and (p_difficulty is null or p_difficulty = 'mixed' or t.difficulty::text = p_difficulty)
      and (cardinality(coalesce(p_topic_keys, '{}')) = 0 or exists (
        select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
        where tt.task_id = t.id and exists (select 1 from unnest(p_topic_keys) k where tp.key = k or tp.key like k || '.%')
      ))
  );
end;
$$;

create function public.topic_task_total(p_exams text[], p_subject text, p_topic_keys text[] default '{}', p_difficulty text default null)
returns int
language sql
stable
security invoker
set search_path = ''
as $$ select private.topic_task_total(p_exams, p_subject, p_topic_keys, p_difficulty) $$;

create function private.topic_task_counts(p_exam text, p_subject text, p_difficulty text default null)
returns table (topic_key text, published int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_exam is null or char_length(p_exam) > 20 or p_subject is null or char_length(p_subject) > 20
     or (p_difficulty is not null and p_difficulty not in ('mixed', 'easy', 'medium', 'hard')) then
    perform private.fail('EX422', 'invalid_filters');
  end if;
  return query
    select tp.key, count(distinct t.id)::int
    from public.topics tp
    join public.subjects s on s.id = tp.subject_id and s.code = p_subject
    left join public.topics tag on tag.id = tp.id or (tag.kind = 'concept' and tag.parent_id = tp.id)
    left join public.task_topics tt on tt.topic_id = tag.id
    left join public.tasks t on t.id = tt.task_id and t.status = 'published' and t.duplicate_of is null
      and (p_difficulty is null or p_difficulty = 'mixed' or t.difficulty::text = p_difficulty)
      and exists (
        select 1 from public.papers p join public.exams e on e.id = p.exam_id
        where p.id = t.paper_id and p.status = 'published' and p.subject_id = s.id and (e.code = p_exam or e.kind = p_exam)
      )
    where tp.kind = 'topic'
    group by tp.key
    order by tp.key;
end;
$$;

create function public.topic_task_counts(p_exam text, p_subject text, p_difficulty text default null)
returns table (topic_key text, published int)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.topic_task_counts(p_exam, p_subject, p_difficulty) $$;

revoke execute on function
  private.topic_task_total(text[], text, text[], text), public.topic_task_total(text[], text, text[], text),
  private.topic_task_counts(text, text, text), public.topic_task_counts(text, text, text)
from public, anon;
grant execute on function
  private.topic_task_total(text[], text, text[], text), public.topic_task_total(text[], text, text[], text),
  private.topic_task_counts(text, text, text), public.topic_task_counts(text, text, text)
to authenticated;
