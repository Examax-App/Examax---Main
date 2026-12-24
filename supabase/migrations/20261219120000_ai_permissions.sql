-- AI-core item 0 (19 Dec 2026): every action of the tutor's is allowed or refused in the app's own pane.
--  1. user_settings.ai_permissions: the choices remembered with "Zapamiętaj wybór" for a training, a roadmap change and
--     a memory note ({"training": "allow"}); a kind that isn't there is asked each time, and everyone starts empty.
--     The learning history keeps its own column (ai_history_access). ai_auto_practice is no longer read by the app.
--  2. ai_messages.action_state is the server's only: the tutor route settles each request once, from the student's click.
--  3. A request on the session's last message keeps the session open, so the tutor can go on after the answer.

-- ══ 1. Remembered choices ════════════════════════════════════════════════

alter table public.user_settings
  add column ai_permissions jsonb not null default '{}'::jsonb
  constraint user_settings_ai_permissions_check check (
    jsonb_typeof(ai_permissions) = 'object'
    and ai_permissions - array['training', 'roadmap', 'memory'] = '{}'::jsonb
    and coalesce(ai_permissions -> 'training', '"allow"'::jsonb) in ('"allow"'::jsonb, '"deny"'::jsonb)
    and coalesce(ai_permissions -> 'roadmap', '"allow"'::jsonb) in ('"allow"'::jsonb, '"deny"'::jsonb)
    and coalesce(ai_permissions -> 'memory', '"allow"'::jsonb) in ('"allow"'::jsonb, '"deny"'::jsonb)
  );
grant update (ai_permissions) on public.user_settings to authenticated;
comment on column public.user_settings.ai_permissions is
  'Choices remembered in the tutor''s permission pane ("Zapamiętaj wybór"): training, roadmap, memory → allow or deny; a missing kind is asked each time. Undone in Korepetytor AI › Osobowość.';
comment on column public.user_settings.ai_auto_practice is 'Retired 19 Dec 2026 (replaced by ai_permissions): never read.';

-- ══ 2. A request is settled by the server only ═══════════════════════════

revoke update (action_state) on public.ai_messages from authenticated;

-- ══ 3. The last message's request keeps the session open ═════════════════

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
      -- A reply that waits for the student's permission isn't the last one: the tutor goes on after the answer.
      when new.role = 'assistant' and asked >= cap and new.action_state is distinct from 'pending' then now()
    end
  where c.id = chat.id;
  return new;
end;
$$;
