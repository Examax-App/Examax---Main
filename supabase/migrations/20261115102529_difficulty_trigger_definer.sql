-- The difficulty trigger runs as its owner (docs/database/SCHEMA.md §3).
--
-- private.set_task_difficulty calls private.default_difficulty, which no
-- client role may execute. Run as the writer (the import's service_role), the
-- trigger failed with "permission denied for schema private". As a definer
-- function it reads the paper's subject and computes the default itself; it
-- still has no grant, so nothing can call it except the trigger.

create or replace function private.set_task_difficulty()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  subject text;
begin
  if new.difficulty is null or not coalesce(new.checks ? 'difficulty_basis', false) then
    select s.code into subject from public.papers p join public.subjects s on s.id = p.subject_id where p.id = new.paper_id;
    new.difficulty := private.default_difficulty(new.type, new.max_points, subject, new.content_md);
  end if;
  return new;
end;
$$;

revoke execute on function private.set_task_difficulty() from public, anon, authenticated;
