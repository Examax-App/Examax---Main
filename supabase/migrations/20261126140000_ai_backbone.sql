-- The AI backbone, ready for the key (2026-11-26, director, round C). docs/database/SCHEMA.md §4a.
--  1. History only with consent (C2): user_settings.ai_history_access ('ask' | 'allow' | 'deny', the student's
--     remembered choice) and ai_chats.history_access (the choice for one conversation, written by the server).
--  2. Stays a tutor (C4): ai_chats.refusals, the guard's refusals in one conversation; the third closes it.
--  3. Cost ceilings (C5): the day's tokens added in one statement (C14, no read-then-write), and the day's total
--     across every student for the global ceiling. Both for the server's secret key only.

-- ══ 1. Consent ═══════════════════════════════════════════════════════════

alter table public.user_settings
  add column ai_history_access text not null default 'ask' check (ai_history_access in ('ask', 'allow', 'deny'));
grant update (ai_history_access) on public.user_settings to authenticated;
comment on column public.user_settings.ai_history_access is
  'Whether Korepetytor AI may read the student''s learning history: ask each conversation, allow, or deny. Set from the consent popover''s "Zapamiętaj wybór" or Ustawienia.';

alter table public.ai_chats
  add column history_access text check (history_access in ('allow', 'deny')),
  add column refusals smallint not null default 0 check (refusals between 0 and 3);
comment on column public.ai_chats.history_access is 'The student''s answer to the history request in this conversation; null until asked. Written by the server only.';
comment on column public.ai_chats.refusals is 'Messages the guard refused in this conversation (lib/ai/guard.ts); the third closes the session. Written by the server only.';

-- ══ 2. Tokens: one increment, and the day's total ════════════════════════

create function private.add_ai_tokens(p_user uuid, p_day date, p_tokens int)
returns int
language sql
security definer
set search_path = ''
as $$
  insert into public.ai_usage_daily (user_id, day, tokens_used)
  values (p_user, p_day, greatest(p_tokens, 0))
  on conflict (user_id, day) do update set tokens_used = public.ai_usage_daily.tokens_used + greatest(excluded.tokens_used, 0), updated_at = now()
  returning tokens_used;
$$;

create function private.ai_tokens_total(p_day date)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(tokens_used), 0)::bigint from public.ai_usage_daily where day = p_day;
$$;

-- Public wrappers for the server's secret key only: no student can add tokens or read the total.
create function public.add_ai_tokens(p_user uuid, p_day date, p_tokens int)
returns int
language sql
security invoker
set search_path = ''
as $$ select private.add_ai_tokens(p_user, p_day, p_tokens) $$;

create function public.ai_tokens_total(p_day date)
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$ select private.ai_tokens_total(p_day) $$;

revoke execute on function private.add_ai_tokens(uuid, date, int), private.ai_tokens_total(date) from public, anon, authenticated;
revoke execute on function public.add_ai_tokens(uuid, date, int), public.ai_tokens_total(date) from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.add_ai_tokens(uuid, date, int), private.ai_tokens_total(date) to service_role;
grant execute on function public.add_ai_tokens(uuid, date, int), public.ai_tokens_total(date) to service_role;
