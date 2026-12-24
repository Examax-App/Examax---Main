-- E9b (9 Dec 2026): the surname is kept on the server, beside first_name, so it follows the student to every device.
-- profiles.last_name is optional, at most 60 characters after trimming, and written by the student for their own row
-- only (the "own profile" RLS policies + a column grant, as first_name). SCHEMA.md §4 profiles.

alter table public.profiles add column last_name text;

alter table public.profiles add constraint profiles_last_name_length
  check (last_name is null or char_length(btrim(last_name)) <= 60);

grant update (last_name) on public.profiles to authenticated;
