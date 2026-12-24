-- The AI layer finished before the key (2026-12-13, round E6). docs/private/brief-2026-12-13-E6.md, SCHEMA.md §4c.
--  1. private.plan_settings gains the per-plan call settings: reply_tokens, input_tokens_per_message, history_messages,
--     tool_steps. The flat ai_settings.reply_tokens gives way to the plan's; the global daily ceiling stays.
--  2. Every function that read the flat reply cap reads the plan's.
--  3. ai_chats.summary: the running summary of the turns older than the history window (≤ 1 200 characters).
--  4. private.ai_chat_tokens: real tokens per conversation (in, out, summary), for the dev panel. The server's key only.
--  5. tutor_memory: the tutor's memory synced from the app (memory.put): the item's own id, its source and an automatic
--     item's key, upserted within the plan's cap (Free 0, Pro 0, Max 200).

-- ══ 1. The settings ══════════════════════════════════════════════════════

alter table private.plan_settings
  add column reply_tokens integer not null default 800 check (reply_tokens between 100 and 8000),
  add column input_tokens_per_message integer not null default 6000 check (input_tokens_per_message between 500 and 100000),
  add column history_messages integer not null default 8 check (history_messages between 0 and 100),
  add column tool_steps integer not null default 3 check (tool_steps between 0 and 10);

-- The user's starting values (13 Dec 2026).
update private.plan_settings set reply_tokens = 500, input_tokens_per_message = 3000, history_messages = 4, tool_steps = 2 where plan = 'free';
update private.plan_settings set reply_tokens = 800, input_tokens_per_message = 6000, history_messages = 8, tool_steps = 3 where plan = 'pro';
update private.plan_settings set reply_tokens = 1000, input_tokens_per_message = 12000, history_messages = 12, tool_steps = 3 where plan = 'max';

alter table private.plan_settings
  alter column reply_tokens drop default,
  alter column input_tokens_per_message drop default,
  alter column history_messages drop default,
  alter column tool_steps drop default;

comment on table private.plan_settings is 'Korepetytor AI per plan: sessions a Warsaw day, student messages per session, real tokens a Warsaw month (hard stop), one reply''s ceiling, the input per call, the history window, the tool steps. One UPDATE changes a number; no deploy.';

-- ══ 2. The functions read the plan's reply cap ═══════════════════════════

-- The flat cap's readers are replaced first, then the column goes.
create or replace function private.ai_limits(p_plan public.plan_tier)
returns table (sessions_daily int, messages_per_session int, monthly_tokens bigint, context_budget int, chats_kept int, memory_items int, tutor_agents int)
language sql
stable
set search_path = ''
as $$
  select p.sessions_daily,
         p.messages_per_session,
         p.monthly_tokens,
         -- Every message ≤ message_tokens and every reply ≤ the plan's reply_tokens: the budget can't be reached before the cap.
         p.messages_per_session * (a.message_tokens + p.reply_tokens),
         case p_plan when 'max' then 1000 when 'pro' then 200 else 20 end,
         case p_plan when 'max' then 200 else 0 end,
         case p_plan when 'max' then 20 when 'pro' then 5 else 1 end
  from private.plan_settings p cross join private.ai_settings a
  where p.plan = p_plan;
$$;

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
  select p.reply_tokens into reply from private.plan_settings p where p.plan = private.user_plan(p_user);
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

create or replace function private.ai_settings_json()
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
                'context_budget', p.messages_per_session * (a.message_tokens + p.reply_tokens),
                'reply_tokens', p.reply_tokens,
                'input_tokens_per_message', p.input_tokens_per_message,
                'history_messages', p.history_messages,
                'tool_steps', p.tool_steps))
              from private.plan_settings p),
    'global_daily_tokens', a.global_daily_tokens,
    'message_tokens', a.message_tokens)
  from private.ai_settings a;
$$;

