-- SEC2 (21 Dec 2026): what a signed-in student could do straight at the Data API and Storage, past the app.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`. The push services' hosts: notifications.test.sql.
begin;

create extension if not exists pgtap with schema extensions;

select plan(28);

-- ══ Fixtures (as postgres) ═══════════════════════════════════════════════

insert into public.exams (code, name, kind, level, has_papers, sort_order) values ('mp', 'Matura podstawowa', 'matura', 'basic', true, 2) on conflict (code) do nothing;
insert into public.subjects (code, name, status, sort_order) values ('math', 'Matematyka', 'live', 1) on conflict (code) do nothing;
insert into public.syllabus_versions (exam_kind, code, name, valid_from_year) values ('matura', 'matura-2023', 'Formuła 2023', 2023) on conflict (code) do nothing;
insert into public.papers (id, slug, exam_id, subject_id, syllabus_version_id, year, session, source_kind, held_on, minutes, formula_sheet, calculator, points_total, status) values
  ('5ec11111-0000-4000-8000-000000000001', 'sec-a', (select id from public.exams where code = 'mp'), (select id from public.subjects where code = 'math'), (select id from public.syllabus_versions where code = 'matura-2023'), 2091, 'main', 'probny', null, null, true, true, null, 'published');
insert into public.tasks (paper_id, number, type, content_md, choices, max_points, source_page, source_regions, status)
select '5ec11111-0000-4000-8000-000000000001', g::text, 'closed_single', 'Zadanie ' || g, '[{"key":"A","md":"1"},{"key":"B","md":"2"}]', 1, 2, '[{"page":2,"x":0,"y":0,"w":10,"h":10}]', 'published' from generate_series(1, 3) g;
insert into public.task_solutions (task_id, answer) select id, '{"choice":"A"}' from public.tasks where paper_id = '5ec11111-0000-4000-8000-000000000001';
insert into public.task_explanations (task_id, hints, steps, status) select id, array['Podpowiedź 1', 'Podpowiedź 2', 'Podpowiedź 3'], array['Krok 1'], 'published' from public.tasks where paper_id = '5ec11111-0000-4000-8000-000000000001';
select set_config('test.ids', (select string_agg(id::text, ',') from public.tasks where paper_id = '5ec11111-0000-4000-8000-000000000001'), true);

insert into auth.users (id, email) values ('5ecaaaaa-0000-4000-8000-000000000001', 'sec-1@test.local'), ('5ecaaaaa-0000-4000-8000-000000000002', 'sec-2@test.local');
insert into storage.objects (bucket_id, name, owner) values ('avatars', '5ecaaaaa-0000-4000-8000-000000000001/avatar-1.png', '5ecaaaaa-0000-4000-8000-000000000001');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"5ecaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- ══ 1. A task is opened, and counted, before it can be answered ══════════

select set_config('test.s', public.start_session('practice', 'learning', 'math', string_to_array(current_setting('test.ids'), ',')::uuid[])::text, true);
select set_config('test.t1', (select id::text from public.session_tasks where session_id = current_setting('test.s')::uuid and position = 1), true);
select set_config('test.t2', (select id::text from public.session_tasks where session_id = current_setting('test.s')::uuid and position = 2), true);
select is(public.get_session_tasks(current_setting('test.s')::uuid), '[]'::jsonb, 'a practice never comes all at once');
select throws_ok(format($$ select public.submit_attempt('%s', '{"choice":"B"}') $$, current_setting('test.t1')), 'EX409', 'not_delivered', 'a task never opened can''t be answered, so its solution can''t be had');
select throws_ok(format($$ select public.get_hint('%s', 1) $$, current_setting('test.t1')), 'EX409', 'not_delivered', 'nor its hint');
select is((public.practice_usage() ->> 'questions')::int, 0, 'and nothing was counted');
select public.get_session_task(current_setting('test.s')::uuid, 1);
select lives_ok(format($$ select public.get_hint('%s', 1) $$, current_setting('test.t1')), 'once opened, the hint comes');
select lives_ok(format($$ select public.submit_attempt('%s', '{"choice":"B"}') $$, current_setting('test.t1')), 'and the answer is taken');
select is((public.practice_usage() ->> 'questions')::int, 1, 'and it counts toward the day');
select throws_ok(format($$ select public.submit_attempt('%s', '{"choice":"B"}') $$, current_setting('test.t2')), 'EX409', 'not_delivered', 'the next one still has to be opened');

-- ══ 3. Rows with a cap ═══════════════════════════════════════════════════

insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence)
select ('5ecbbbbb-0000-4000-8000-0000000000' || lpad(g::text, 2, '0'))::uuid, '5ecaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-04', 3, 1 from generate_series(1, 10) g;
select throws_ok($$ insert into public.exam_profiles (user_id, exam_kind, level, subjects, exam_date, pace, confidence) values ('5ecaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-04', 3, 1) $$, 'EX422', 'exam_profile_limit', 'at most 10 exam profiles');
select lives_ok($$ insert into public.exam_profiles (id, user_id, exam_kind, level, subjects, exam_date, pace, confidence) values ('5ecbbbbb-0000-4000-8000-000000000001', '5ecaaaaa-0000-4000-8000-000000000001', 'matura', 'basic', '{math}', '2027-05-04', 5, 1) on conflict (id) do update set pace = excluded.pace $$, 'at the cap, one already there is still saved again');
select throws_ok($$ insert into public.exam_profiles (user_id, exam_kind, level, subjects, exam_date, pace, confidence) values ('5ecaaaaa-0000-4000-8000-000000000002', 'matura', 'basic', '{math}', '2027-05-04', 3, 1) $$, '42501', null, 'another student''s row is refused as before');
do $$ begin for i in 1..5 loop
  update public.profiles set onboarding_state = 'pending' where id = '5ecaaaaa-0000-4000-8000-000000000001';
  update public.profiles set onboarding_state = 'done' where id = '5ecaaaaa-0000-4000-8000-000000000001';
end loop; end $$;
select is((select count(*)::int from public.activity_events where title = 'Utworzono plan nauki'), 1, '"Utworzono plan nauki" is one line, however often it is set');
select throws_ok($$ update public.user_settings set reminders_days = array_fill(1::smallint, array[1000]) where user_id = '5ecaaaaa-0000-4000-8000-000000000001' $$, '23514', null, 'reminder days: at most seven');
reset role;
insert into public.activity_events (user_id, kind, title, created_at) select '5ecaaaaa-0000-4000-8000-000000000002', 'profile', 'Zdarzenie ' || g, now() - make_interval(secs => 6000 - g) from generate_series(1, 5100) g;
select is((select count(*)::int from public.activity_events where user_id = '5ecaaaaa-0000-4000-8000-000000000002'), 5000, 'the history keeps 5,000 events');
select is((select count(*)::int from public.activity_events where user_id = '5ecaaaaa-0000-4000-8000-000000000002' and title = 'Zdarzenie 5100'), 1, 'the newest ones');

-- ══ 4. Files only through the app ════════════════════════════════════════

set local role authenticated;
select is((select count(*)::int from storage.objects where bucket_id = 'avatars'), 1, 'a student still sees their own photo');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('avatars', '5ecaaaaa-0000-4000-8000-000000000001/avatar-2.png', '5ecaaaaa-0000-4000-8000-000000000001') $$, '42501', null, 'but can''t add one past the app');
select throws_ok($$ insert into storage.objects (bucket_id, name, owner) values ('user-uploads', '5ecaaaaa-0000-4000-8000-000000000001/a.png', '5ecaaaaa-0000-4000-8000-000000000001') $$, '42501', null, 'nor any other file');
update storage.objects set name = '5ecaaaaa-0000-4000-8000-000000000001/avatar-9.png' where bucket_id = 'avatars';
select is((select name from storage.objects where bucket_id = 'avatars'), '5ecaaaaa-0000-4000-8000-000000000001/avatar-1.png', 'nor rename the one that is there');
reset role;
select is((select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') and roles && '{authenticated,anon,public}'::name[]), 0, 'no policy lets a student write to Storage');

-- ══ 6. A limit per student and minute ════════════════════════════════════

delete from private.rate_events;
set local role authenticated;
select lives_ok($$ do $x$ begin for i in 1..600 loop update public.user_settings set reminders_time = reminders_time where user_id = '5ecaaaaa-0000-4000-8000-000000000001'; end loop; end $x$ $$, '600 changes a minute go through: a full offline queue does');
select throws_ok($$ update public.user_settings set reminders_time = reminders_time where user_id = '5ecaaaaa-0000-4000-8000-000000000001' $$, 'EX429', 'rate_limited', 'the 601st is refused');
select lives_ok($$ update public.profiles set first_name = 'Ala' where id = '5ecaaaaa-0000-4000-8000-000000000001' $$, 'another table has its own count');
select set_config('request.jwt.claims', '{"sub":"5ecaaaaa-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$ update public.user_settings set reminders_time = reminders_time where user_id = '5ecaaaaa-0000-4000-8000-000000000002' $$, 'and another student theirs');
select set_config('request.jwt.claims', '{"sub":"5ecaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok(format($$ do $x$ begin for i in 1..121 loop perform public.get_session_task('%s', 1); end loop; end $x$ $$, current_setting('test.s')), 'EX429', 'rate_limited', 'a task is opened at most 120 times a minute');
reset role;
select is((select count(*)::int from private.rate_events where user_id = '5ecaaaaa-0000-4000-8000-000000000001' and action = 'write:user_settings'), 1, 'one row per action and minute, not one per change');
select lives_ok($$ update public.user_settings set reminders_time = reminders_time where user_id = '5ecaaaaa-0000-4000-8000-000000000001' $$, 'the server''s own writes are never refused');
select ok(not has_table_privilege('authenticated', 'private.rate_events', 'delete'), 'a student can''t clear the count');

select * from finish();
rollback;
