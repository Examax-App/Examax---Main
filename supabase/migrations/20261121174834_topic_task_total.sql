-- B4a (round 2026-11-21): the builder's "Dostępne: N". topic_task_counts gives one count per topic, but a task is
-- often tagged with two or three topics, so summing them overstates what a practice can hold. topic_task_total
-- counts each task once: published canonical tasks of a subject in the given exam codes, within the chosen topics
-- (matched as private.pick_tasks matches them: the key itself or anything under it), or the whole subject when
-- no topic is given. Counts only; never a task. docs/database/SCHEMA.md §4a.

create function private.topic_task_total(p_exams text[], p_subject text, p_topic_keys text[])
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
     or exists (select 1 from unnest(coalesce(p_topic_keys, '{}')) k where k is null or char_length(k) > 120) then
    perform private.fail('EX422', 'invalid_filters');
  end if;
  return (
    select count(*)::int
    from public.tasks t
    join public.papers p on p.id = t.paper_id
    join public.exams e on e.id = p.exam_id
    join public.subjects s on s.id = p.subject_id
    where s.code = p_subject
      and t.status = 'published' and p.status = 'published' and t.duplicate_of is null
      and (e.code = any (p_exams) or e.kind = any (p_exams))
      and (cardinality(coalesce(p_topic_keys, '{}')) = 0 or exists (
        select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
        where tt.task_id = t.id and exists (select 1 from unnest(p_topic_keys) k where tp.key = k or tp.key like k || '.%')
      ))
  );
end;
$$;

create function public.topic_task_total(p_exams text[], p_subject text, p_topic_keys text[] default '{}')
returns int
language sql
stable
security invoker
set search_path = ''
as $$ select private.topic_task_total(p_exams, p_subject, p_topic_keys) $$;

revoke execute on function private.topic_task_total(text[], text, text[]), public.topic_task_total(text[], text, text[]) from public, anon;
grant execute on function private.topic_task_total(text[], text, text[]), public.topic_task_total(text[], text, text[]) to authenticated;
