-- AI limits as plan settings in one place (2026-11-29, round E2). docs/database/SCHEMA.md §4c.
--  1. private.plan_settings (one row per plan) and private.ai_settings (one row): server-only, one UPDATE changes a number.
--  2. private.ai_limits reads them; the context budget is derived from the message cap, so it can never close a session first.
--  3. consume_ai_session: the daily cap and the monthly token budget (Europe/Warsaw calendar month); no weekly cap.
--  4. ai_message_insert: the student's messages per session.
--  5. Readers: ai_settings() and ai_tokens_now() for the server's key; my_ai_usage() for the student (a percentage, no tokens).

-- ══ 1. The settings ══════════════════════════════════════════════════════

create table private.plan_settings (
  plan                  public.plan_tier primary key,
  sessions_daily        integer not null check (sessions_daily between 0 and 1000),
  messages_per_session  integer not null check (messages_per_session between 1 and 200),
  monthly_tokens        bigint not null check (monthly_tokens >= 0),
  updated_at            timestamptz not null default now()
);

create table private.ai_settings (
  id                   boolean primary key default true check (id),
  global_daily_tokens  bigint not null check (global_daily_tokens > 0),
  reply_tokens         integer not null check (reply_tokens between 100 and 8000),
  message_tokens       integer not null check (message_tokens between 50 and 8000),
  updated_at           timestamptz not null default now()
);

comment on table private.plan_settings is 'Korepetytor AI per plan: sessions a Warsaw day, student messages per session, real tokens a Warsaw month (hard stop). One UPDATE changes a number; no deploy.';
comment on table private.ai_settings is 'Korepetytor AI for everyone: the global daily token ceiling, one reply''s ceiling, the largest message''s token estimate.';

-- The user's numbers of 29 Nov (estimates, to be tuned after a week of real use).
insert into private.plan_settings (plan, sessions_daily, messages_per_session, monthly_tokens) values
  ('free', 3, 6, 1000000),
  ('pro', 15, 10, 3500000),
  ('max', 40, 12, 7000000);
insert into private.ai_settings (global_daily_tokens, reply_tokens, message_tokens) values (2000000, 800, 500);

create trigger plan_settings_updated_at before update on private.plan_settings
  for each row execute function private.set_updated_at();
create trigger ai_settings_updated_at before update on private.ai_settings
  for each row execute function private.set_updated_at();

alter table private.plan_settings enable row level security;
alter table private.ai_settings enable row level security;
revoke all on private.plan_settings, private.ai_settings from public, anon, authenticated;

-- ══ 2. The numbers the functions read ════════════════════════════════════

drop function private.ai_limits(public.plan_tier);

create function private.ai_limits(p_plan public.plan_tier)
returns table (sessions_daily int, messages_per_session int, monthly_tokens bigint, context_budget int, chats_kept int, memory_items int, tutor_agents int)
language sql
stable
set search_path = ''
as $$
  select p.sessions_daily,
         p.messages_per_session,
         p.monthly_tokens,
         -- Every message ≤ message_tokens and every reply ≤ reply_tokens: the budget can't be reached before the cap.
         p.messages_per_session * (a.message_tokens + a.reply_tokens),
         case p_plan when 'max' then 1000 when 'pro' then 200 else 20 end,
         case p_plan when 'max' then 200 else 0 end,
         case p_plan when 'max' then 20 when 'pro' then 5 else 1 end
  from private.plan_settings p cross join private.ai_settings a
  where p.plan = p_plan;
$$;

-- The student's real tokens in the Warsaw calendar month holding p_at.
create function private.ai_month_tokens(p_user uuid, p_at timestamptz)
returns bigint
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(d.tokens_used), 0)::bigint
  from public.ai_usage_daily d
  where d.user_id = p_user
    and d.day >= date_trunc('month', p_at at time zone 'Europe/Warsaw')::date
    and d.day < (date_trunc('month', p_at at time zone 'Europe/Warsaw') + interval '1 month')::date;
$$;

-- The 1st of the next Warsaw month, 00:00 Warsaw: when the monthly budget renews.
create function private.ai_month_renews(p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (date_trunc('month', p_at at time zone 'Europe/Warsaw') + interval '1 month') at time zone 'Europe/Warsaw';
$$;

-- ══ 3. One study session ═════════════════════════════════════════════════

drop function if exists private.warsaw_week_start(timestamptz);

create or replace function private.consume_ai_session_at(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim record;
  reply int;
  day_ date := (p_at at time zone 'Europe/Warsaw')::date;
  day_used int;
begin
  select * into lim from private.ai_limits(private.user_plan(p_user));
  select a.reply_tokens into reply from private.ai_settings a;
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || p_user::text));

  -- The month first: with the budget spent, no session opens, whatever is left today.
  if private.ai_month_tokens(p_user, p_at) + reply > lim.monthly_tokens then
    raise exception using errcode = 'EX429', message = 'ai_monthly_limit',
      detail = jsonb_build_object('resets_at', private.ai_month_renews(p_at))::text;
  end if;

  insert into public.ai_usage_daily (user_id, day) values (p_user, day_) on conflict (user_id, day) do nothing;
  select d.sessions_used into day_used from public.ai_usage_daily d where d.user_id = p_user and d.day = day_ for update;
  if day_used >= lim.sessions_daily then
    raise exception using errcode = 'EX429', message = 'ai_daily_limit',
      detail = jsonb_build_object('resets_at', (day_ + 1)::timestamp at time zone 'Europe/Warsaw')::text;
  end if;

  update public.ai_usage_daily d set sessions_used = d.sessions_used + 1 where d.user_id = p_user and d.day = day_;
  return jsonb_build_object('left', lim.sessions_daily - day_used - 1, 'by', 'day');
