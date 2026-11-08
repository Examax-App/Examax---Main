-- Gives every existing account its profile and plan rows (docs/database/SCHEMA.md §4).
-- For production, where accounts exist before these tables do. Idempotent:
-- running it again changes nothing.

insert into public.profiles (id)
select u.id from auth.users u
on conflict (id) do nothing;

insert into public.user_plans (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;
