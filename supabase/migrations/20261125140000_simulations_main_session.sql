-- Simulations are main-session papers only (2026-11-25, director): a June "termin dodatkowy" or a resit paper never
-- pushes that year's May paper out of the newest two. It stays in the bank for practice. Only the session filter changes
-- from 20261125120000_newest_simulations.
create or replace function private.simulation_paper_ids()
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select ranked.id
  from (
    select p.id, row_number() over (partition by p.exam_id, p.subject_id order by p.held_on desc nulls last, p.year desc, p.slug desc) as n
    from public.papers p
    where p.status = 'published'
      and p.source_kind = 'exam'
      and p.session = 'main'
      and exists (select 1 from public.tasks t where t.paper_id = p.id)
      and not exists (select 1 from public.tasks t where t.paper_id = p.id and t.status <> 'published')
  ) ranked
  where ranked.n <= 2;
$$;

revoke execute on function private.simulation_paper_ids() from public, anon, authenticated;
