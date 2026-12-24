-- SEC2 (21 Dec 2026), items 1-4: gaps a signed-in student could use straight at the Data API and Storage.

-- ══ 1. A task is handed out, and counted, before it can be answered (F12) ══

-- The whole session at once only where it doesn't count: a sitting's sheet, a review. In a session that counts, and for
-- a task added to any other, it returns what get_session_task already handed out. The app calls it for a sitting only.
create or replace function private.get_session_tasks(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  payload jsonb;
begin
  -- Checks the caller and their ownership (EX401 / EX404 / EX403) and builds the tasks.
  payload := private.session_tasks_payload(p_session_id);
  update public.session_tasks st set delivered_at = now()
  from public.training_sessions s
  where s.id = p_session_id and st.session_id = s.id and st.delivered_at is null and s.status = 'in_progress'
    and not private.session_counts(s.kind, s.mode) and not (st.added and s.mode <> 'exam');
  return (
    select coalesce(jsonb_agg(x order by (x ->> 'position')::int), '[]'::jsonb)
    from jsonb_array_elements(payload) x
    join public.session_tasks st on st.id = (x ->> 'session_task_id')::uuid
    where st.delivered_at is not null
  );
end;
$$;

-- submit_attempt and get_hint: a task that was never handed out has no answer and no hint. One line each, put into the
-- function as it stands; the migration stops if the line it goes before isn't there exactly once.
create function pg_temp.put_before(p_function regprocedure, p_line text, p_new text)
returns void
language plpgsql
as $$
declare
  def text := pg_get_functiondef(p_function);
begin
  if (length(def) - length(replace(def, p_line, ''))) <> length(p_line) then raise exception '% has no single "%"', p_function, p_line; end if;
  execute replace(def, p_line, p_new || E'\n  ' || p_line);
end;
$$;
select pg_temp.put_before(f, $l$if st.revealed_at is not null then perform private.fail('EX410', 'already_answered'); end if;$l$,
                             $l$if st.delivered_at is null then perform private.fail('EX409', 'not_delivered'); end if;$l$)
from unnest(array['private.submit_attempt(uuid, jsonb, text, integer)', 'private.get_hint(uuid, integer)']::regprocedure[]) f;
drop function pg_temp.put_before(regprocedure, text, text);

-- ══ 2. Push only to the browsers' own push services (F10) ══════════════════

-- The host is compared whole: nothing may stand before it (a name and password) or after it but the path. Sources:
--   Google     firebase.google.com/docs/cloud-messaging/network-configuration; jmt<n>.google.com is what Chrome itself
--              hands out besides it (two of the three subscriptions stored on 21 Dec), not in Google's documentation
--   Mozilla    mozilla-services.github.io/autopush-rs
--   Apple      developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers
--   Microsoft  learn.microsoft.com, "Windows Push Notification Services (WNS) overview": the domain, never the subdomain
-- The same list: lib/notify/pushHosts.ts.
alter table public.push_subscriptions add constraint push_subscriptions_endpoint_host check (
  endpoint ~ '^https://(fcm\.googleapis\.com|jmt[0-9]{1,3}\.google\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/[!-~]+$'
);

-- ══ 3. Rows with a cap (F11) ═══════════════════════════════════════════════

create function private.check_exam_profile_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Someone else's row is left to RLS (42501), so the cap never answers about another student's count.
  if (select auth.uid()) is not null and new.user_id <> (select auth.uid()) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('exam_profiles:' || new.user_id::text));
  -- A row already there is an upsert's: it becomes an update.
  if exists (select 1 from public.exam_profiles e where e.id = new.id) then return new; end if;
  if (select count(*) from public.exam_profiles e where e.user_id = new.user_id) >= 10 then
    perform private.fail('EX422', 'exam_profile_limit');
  end if;
  return new;
end;
$$;
revoke execute on function private.check_exam_profile_cap() from public, anon, authenticated;
create trigger exam_profiles_cap before insert on public.exam_profiles
  for each row execute function private.check_exam_profile_cap();

-- "Utworzono plan nauki" once per student, however often onboarding_state changes.
create or replace function private.log_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'profiles' then
    if old.onboarding_state is distinct from new.onboarding_state and new.onboarding_state = 'done'
       and not exists (select 1 from public.activity_events a where a.user_id = new.id and a.kind = 'profile' and a.title = 'Utworzono plan nauki') then
      insert into public.activity_events (user_id, exam_profile_id, kind, title)
      values (new.id, new.active_exam_profile_id, 'profile', 'Utworzono plan nauki');
    end if;
  elsif (select count(*) from public.exam_profiles e where e.user_id = new.user_id) > 1 then
    insert into public.activity_events (user_id, exam_profile_id, kind, title)
    values (new.user_id, new.id, 'profile', 'Dodano profil egzaminu');
  end if;
  return null;
end;
$$;

-- Lists a check compares by content only could still repeat one value without end.
alter table public.user_settings add constraint user_settings_reminders_days_length check (cardinality(reminders_days) <= 7);
alter table public.tutor_agents add constraint tutor_agents_permissions_length check (cardinality(permissions) <= 6);

-- The history keeps 180 days and at most 5,000 events.
create or replace function private.prune_activity_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.activity_events e where e.user_id = new.user_id and e.created_at < now() - interval '180 days';
  delete from public.activity_events e where e.id in (
    select x.id from public.activity_events x where x.user_id = new.user_id order by x.created_at desc, x.id desc offset 5000
  );
  return null;
end;
$$;

-- ══ 4. Files only through the app's own route (F13) ════════════════════════

-- user-uploads has no screen yet; avatars are written by the photo route with the service role, after it has checked the
-- session, the size and the image's own first bytes. Students keep reading their own files.
drop policy "own uploads can be added" on storage.objects;
drop policy "own uploads can be replaced" on storage.objects;
drop policy "own uploads can be removed" on storage.objects;
drop policy "own avatar can be added" on storage.objects;
drop policy "own avatar can be replaced" on storage.objects;
drop policy "own avatar can be removed" on storage.objects;