create or replace function private.my_ai_usage()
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
  select p.reply_tokens into reply from private.plan_settings p where p.plan = private.user_plan(uid);
  used := private.ai_month_tokens(uid, now());
  return jsonb_build_object(
    'plans', (select jsonb_object_agg(p.plan, jsonb_build_object('sessions_daily', p.sessions_daily, 'messages_per_session', p.messages_per_session)) from private.plan_settings p),
    'sessions_used', coalesce((select d.sessions_used from public.ai_usage_daily d where d.user_id = uid and d.day = (now() at time zone 'Europe/Warsaw')::date), 0),
    'month_percent', case when lim.monthly_tokens <= 0 then 100 else least(100, floor(used * 100.0 / lim.monthly_tokens))::int end,
    'month_exhausted', used + reply > lim.monthly_tokens,
    'renews_on', (date_trunc('month', now() at time zone 'Europe/Warsaw') + interval '1 month')::date);
end;
$$;

alter table private.ai_settings drop column reply_tokens;
comment on table private.ai_settings is 'Korepetytor AI for everyone: the global daily token ceiling and the largest message''s token estimate. One reply''s ceiling is per plan (plan_settings.reply_tokens).';

-- ══ 3. The running summary ═══════════════════════════════════════════════

alter table public.ai_chats
  add column summary text check (char_length(summary) <= 1200),
  add column summary_upto integer not null default 0 check (summary_upto >= 0);
comment on column public.ai_chats.summary is 'The turns older than the plan''s history window, summarised by the model (E6). Written by the server only.';
comment on column public.ai_chats.summary_upto is 'How many of the conversation''s first messages the summary covers.';

-- ══ 4. Tokens per conversation ═══════════════════════════════════════════

create table private.ai_chat_tokens (
  chat_id         uuid primary key references public.ai_chats (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  tokens_in       bigint not null default 0 check (tokens_in >= 0),
  tokens_out      bigint not null default 0 check (tokens_out >= 0),
  tokens_summary  bigint not null default 0 check (tokens_summary >= 0),
  updated_at      timestamptz not null default now()
);
create index ai_chat_tokens_user_idx on private.ai_chat_tokens (user_id, updated_at desc);
alter table private.ai_chat_tokens enable row level security;
revoke all on private.ai_chat_tokens from public, anon, authenticated;
comment on table private.ai_chat_tokens is 'Real tokens per conversation (input, output, the running summary), for the dev panel''s week of real use. Ids and counts only.';

-- One call's real tokens: the student's month (ai_usage_daily, as add_ai_tokens) and the conversation's split, in one statement each.
create function private.add_chat_tokens(p_chat uuid, p_in bigint, p_out bigint, p_summary bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
begin
  select c.user_id into owner from public.ai_chats c where c.id = p_chat;
  if owner is null then perform private.fail('EX404', 'chat_not_found'); end if;
  insert into private.ai_chat_tokens as t (chat_id, user_id, tokens_in, tokens_out, tokens_summary)
  values (p_chat, owner, greatest(p_in, 0), greatest(p_out, 0), greatest(p_summary, 0))
  on conflict (chat_id) do update set
    tokens_in = t.tokens_in + excluded.tokens_in,
    tokens_out = t.tokens_out + excluded.tokens_out,
    tokens_summary = t.tokens_summary + excluded.tokens_summary,
    updated_at = now();
  perform public.add_ai_tokens(owner, (now() at time zone 'Europe/Warsaw')::date, (greatest(p_in, 0) + greatest(p_out, 0) + greatest(p_summary, 0))::int);
end;
$$;

create function public.add_chat_tokens(p_chat uuid, p_in bigint, p_out bigint, p_summary bigint)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.add_chat_tokens(p_chat, p_in, p_out, p_summary) $$;

-- The dev panel: the last week's conversations with their tokens (ids and counts only).
create function private.ai_chat_tokens_week()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('chat', t.chat_id, 'in', t.tokens_in, 'out', t.tokens_out, 'summary', t.tokens_summary, 'at', t.updated_at) order by t.updated_at desc), '[]'::jsonb)
  from (select * from private.ai_chat_tokens where updated_at > now() - interval '7 days' order by updated_at desc limit 200) t;
$$;

create function public.ai_chat_tokens_week()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.ai_chat_tokens_week() $$;

