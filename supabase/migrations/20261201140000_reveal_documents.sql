-- The reveal carries the task's CKE documents (round E7, 1 Dec 2026): the sheet's source captions link to the paper's own
-- zasady, transkrypcja, or (for an informator or zbiór task) the publication itself, on cke.gov.pl. Links only, from
-- paper_documents (whose url is already checked to be https://cke.gov.pl/…), and only with the reveal, as the key is.
-- Otherwise reveal_payload is as in 20261126100000_option_mistakes.

create or replace function private.reveal_payload(p_task uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with t0 as (
    select t.id, t.group_id, t.paper_id, coalesce(t.duplicate_of, t.id) as canonical from public.tasks t where t.id = p_task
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
    ),
    -- One link per kind (the first by sort_order, then part): {"zasady": url, "transkrypcja": url, "arkusz": url}.
    'documents', (
      select coalesce(jsonb_object_agg(d.kind, d.url), '{}'::jsonb)
      from (
        select distinct on (pd.kind) pd.kind, pd.url
        from public.paper_documents pd
        where pd.paper_id = t0.paper_id and pd.kind in ('zasady', 'transkrypcja', 'arkusz') and pd.url ~ '^https://cke\.gov\.pl/'
        order by pd.kind, pd.sort_order, pd.part nulls first
      ) d
    )
  )
  from t0
  join public.task_solutions s on s.task_id = t0.id
  left join public.task_explanations e on e.task_id = t0.id and e.status = 'published';
$$;
