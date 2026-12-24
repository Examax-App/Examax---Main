-- Notifications (migration 20261129160000_notifications, round E3): subscriptions are the student's own, a slot is
-- claimed once, the inbox is read and cleared on the server, the widget's activity arrives as notices.
-- Runs in one transaction that rolls back: `pnpm exec supabase test db`.
begin;

create extension if not exists pgtap with schema extensions;

select plan(31);

insert into auth.users (id, email) values
  ('e3aaaaaa-0000-4000-8000-000000000001', 'e3-a@test.local'),
  ('e3aaaaaa-0000-4000-8000-000000000002', 'e3-b@test.local');

-- ══ Claiming: once per user, category and slot ═══════════════════════════

select isnt(public.claim_notification('e3aaaaaa-0000-4000-8000-000000000001', 'reminders', 'reminders:2026-12-01', 'Czas na naukę', 'Krótki trening czeka.', '/dashboard'), null, 'the first claim of a slot creates the notice');
select is(public.claim_notification('e3aaaaaa-0000-4000-8000-000000000001', 'reminders', 'reminders:2026-12-01', 'Czas na naukę', 'Krótki trening czeka.', '/dashboard'), null, 'a second claim of the same slot gets nothing: no second send');
select isnt(public.claim_notification('e3aaaaaa-0000-4000-8000-000000000001', 'reminders', 'reminders:2026-12-02', 'Czas na naukę', '', '/dashboard'), null, 'the next day is a new slot');
select isnt(public.claim_notification('e3aaaaaa-0000-4000-8000-000000000002', 'reminders', 'reminders:2026-12-01', 'Czas na naukę', '', '/dashboard'), null, 'another student''s slot is their own');
select throws_ok($$ select public.claim_notification('e3aaaaaa-0000-4000-8000-000000000001', 'spam', 's', 'x', '', null) $$, '23514', null, 'only the known categories');
select throws_ok($$ select public.claim_notification('e3aaaaaa-0000-4000-8000-000000000001', 'practice', 'p', 'x', '', 'https://evil.example') $$, '23514', null, 'a link stays inside /dashboard');

-- ══ The widget's activity becomes notices ════════════════════════════════

insert into public.activity_events (user_id, kind, title, detail, href) values
  ('e3aaaaaa-0000-4000-8000-000000000001', 'topic_status', 'Procenty: przećwiczony → opanowany', null, '/dashboard/roadmap'),
  ('e3aaaaaa-0000-4000-8000-000000000001', 'practice_started', 'Rozpoczęto trening: Procenty', null, '/dashboard/training');
select is((select count(*)::int from public.notifications where user_id = 'e3aaaaaa-0000-4000-8000-000000000001' and category = 'activity'), 1, 'a topic''s new status arrives as a notice; the student''s own work doesn''t');

-- ══ The student: own rows, read and clear only ═══════════════════════════

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"e3aaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.notifications), 3, 'a student reads only their own notices');
update public.notifications set read_at = now() where slot = 'reminders:2026-12-01';
select isnt((select read_at from public.notifications where slot = 'reminders:2026-12-01'), null, 'a student marks a notice read');
select throws_ok($$ update public.notifications set title = 'x' $$, '42501', null, 'but can''t change what it says');
select throws_ok($$ select public.claim_notification('e3aaaaaa-0000-4000-8000-000000000001', 'reminders', 'x', 'x', '', null) $$, '42501', null, 'nor claim a slot');
select throws_ok($$ insert into public.notifications (user_id, category, slot, title) values ('e3aaaaaa-0000-4000-8000-000000000001', 'practice', 'x', 'x') $$, '42501', null, 'nor write a notice');

