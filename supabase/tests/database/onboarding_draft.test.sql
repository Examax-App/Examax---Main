-- E4 account state 3 (2 Dec 2026): profiles.onboarding_draft. Own row only, an object of at most 4 KB, and gone as
-- soon as the onboarding isn't pending. Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email) values
  ('0d4aaaaa-0000-4000-8000-00000000000a', 'draft-a@test.local'),
  ('0d4aaaaa-0000-4000-8000-00000000000b', 'draft-b@test.local');
insert into public.profiles (id) values ('0d4aaaaa-0000-4000-8000-00000000000a'), ('0d4aaaaa-0000-4000-8000-00000000000b') on conflict (id) do nothing;
update public.profiles set onboarding_state = 'pending' where id in ('0d4aaaaa-0000-4000-8000-00000000000a', '0d4aaaaa-0000-4000-8000-00000000000b');
update public.profiles set onboarding_draft = '{"step":"topics","answers":{}}' where id = '0d4aaaaa-0000-4000-8000-00000000000b';

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"0d4aaaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select lives_ok($$ update public.profiles set onboarding_draft = '{"step":"date","answers":{"exam":"e8"}}' where id = '0d4aaaaa-0000-4000-8000-00000000000a' $$, 'A saves A''s own draft');
select is((select onboarding_draft->>'step' from public.profiles where id = '0d4aaaaa-0000-4000-8000-00000000000a'), 'date', 'A reads it back');
select is((select count(*)::int from public.profiles where id = '0d4aaaaa-0000-4000-8000-00000000000b'), 0, 'A can''t read B''s profile or draft');
update public.profiles set onboarding_draft = '{"step":"plan","answers":{}}' where id = '0d4aaaaa-0000-4000-8000-00000000000b';
select throws_ok($$ update public.profiles set onboarding_draft = '["not","an","object"]' where id = '0d4aaaaa-0000-4000-8000-00000000000a' $$, '23514', null, 'a draft that isn''t an object is refused');
select throws_ok(
  $$ update public.profiles set onboarding_draft = jsonb_build_object('step', 'date', 'answers', jsonb_build_object('x', (select string_agg(md5(i::text), '') from generate_series(1, 200) i))) where id = '0d4aaaaa-0000-4000-8000-00000000000a' $$,
  '23514', null, 'a draft over 4 KB is refused');
select lives_ok($$ update public.profiles set onboarding_state = 'done' where id = '0d4aaaaa-0000-4000-8000-00000000000a' $$, 'A finishes the onboarding');
select is((select onboarding_draft from public.profiles where id = '0d4aaaaa-0000-4000-8000-00000000000a'), null, 'finishing clears the draft');
update public.profiles set onboarding_draft = '{"step":"date","answers":{}}' where id = '0d4aaaaa-0000-4000-8000-00000000000a';
select is((select onboarding_draft from public.profiles where id = '0d4aaaaa-0000-4000-8000-00000000000a'), null, 'a finished onboarding keeps no draft, whatever is written');
select throws_ok($$ select private.clear_onboarding_draft() $$, '42501', null, 'the trigger function can''t be called by a student');

reset role;

select is((select onboarding_draft->>'step' from public.profiles where id = '0d4aaaaa-0000-4000-8000-00000000000b'), 'topics', 'B''s draft is untouched by A');

select * from finish();
rollback;
