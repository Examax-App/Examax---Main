-- Simulations per level (2026-11-26, the user via the director, round B1): Egzamin ósmoklasisty and Matura podstawowa
-- keep the two newest complete main-session exam papers per subject, Matura rozszerzona only the newest one (15 in
-- all: E8 6, PP 6, PR 3). Older papers stay in the bank for practice; a sitting under way carries on. Only the count
-- per exam code changes from 20261125140000_simulations_main_session. docs/database/SCHEMA.md §5.
create or replace function private.simulation_paper_ids()
returns setof uuid
language sql
stable
set search_path = ''
as $$
  select ranked.id
  from (
    select p.id, e.code, row_number() over (partition by p.exam_id, p.subject_id order by p.held_on desc nulls last, p.year desc, p.slug desc) as n
    from public.papers p
    join public.exams e on e.id = p.exam_id
    where p.status = 'published'
      and p.source_kind = 'exam'
      and p.session = 'main'
      and exists (select 1 from public.tasks t where t.paper_id = p.id)
      and not exists (select 1 from public.tasks t where t.paper_id = p.id and t.status <> 'published')
  ) ranked
  where ranked.n <= case when ranked.code = 'mr' then 1 else 2 end;
$$;

revoke execute on function private.simulation_paper_ids() from public, anon, authenticated;