end;
$$;

-- ══ 4. Messages per session ══════════════════════════════════════════════

-- As before (one student's open chat, ≤ 200 rows, the context budget), plus the plan's student messages per session:
-- one more is refused (EX410 message_limit); the reply to the last allowed one closes the session.
create or replace function private.ai_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat public.ai_chats;
  cap int;
  asked int;
begin
  select * into chat from public.ai_chats c where c.id = new.chat_id for update;
  if chat.id is null or chat.user_id <> new.user_id then perform private.fail('EX403', 'not_your_chat'); end if;
  if chat.session_closed_at is not null then perform private.fail('EX410', 'session_closed'); end if;
  if (select count(*) from public.ai_messages m where m.chat_id = chat.id) >= 200 then perform private.fail('EX422', 'chat_full'); end if;
  select l.messages_per_session into cap from private.ai_limits(private.user_plan(chat.user_id)) l;
  select count(*) into asked from public.ai_messages m where m.chat_id = chat.id and m.role = 'user';
  if new.role = 'user' and asked >= cap then perform private.fail('EX410', 'message_limit'); end if;
  update public.ai_chats c set
    context_used = c.context_used + new.tokens_est,
    session_started_at = coalesce(c.session_started_at, now()),
    session_closed_at = case
      when c.context_used + new.tokens_est >= c.context_budget then now()
      when new.role = 'assistant' and asked >= cap then now()
    end
  where c.id = chat.id;
  return new;
end;
$$;

-- ══ 5. Readers ═══════════════════════════════════════════════════════════

-- Every number, for the tutor route (lib/ai/limits.ts caches it for a minute). The server's key only.
create function private.ai_settings_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'plans', (select jsonb_object_agg(p.plan, jsonb_build_object(
                'sessions_daily', p.sessions_daily,
                'messages_per_session', p.messages_per_session,
                'monthly_tokens', p.monthly_tokens,
                'context_budget', p.messages_per_session * (a.message_tokens + a.reply_tokens)))
              from private.plan_settings p),
    'global_daily_tokens', a.global_daily_tokens,
    'reply_tokens', a.reply_tokens,
    'message_tokens', a.message_tokens)
  from private.ai_settings a;
$$;

-- The student's tokens this month and everyone's today (Warsaw), read before each model call. The server's key only.
create function private.ai_tokens_now(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'month', private.ai_month_tokens(p_user, now()),
    'all_today', private.ai_tokens_total((now() at time zone 'Europe/Warsaw')::date));
$$;

-- What the app shows the student: the plans' session and message numbers, today's sessions, and the month as a share.
-- Never a token count.
create function private.my_ai_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  lim record;
  reply int;
  used bigint;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  select * into lim from private.ai_limits(private.user_plan(uid));
  select a.reply_tokens into reply from private.ai_settings a;
  used := private.ai_month_tokens(uid, now());
  return jsonb_build_object(
    'plans', (select jsonb_object_agg(p.plan, jsonb_build_object('sessions_daily', p.sessions_daily, 'messages_per_session', p.messages_per_session)) from private.plan_settings p),
    'sessions_used', coalesce((select d.sessions_used from public.ai_usage_daily d where d.user_id = uid and d.day = (now() at time zone 'Europe/Warsaw')::date), 0),
    'month_percent', case when lim.monthly_tokens <= 0 then 100 else least(100, floor(used * 100.0 / lim.monthly_tokens))::int end,
    'month_exhausted', used + reply > lim.monthly_tokens,
    'renews_on', (date_trunc('month', now() at time zone 'Europe/Warsaw') + interval '1 month')::date);
end;
$$;

create function public.ai_settings()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.ai_settings_json() $$;

create function public.ai_tokens_now(p_user uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.ai_tokens_now(p_user) $$;

create function public.my_ai_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.my_ai_usage() $$;

revoke execute on function private.ai_limits(public.plan_tier), private.ai_month_tokens(uuid, timestamptz), private.ai_month_renews(timestamptz),
  private.ai_settings_json(), private.ai_tokens_now(uuid), private.my_ai_usage() from public, anon, authenticated;
revoke execute on function public.ai_settings(), public.ai_tokens_now(uuid), public.my_ai_usage() from public, anon, authenticated;
grant execute on function private.ai_settings_json(), private.ai_tokens_now(uuid) to service_role;
grant execute on function public.ai_settings(), public.ai_tokens_now(uuid) to service_role;
-- The student's own usage: a definer body that reads only auth.uid()'s rows.
grant execute on function private.my_ai_usage() to authenticated;
grant execute on function public.my_ai_usage() to authenticated;
