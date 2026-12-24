-- E9b (9 Dec 2026): profiles.last_name. Own row only, at most 60 characters after trimming.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email) values
  ('0e9baaaa-0000-4000-8000-00000000000a', 'surname-a@test.local'),
  ('0e9baaaa-0000-4000-8000-00000000000b', 'surname-b@test.local');
insert into public.profiles (id) values ('0e9baaaa-0000-4000-8000-00000000000a'), ('0e9baaaa-0000-4000-8000-00000000000b') on conflict (id) do nothing;
update public.profiles set last_name = 'Kowalska' where id = '0e9baaaa-0000-4000-8000-00000000000b';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0e9baaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select lives_ok($$ update public.profiles set last_name = 'Nowak' where id = '0e9baaaa-0000-4000-8000-00000000000a' $$, 'A saves A''s own surname');
select is((select last_name from public.profiles where id = '0e9baaaa-0000-4000-8000-00000000000a'), 'Nowak', 'A reads it back');
select is((select count(*)::int from public.profiles where id = '0e9baaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s surname');
update public.profiles set last_name = 'Zmieniona' where id = '0e9baaaa-0000-4000-8000-00000000000b';
select throws_ok($$ update public.profiles set last_name = repeat('x', 61) where id = '0e9baaaa-0000-4000-8000-00000000000a' $$, '23514', null, 'a surname over 60 characters is refused');
select lives_ok($$ update public.profiles set last_name = null where id = '0e9baaaa-0000-4000-8000-00000000000a' $$, 'A clears it');

reset role;

select is((select last_name from public.profiles where id = '0e9baaaa-0000-4000-8000-00000000000b'), 'Kowalska', 'B''s surname is untouched by A');

select * from finish();
rollback;
