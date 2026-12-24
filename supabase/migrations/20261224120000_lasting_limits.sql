-- BE2 step 5 (24 Dec 2026): what one server kept in its memory, for any number of servers.
--
-- 1. Request limits on what costs money or can be abused (lib/rateLimit.ts counts the same way, in one process).
-- 2. The tutor's replies being written: "Zatrzymaj" and "one reply per answered request" hold on every server.
--
-- The app's server alone calls these (service_role). Nothing here is a student's data to read: a counter's key is a
-- hash made by the server, so no address or account id is stored in it.

-- ══ Request limits ═════════════════════════════════════════════════════════

create table private.request_windows (
  key text primary key check (key ~ '^[0-9a-f]{64}$'),
  hits integer not null check (hits > 0),
  reset_at timestamptz not null
);
comment on table private.request_windows is 'Fixed windows of requests, one row per hashed key. Pruned by the tick (prune_request_windows).';
create index request_windows_reset_idx on private.request_windows (reset_at);
alter table private.request_windows enable row level security;
revoke all on table private.request_windows from public, anon, authenticated;

-- Counts one request against every limit, or against none if one of them is full. Answers the seconds until the fullest
-- opens again; 0: go on. `p_limits`: [{"key": sha256 hex, "max": n, "seconds": n}], one to four of them.
create function private.take_request(p_limits jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  l record;
  n integer;
  ends timestamptz;
  wait integer := 0;
begin
  if p_limits is null or jsonb_typeof(p_limits) <> 'array' or jsonb_array_length(p_limits) not between 1 and 4 then
    perform private.fail('EX422', 'invalid_limits');
  end if;
  begin
    -- Always in the same order, so two requests with the same keys never wait for each other in a circle.
    for l in select x.key, x.max, x.seconds from jsonb_to_recordset(p_limits) as x(key text, max integer, seconds integer) order by x.key loop
      if l.key is null or l.max is null or l.max < 1 or l.seconds is null or l.seconds not between 1 and 86400 then
        perform private.fail('EX422', 'invalid_limits');
      end if;
      -- clock_timestamp(): this request may have waited for the row.
      insert into private.request_windows as w (key, hits, reset_at)
      values (l.key, 1, clock_timestamp() + make_interval(secs => l.seconds))
      on conflict (key) do update set
        hits = case when w.reset_at <= clock_timestamp() then 1 else w.hits + 1 end,
        reset_at = case when w.reset_at <= clock_timestamp() then excluded.reset_at else w.reset_at end
      returning w.hits, w.reset_at into n, ends;
      if n > l.max then wait := greatest(wait, 1, ceil(extract(epoch from ends - clock_timestamp()))::integer); end if;
    end loop;
    -- Full: everything counted above is taken back.
    if wait > 0 then raise exception using errcode = 'EXFUL'; end if;
  exception when sqlstate 'EXFUL' then null;
  end;
  return wait;
end;
$$;

-- Windows that are over, at most `p_max` a run.
create function private.prune_request_windows(p_max integer)
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from private.request_windows w where w.key in (
      select o.key from private.request_windows o where o.reset_at < now() order by o.reset_at
      limit least(greatest(p_max, 0), 50000) for update skip locked)
    returning 1)
  select count(*)::integer from gone;
$$;

-- ══ The tutor's replies being written ══════════════════════════════════════

create table private.ai_replies (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id uuid not null references public.ai_chats (id) on delete cascade,
  -- The message whose requests this reply follows ("Zezwól"): one reply at a time for it.
  answers uuid unique references public.ai_messages (id) on delete cascade,
  started_at timestamptz not null default now(),
  stopped_at timestamptz
);
comment on table private.ai_replies is 'Replies being written now. A row lives as long as its reply; one its server left behind counts for nothing after ten minutes.';
create index ai_replies_chat_idx on private.ai_replies (chat_id);
create index ai_replies_user_idx on private.ai_replies (user_id);
alter table private.ai_replies enable row level security;
revoke all on table private.ai_replies from public, anon, authenticated;

-- The reply's id, or null: another request is already writing the one that follows `p_answers`.
create function private.begin_ai_reply(p_user uuid, p_chat uuid, p_answers uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  made uuid;
begin
  if not exists (select 1 from public.ai_chats c where c.id = p_chat and c.user_id = p_user) then
    perform private.fail('EX404', 'chat_not_found');
  end if;
  if p_answers is not null and not exists (select 1 from public.ai_messages m where m.id = p_answers and m.chat_id = p_chat and m.user_id = p_user) then
    perform private.fail('EX404', 'message_not_found');
  end if;
  delete from private.ai_replies r where r.user_id = p_user and r.started_at < now() - interval '10 minutes';
  insert into private.ai_replies (user_id, chat_id, answers) values (p_user, p_chat, p_answers)
  on conflict (answers) do nothing
  returning id into made;
  return made;
end;
$$;

-- "Zatrzymaj": every reply in the conversation (two tabs can have two). Whether there was one.
create function private.stop_ai_replies(p_user uuid, p_chat uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with hit as (
    update private.ai_replies r set stopped_at = coalesce(r.stopped_at, now())
    where r.chat_id = p_chat and r.user_id = p_user and r.started_at >= now() - interval '10 minutes'
    returning 1)
  select exists (select 1 from hit);
$$;

-- Asked about once a second by the server writing it. A deleted conversation takes the row with it: stopped too.
create function private.ai_reply_stopped(p_reply uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select r.stopped_at is not null from private.ai_replies r where r.id = p_reply), true);
$$;

create function private.end_ai_reply(p_reply uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.ai_replies r where r.id = p_reply;
$$;

-- ══ The server's way in ════════════════════════════════════════════════════

create function public.take_request(p_limits jsonb)
returns integer language sql security invoker set search_path = ''
as $$ select private.take_request(p_limits) $$;
create function public.prune_request_windows(p_max integer default 10000)
returns integer language sql security invoker set search_path = ''
as $$ select private.prune_request_windows(p_max) $$;
create function public.begin_ai_reply(p_user uuid, p_chat uuid, p_answers uuid default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.begin_ai_reply(p_user, p_chat, p_answers) $$;
create function public.stop_ai_replies(p_user uuid, p_chat uuid)
returns boolean language sql security invoker set search_path = ''
as $$ select private.stop_ai_replies(p_user, p_chat) $$;
create function public.ai_reply_stopped(p_reply uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$ select private.ai_reply_stopped(p_reply) $$;
create function public.end_ai_reply(p_reply uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.end_ai_reply(p_reply) $$;

revoke execute on function
  private.take_request(jsonb), private.prune_request_windows(integer),
  private.begin_ai_reply(uuid, uuid, uuid), private.stop_ai_replies(uuid, uuid), private.ai_reply_stopped(uuid), private.end_ai_reply(uuid),
  public.take_request(jsonb), public.prune_request_windows(integer),
  public.begin_ai_reply(uuid, uuid, uuid), public.stop_ai_replies(uuid, uuid), public.ai_reply_stopped(uuid), public.end_ai_reply(uuid)
from public, anon, authenticated;
grant execute on function
  private.take_request(jsonb), private.prune_request_windows(integer),
  private.begin_ai_reply(uuid, uuid, uuid), private.stop_ai_replies(uuid, uuid), private.ai_reply_stopped(uuid), private.end_ai_reply(uuid),
  public.take_request(jsonb), public.prune_request_windows(integer),
  public.begin_ai_reply(uuid, uuid, uuid), public.stop_ai_replies(uuid, uuid), public.ai_reply_stopped(uuid), public.end_ai_reply(uuid)
to service_role;
