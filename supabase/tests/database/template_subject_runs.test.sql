-- S1 (12 Dec 2026): practice_templates' subject and run count, updated by their owner only, never below 0.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

insert into auth.users (id, email) values
  ('051aaaaa-0000-4000-8000-00000000000a', 'templates-a@test.local'),
  ('051aaaaa-0000-4000-8000-00000000000b', 'templates-b@test.local');
insert into public.profiles (id) values ('051aaaaa-0000-4000-8000-00000000000a'), ('051aaaaa-0000-4000-8000-00000000000b') on conflict (id) do nothing;
insert into public.practice_templates (id, user_id, title, subject_id, mode, runs) values
  ('051aaaaa-0000-4000-8000-0000000000a1', '051aaaaa-0000-4000-8000-00000000000a', 'Trening A', (select id from public.subjects where code = 'math'), 'learning', 0),
  ('051aaaaa-0000-4000-8000-0000000000b1', '051aaaaa-0000-4000-8000-00000000000b', 'Trening B', (select id from public.subjects where code = 'math'), 'learning', 3);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"051aaaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select lives_ok($$ update public.practice_templates set subject_id = (select id from public.subjects where code = 'polish'), runs = 2 where id = '051aaaaa-0000-4000-8000-0000000000a1' $$, 'the owner changes the subject and the run count');
select is((select s.code::text from public.practice_templates t join public.subjects s on s.id = t.subject_id where t.id = '051aaaaa-0000-4000-8000-0000000000a1'), 'polish', 'the new subject is kept');
select is((select runs from public.practice_templates where id = '051aaaaa-0000-4000-8000-0000000000a1'), 2, 'the new run count is kept');
select throws_ok($$ update public.practice_templates set runs = -1 where id = '051aaaaa-0000-4000-8000-0000000000a1' $$, '23514', null, 'a run count below 0 is refused');
update public.practice_templates set subject_id = (select id from public.subjects where code = 'english'), runs = 0 where id = '051aaaaa-0000-4000-8000-0000000000b1';

reset role;

select is((select s.code::text from public.practice_templates t join public.subjects s on s.id = t.subject_id where t.id = '051aaaaa-0000-4000-8000-0000000000b1'), 'math', 'another student''s subject is untouched (RLS)');
select is((select runs from public.practice_templates where id = '051aaaaa-0000-4000-8000-0000000000b1'), 3, 'another student''s run count is untouched (RLS)');

select * from finish();
rollback;
