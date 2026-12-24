-- Notifications that really send (2026-11-29, round E3). docs/database/SCHEMA.md §4d.
--  1. push_subscriptions: one browser's Web Push subscription; own rows only.
--  2. notifications: every notice sent or shown, one per user, category and slot (the sender's idempotency) — also the
--     Home widget's inbox, with read and cleared on the server.
--  3. claim_notification: the sender claims a slot before it sends; a second claim gets null.
--  4. activity_events of the widget's kinds (topic_status, memory) become `activity` notices.

-- ══ 1. Push subscriptions ════════════════════════════════════════════════

create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  endpoint    text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh      text not null check (char_length(p256dh) between 20 and 200),
  auth        text not null check (char_length(auth) between 8 and 100),
  user_agent  text check (char_length(user_agent) <= 300),
  created_at  timestamptz not null default now()
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- At most 10 browsers per student: a new one past that is refused (EX422 subscription_limit).
create function private.push_subscription_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('push_subscriptions:' || new.user_id::text));
  if (select count(*) from public.push_subscriptions s where s.user_id = new.user_id) >= 10 then
    perform private.fail('EX422', 'subscription_limit');
  end if;
  return new;
end;
$$;

create trigger push_subscriptions_insert before insert on public.push_subscriptions
  for each row execute function private.push_subscription_insert();

alter table public.push_subscriptions enable row level security;
grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy push_subscriptions_insert on public.push_subscriptions for insert to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- ══ 2. Notifications ═════════════════════════════════════════════════════

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  category    text not null check (category in ('practice', 'progress', 'reminders', 'features', 'announcements', 'activity')),
  slot        text not null check (char_length(slot) between 1 and 80),
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null default '' check (char_length(body) <= 300),
  href        text check (href ~ '^/dashboard(/|$|\?)' and char_length(href) <= 300),
  created_at  timestamptz not null default now(),
  email_at    timestamptz,
  push_at     timestamptz,
  read_at     timestamptz,
  cleared_at  timestamptz,
  unique (user_id, category, slot)
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
grant update (read_at, cleared_at) on public.notifications to authenticated;
grant select, insert, update, delete on public.notifications to service_role;
create policy notifications_select on public.notifications for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy notifications_update on public.notifications for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ══ 3. Claiming a slot ═══════════════════════════════════════════════════

-- The sender's one write before it sends: the new row's id, or null when this user, category and slot already has one.
create function private.claim_notification(p_user uuid, p_category text, p_slot text, p_title text, p_body text, p_href text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (user_id, category, slot, title, body, href)
  values (p_user, p_category, p_slot, p_title, coalesce(p_body, ''), p_href)
  on conflict (user_id, category, slot) do nothing
  returning id;
$$;

create function public.claim_notification(p_user uuid, p_category text, p_slot text, p_title text, p_body text default '', p_href text default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.claim_notification(p_user, p_category, p_slot, p_title, p_body, p_href) $$;

revoke execute on function private.claim_notification(uuid, text, text, text, text, text), public.claim_notification(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function private.claim_notification(uuid, text, text, text, text, text), public.claim_notification(uuid, text, text, text, text, text) to service_role;

-- ══ 4. The widget's activity as notices ══════════════════════════════════

create function private.activity_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('topic_status', 'memory') then
    insert into public.notifications (user_id, category, slot, title, body, href, created_at)
    values (new.user_id, 'activity', new.id::text, left(new.title, 120), left(coalesce(new.detail, ''), 300), new.href, new.created_at)
    on conflict (user_id, category, slot) do nothing;
  end if;
  return new;
end;
$$;

create trigger activity_events_notice after insert on public.activity_events
  for each row execute function private.activity_notice();

revoke execute on function private.activity_notice(), private.push_subscription_insert() from public, anon, authenticated;
