-- Difficulty follows one rule (docs/database/SCHEMA.md §3): without a reason in
-- checks.difficulty_basis a task always has its default level
-- (private.default_difficulty), whatever was written; with one, the written
-- level stays. So the import never has to name a level, and an override is the
-- level plus its reason, written together (pnpm cke:verify).
-- The column default only lets an insert leave the level out; the trigger
-- replaces it.

create or replace function private.set_task_difficulty()
returns trigger
language plpgsql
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

alter table public.tasks alter column difficulty set default 'medium';
