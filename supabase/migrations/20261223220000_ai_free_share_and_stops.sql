-- S3 (23 Dec 2026): two limits on what Korepetytor AI can cost in a day.
--
-- 1. Free stops at a share of everyone's daily tokens (private.ai_settings.global_daily_tokens), so free accounts can never
--    use up the day for the students who pay. The share is one number beside the ceiling: one UPDATE changes it.
-- 2. "Zatrzymaj" before the first word takes the message back (undo_ai_turn), though the call has been paid for. At most
--    ten a student a Warsaw day; after that a stopped message counts like any other. A failure on our side is always taken
--    back and never counts towards the ten.

alter table private.ai_settings
  add column free_daily_share numeric(3, 2) not null default 0.60 check (free_daily_share > 0 and free_daily_share <= 1);
comment on column private.ai_settings.free_daily_share is 'Free is refused once everyone''s tokens today reach this share of global_daily_tokens; Pro and Max go on to the whole.';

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
    'free_daily_share', a.free_daily_share,
    'message_tokens', a.message_tokens)
  from private.ai_settings a;
$$;

alter table public.ai_usage_daily add column stops_undone smallint not null default 0 check (stops_undone >= 0);
comment on column public.ai_usage_daily.stops_undone is 'Messages the student stopped before the first word and got back that day; at most ten (undo_ai_turn).';

-- Whether the message was taken back. `p_stopped`: the student stopped it, so it is one of the day's ten.
drop function public.undo_ai_turn(uuid, uuid);
create function private.undo_ai_turn_counted(p_chat uuid, p_message uuid, p_stopped boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_ uuid;
  day_ date := (now() at time zone 'Europe/Warsaw')::date;
begin
  if not p_stopped then
    perform private.undo_ai_turn(p_chat, p_message);
    return true;
  end if;
  select c.user_id into owner_ from public.ai_chats c where c.id = p_chat;
  if owner_ is null then return false; end if;
  -- undo_ai_turn's own lock, taken first: two stops at once count each other.
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || owner_::text));
  if (select d.stops_undone from public.ai_usage_daily d where d.user_id = owner_ and d.day = day_) >= 10 then return false; end if;
  if not exists (select 1 from public.ai_messages m where m.id = p_message and m.chat_id = p_chat and m.role = 'user') then return false; end if;
  perform private.undo_ai_turn(p_chat, p_message);
  -- Answered meanwhile: it stays, and nothing is counted.
  if exists (select 1 from public.ai_messages m where m.id = p_message) then return false; end if;
  insert into public.ai_usage_daily as d (user_id, day, stops_undone) values (owner_, day_, 1)
  on conflict (user_id, day) do update set stops_undone = d.stops_undone + 1;
  return true;
end;
$$;

create function public.undo_ai_turn(p_chat uuid, p_message uuid default null, p_stopped boolean default false)
returns boolean
language sql
security invoker
set search_path = ''
as $$ select private.undo_ai_turn_counted(p_chat, p_message, p_stopped) $$;

revoke execute on function private.undo_ai_turn_counted(uuid, uuid, boolean), public.undo_ai_turn(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function private.undo_ai_turn_counted(uuid, uuid, boolean), public.undo_ai_turn(uuid, uuid, boolean) to service_role;