-- Subscriptions: own rows in, never another student's.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent) values ('e3aaaaaa-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/one', repeat('k', 40), repeat('a', 16), 'Test');
select is((select count(*)::int from public.push_subscriptions), 1, 'a student keeps their own browser''s subscription');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/two', repeat('k', 40), repeat('a', 16)) $$, '42501', null, 'not one for another student');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000001', 'http://fcm.googleapis.com/fcm/send/plain', repeat('k', 40), repeat('a', 16)) $$, '23514', null, 'an endpoint is https');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000001', 'https://169.254.169.254/latest', repeat('k', 40), repeat('a', 16)) $$, '23514', null, 'only a browser''s push service: https://169.254.169.254/latest');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000001', 'https://fcm.googleapis.com.evil.example/x', repeat('k', 40), repeat('a', 16)) $$, '23514', null, 'only a browser''s push service: https://fcm.googleapis.com.evil.example/x');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000001', 'https://fcm.googleapis.com@evil.example/x', repeat('k', 40), repeat('a', 16)) $$, '23514', null, 'only a browser''s push service: https://fcm.googleapis.com@evil.example/x');
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000001', 'https://evil.example/fcm.googleapis.com', repeat('k', 40), repeat('a', 16)) $$, '23514', null, 'only a browser''s push service: https://evil.example/fcm.googleapis.com');
delete from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/one';
select is((select count(*)::int from public.push_subscriptions), 0, 'switching push off deletes it');

reset role;
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
select 'e3aaaaaa-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/b' || g, repeat('k', 40), repeat('a', 16) from generate_series(1, 10) g;
select throws_ok($$ insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ('e3aaaaaa-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/b11', repeat('k', 40), repeat('a', 16)) $$, 'EX422', 'subscription_limit', 'at most 10 browsers per student');

-- ══ The sender's batches (20261201120000_notify_batches) ═══════════════

select is((select count(*)::int from public.notify_studied(array['e3aaaaaa-0000-4000-8000-000000000001', 'e3aaaaaa-0000-4000-8000-000000000002']::uuid[], now() - interval '1 day')), 0, 'nobody answered a task: no reminder is skipped');
select is((select string_agg(answered || '/' || correct, ',') from public.notify_weeks(array['e3aaaaaa-0000-4000-8000-000000000001', 'e3aaaaaa-0000-4000-8000-000000000002']::uuid[], now() - interval '7 days', now())), '0/0,0/0', 'every Max student gets a week row, an empty week as 0/0');
set local role authenticated;
select throws_ok($$ select * from public.notify_studied(array[]::uuid[], now()) $$, '42501', null, 'a student can''t ask who studied');
select throws_ok($$ select * from public.notify_weeks(array[]::uuid[], now(), now()) $$, '42501', null, 'nor read anyone''s week');
reset role;

-- ══ Waiting for another try, and whose turn it is (20261223120000_notify_waiting) ═

update public.notifications set email_at = '2026-12-01T18:00:00Z' where slot = 'reminders:2026-12-01' and user_id = 'e3aaaaaa-0000-4000-8000-000000000001';
select is((select string_agg(coalesce(to_char(last_email at time zone 'UTC', 'YYYY-MM-DD HH24:MI'), 'never'), ',' order by user_id) from public.notify_last_emails(array['e3aaaaaa-0000-4000-8000-000000000001', 'e3aaaaaa-0000-4000-8000-000000000002']::uuid[])), '2026-12-01 18:00,never', 'when each student last got an e-mail, one row each');
set local role authenticated;
select throws_ok($$ update public.notifications set email_waiting = true $$, '42501', null, 'a student can''t queue an e-mail to themselves');
select throws_ok($$ update public.notifications set push_waiting = true $$, '42501', null, 'nor a push');
select throws_ok($$ update public.notifications set email_tries = 0, push_tries = 0 $$, '42501', null, 'nor reset the tries');
select throws_ok($$ select * from public.notify_last_emails(array[]::uuid[]) $$, '42501', null, 'nor ask when anyone last got an e-mail');
reset role;

set local role anon;
select throws_ok($$ select count(*) from public.notifications $$, '42501', null, 'anon reads no notice');

select * from finish();
rollback;
