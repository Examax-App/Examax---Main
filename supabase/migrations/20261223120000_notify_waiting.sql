-- Notices that wait for another try, and whose turn it is (NOTIFY, 23 Dec 2026). docs/database/SCHEMA.md §4d.
--  1. A claimed notice whose e-mail or push is still owed: its turn hasn't come today, or the send failed for a moment.
--     The sender takes it back with one conditional update (… set email_waiting = false where id = … and email_waiting),
--     so two runs never both send it. Students can't write these columns: their update grant is read_at and cleared_at only.
--  2. notify_last_emails: when each student last got a notice e-mail, so who waited longest goes first.
--  3. Indexes for that and for counting the day's and the month's e-mails.

alter table public.notifications
  add column email_waiting boolean not null default false,
  add column push_waiting  boolean not null default false,
  add column email_tries   smallint not null default 0 check (email_tries between 0 and 3),
  add column push_tries    smallint not null default 0 check (push_tries between 0 and 3);

create index notifications_email_at_idx on public.notifications (email_at) where email_at is not null;
create index notifications_last_email_idx on public.notifications (user_id, email_at desc) where email_at is not null;

create function private.notify_last_emails(p_users uuid[])
returns table (user_id uuid, last_email timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, (select max(n.email_at) from public.notifications n where n.user_id = u.id and n.email_at is not null)
  from unnest(p_users) as u (id);
$$;

create function public.notify_last_emails(p_users uuid[])
returns table (user_id uuid, last_email timestamptz)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.notify_last_emails(p_users) $$;

revoke execute on function private.notify_last_emails(uuid[]), public.notify_last_emails(uuid[]) from public, anon, authenticated;
grant execute on function private.notify_last_emails(uuid[]), public.notify_last_emails(uuid[]) to service_role;
