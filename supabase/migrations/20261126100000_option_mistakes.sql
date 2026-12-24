-- Explanations by the option the student chose (2026-11-26, director, round A4): a closed task's "Gdzie był błąd"
-- shows the line for the option picked, not the first common mistake. task_explanations.option_mistakes holds
-- one line per wrong option ({"B": "…", "C": "…"}), closed tasks only; `mistakes` stays for open tasks.
-- Locked like the rest of the row: out only through the reveal, after an attempt. docs/database/SCHEMA.md §3.

alter table public.task_explanations
  add column option_mistakes jsonb not null default '{}'::jsonb
    check (jsonb_typeof(option_mistakes) = 'object');

comment on column public.task_explanations.option_mistakes is
  'Closed tasks: one line per wrong option, keyed by the option''s letter ({"B": "…"}). Shown only for the option the student chose.';

-- The reveal carries it next to `mistakes`. Same body as 20261114181001_bank_functions.sql otherwise.
create or replace function private.reveal_payload(p_task uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with t0 as (
    select t.id, t.group_id, coalesce(t.duplicate_of, t.id) as canonical from public.tasks t where t.id = p_task
  )
  select jsonb_build_object(
    'answer', s.answer,
    'criteria', s.criteria,
    'official_solution_md', s.official_solution_md,
    'explanation', case when e.task_id is null then null else jsonb_build_object(
      'hints', to_jsonb(e.hints),
      'steps', to_jsonb(e.steps),
      'mistakes', to_jsonb(e.mistakes),
      'option_mistakes', e.option_mistakes,
      'explanation_md', e.explanation_md,
      'why_md', e.why_md,
      'next_time_md', e.next_time_md,
      'written_by', e.written_by
    ) end,
    'transcript_md', (select tr.transcript_md from public.task_group_transcripts tr where tr.group_id = t0.group_id),
    'also', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'paper_slug', p.slug, 'source_kind', p.source_kind, 'cke_code', p.cke_code, 'year', p.year, 'number', o.number
        ) order by p.year, p.slug), '[]'::jsonb)
      from public.tasks o join public.papers p on p.id = o.paper_id
      where (o.id = t0.canonical or o.duplicate_of = t0.canonical) and o.id <> t0.id
        and o.status = 'published' and p.status = 'published'
    )
  )
  from t0
  join public.task_solutions s on s.task_id = t0.id
  left join public.task_explanations e on e.task_id = t0.id and e.status = 'published';
$$;
