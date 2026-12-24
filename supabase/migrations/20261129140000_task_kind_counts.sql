-- The builder's "Zadania" chips with what the bank holds per kind (2026-11-29, round E5 #6). docs/database/SCHEMA.md §4a.
-- Counted exactly as topic_task_total counts "Dostępne" (20261125160000): published, canonical, the exam's, the chosen
-- difficulty, the topics (none: a reading group once), grouped by the app's four kinds:
--   choice  ← closed_single, closed_multi, true_false, match ("Zamknięte")
--   text    ← open_short                                  ("Krótka odpowiedź")
--   numeric ← numeric                                     ("Obliczeniowe")
--   open    ← open_long                                   ("Otwarte")

create function private.topic_task_kinds(p_exams text[], p_subject text, p_topic_keys text[], p_difficulty text default null)
returns jsonb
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
    with picked as (
      select t.id, t.group_id,
             case t.type
               when 'numeric' then 'numeric'
               when 'open_short' then 'text'
               when 'open_long' then 'open'
               else 'choice'
             end as kind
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
    ),
    counted as (
      -- Without topics a practice takes one task per reading group (pick_tasks): a group counts once per kind.
      select kind, case when cardinality(coalesce(p_topic_keys, '{}')) = 0 then count(distinct coalesce(group_id, id)) else count(*) end::int as total
      from picked group by kind
    )
    select jsonb_build_object(
      'choice', coalesce((select total from counted where kind = 'choice'), 0),
      'text', coalesce((select total from counted where kind = 'text'), 0),
      'numeric', coalesce((select total from counted where kind = 'numeric'), 0),
      'open', coalesce((select total from counted where kind = 'open'), 0))
  );
end;
$$;

create function public.topic_task_kinds(p_exams text[], p_subject text, p_topic_keys text[] default '{}', p_difficulty text default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.topic_task_kinds(p_exams, p_subject, p_topic_keys, p_difficulty) $$;

revoke execute on function private.topic_task_kinds(text[], text, text[], text), public.topic_task_kinds(text[], text, text[], text) from public, anon;
grant execute on function private.topic_task_kinds(text[], text, text[], text), public.topic_task_kinds(text[], text, text[], text) to authenticated;
