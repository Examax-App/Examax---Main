-- E4 account state 3 (2 Dec 2026): an onboarding left mid-way resumes where it stopped.
-- profiles.onboarding_draft holds { step, answers } (no name, no e-mail), at most 4 KB, written by the student for their
-- own row only (RLS "own profile" policies + a column grant). It is cleared whenever the onboarding isn't pending.
-- SCHEMA.md §4 profiles.

alter table public.profiles add column onboarding_draft jsonb;

alter table public.profiles add constraint profiles_onboarding_draft_shape
  check (onboarding_draft is null or (jsonb_typeof(onboarding_draft) = 'object' and pg_column_size(onboarding_draft) <= 4096));

grant update (onboarding_draft) on public.profiles to authenticated;

create function private.clear_onboarding_draft()
  returns trigger
  language plpgsql
  set search_path = ''
as $$
begin
  if new.onboarding_state <> 'pending' then
    new.onboarding_draft := null;
  end if;
  return new;
end;
$$;

revoke all on function private.clear_onboarding_draft() from public, anon, authenticated;

create trigger profiles_clear_onboarding_draft
  before update on public.profiles
  for each row execute function private.clear_onboarding_draft();