revoke execute on function private.add_chat_tokens(uuid, bigint, bigint, bigint), public.add_chat_tokens(uuid, bigint, bigint, bigint),
  private.ai_chat_tokens_week(), public.ai_chat_tokens_week() from public, anon, authenticated;
grant execute on function private.add_chat_tokens(uuid, bigint, bigint, bigint), public.add_chat_tokens(uuid, bigint, bigint, bigint),
  private.ai_chat_tokens_week(), public.ai_chat_tokens_week() to service_role;

-- ══ 5. Memory synced from the app ════════════════════════════════════════

alter table public.tutor_memory
  add column source text not null default 'user' check (source in ('user', 'auto', 'tutor')),
  add column key text check (char_length(key) <= 120);
-- An automatic note's key is unique per student; a student's own notes may share a group key ("group:weak").
create unique index tutor_memory_user_key_idx on public.tutor_memory (user_id, key) where source = 'auto';
comment on column public.tutor_memory.source is 'user: the student''s own note; auto: Examax''s note after trainings ("Zapisuj po treningach"); tutor: save_memory.';

-- The tutor's own notes (save_memory through add_memory) are marked as such.
create or replace function private.save_memory(p_user uuid, p_section text, p_text text, p_exam_profile uuid default null, p_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cap int;
  saved uuid;
begin
  select l.memory_items into cap from private.ai_limits(private.user_plan(p_user)) l;
  if cap = 0 then perform private.fail('EX403', 'memory_not_in_plan'); end if;
  perform pg_advisory_xact_lock(hashtext('tutor_memory:' || p_user::text));
  if (select count(*) from public.tutor_memory m where m.user_id = p_user) >= cap then
    perform private.fail('EX429', 'memory_full');
  end if;
  insert into public.tutor_memory (id, user_id, exam_profile_id, section, text, source)
  values (coalesce(p_id, gen_random_uuid()), p_user, p_exam_profile, p_section, p_text, case when p_id is null then 'tutor' else 'user' end)
  returning id into saved;
  return saved;
end;
$$;

-- One item from the app, by its own id: a new one within the plan's cap, a known one rewritten in place (an automatic
-- item's text changes as the student learns).
create function private.put_memory(p_id uuid, p_section text, p_text text, p_source text, p_key text default null, p_exam_profile uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  cap int;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_source not in ('user', 'auto') then perform private.fail('EX422', 'invalid_source'); end if;
  select l.memory_items into cap from private.ai_limits(private.user_plan(uid)) l;
  if cap = 0 then perform private.fail('EX403', 'memory_not_in_plan'); end if;
  perform pg_advisory_xact_lock(hashtext('tutor_memory:' || uid::text));
  if exists (select 1 from public.tutor_memory m where m.id = p_id and m.user_id <> uid) then perform private.fail('EX403', 'not_your_memory'); end if;
  if exists (select 1 from public.tutor_memory m where m.id = p_id) then
    update public.tutor_memory m set section = p_section, text = p_text, source = p_source, key = p_key where m.id = p_id;
    return p_id;
  end if;
  if (select count(*) from public.tutor_memory m where m.user_id = uid) >= cap then perform private.fail('EX429', 'memory_full'); end if;
  -- An automatic item under a key already kept (another device's id) is the same note: rewritten, not doubled.
  if p_source = 'auto' and p_key is not null then
    delete from public.tutor_memory m where m.user_id = uid and m.source = 'auto' and m.key = p_key;
  end if;
  insert into public.tutor_memory (id, user_id, exam_profile_id, section, text, source, key)
  values (p_id, uid, p_exam_profile, p_section, p_text, p_source, p_key);
  return p_id;
end;
$$;

create function public.put_memory(p_id uuid, p_section text, p_text text, p_source text, p_key text default null, p_exam_profile uuid default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.put_memory(p_id, p_section, p_text, p_source, p_key, p_exam_profile) $$;

revoke execute on function private.put_memory(uuid, text, text, text, text, uuid), public.put_memory(uuid, text, text, text, text, uuid) from public, anon;
grant execute on function private.put_memory(uuid, text, text, text, text, uuid), public.put_memory(uuid, text, text, text, text, uuid) to authenticated;
