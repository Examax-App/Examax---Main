-- E4 (1 Dec 2026): two accounts on examax-dev never reach each other's data. Each Main account maps to its own
-- examax-dev user with the same id (lib/dashboard/data/account.server.ts); these checks are what keeps them apart:
-- the photo's storage folder, the profile, settings, plan and notifications.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

insert into auth.users (id, email) values
  ('e4aaaaaa-0000-4000-8000-00000000000a', 'e4-a@test.local'),
  ('e4aaaaaa-0000-4000-8000-00000000000b', 'e4-b@test.local');
insert into public.profiles (id) values ('e4aaaaaa-0000-4000-8000-00000000000a'), ('e4aaaaaa-0000-4000-8000-00000000000b') on conflict (id) do nothing;
insert into storage.objects (bucket_id, name, owner) values ('avatars', 'e4aaaaaa-0000-4000-8000-00000000000b/avatar-b.png', 'e4aaaaaa-0000-4000-8000-00000000000b');
insert into public.notifications (user_id, category, slot, title) values ('e4aaaaaa-0000-4000-8000-00000000000b', 'announcements', 'e4', 'B''s notice');

-- ══ As student A ═════════════════════════════════════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e4aaaaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);

-- The photo: written by the app's server only, after its own checks (SEC2).
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('avatars', 'e4aaaaaa-0000-4000-8000-00000000000a/avatar-a.png', 'e4aaaaaa-0000-4000-8000-00000000000a') $$, '42501', null, 'A can''t write a photo past the app, not even in A''s own folder');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('avatars', 'e4aaaaaa-0000-4000-8000-00000000000b/avatar-x.png', 'e4aaaaaa-0000-4000-8000-00000000000a') $$, '42501', null, 'A can''t put a photo in B''s folder');
select is((select count(*)::int from storage.objects where bucket_id = 'avatars' and name like 'e4aaaaaa-0000-4000-8000-00000000000b/%'), 0, 'A can''t see B''s photo');
update storage.objects set name = 'e4aaaaaa-0000-4000-8000-00000000000b/avatar-b2.png' where name = 'e4aaaaaa-0000-4000-8000-00000000000b/avatar-b.png';
-- (A delete goes through the Storage API, which runs the same "own avatar can be removed" policy: B's row is invisible to A, so there is nothing to delete.)
select throws_ok($$ update public.profiles set avatar_path = 'e4aaaaaa-0000-4000-8000-00000000000b/avatar-b.png' where id = 'e4aaaaaa-0000-4000-8000-00000000000a' $$, '23514', null, 'A''s profile can''t point at B''s photo');

-- The rows: A reads and changes only A's.
select is((select count(*)::int from public.profiles where id = 'e4aaaaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s profile');
update public.profiles set first_name = 'Hacked' where id = 'e4aaaaaa-0000-4000-8000-00000000000b';
select is((select count(*)::int from public.user_settings where user_id = 'e4aaaaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s settings');
select is((select count(*)::int from public.user_plans where user_id = 'e4aaaaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s plan');
select throws_ok($$ update public.user_plans set plan = 'max' where user_id = 'e4aaaaaa-0000-4000-8000-00000000000a' $$, '42501', null, 'A can''t change even A''s own plan (server-written only)');
select is((select count(*)::int from public.notifications where user_id = 'e4aaaaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s notices');
select is((select count(*)::int from public.push_subscriptions where user_id = 'e4aaaaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s push subscriptions');

reset role;
select is((select first_name from public.profiles where id = 'e4aaaaaa-0000-4000-8000-00000000000b'), null, 'B''s profile is unchanged by A');
select is((select count(*)::int from storage.objects where name = 'e4aaaaaa-0000-4000-8000-00000000000b/avatar-b.png'), 1, 'B''s photo is still there, under its own name: A couldn''t rename it');

-- ══ Signed out ═══════════════════════════════════════════════════════════

set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 0, 'no one signed out sees any photo');

select * from finish();
rollback;
