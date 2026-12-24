-- AI1 item 6 (15 Dec 2026): a question the tutor never answered (the gateway refused, a timeout, the app's own error)
-- costs nothing. The tutor route calls this when a call failed before any of the reply was sent: the question is taken
-- back, with its share of the session's context, and when it was the conversation's only message the conversation and
-- the study session it opened go too (the day it was opened on). The server's key only: a student can't give themselves
-- sessions back. Safe to repeat: a conversation that is gone, or a question already answered, changes nothing.

create function private.undo_ai_turn(p_chat uuid, p_message uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat public.ai_chats;
  asked public.ai_messages;
begin
  select * into chat from public.ai_chats c where c.id = p_chat;
  if chat.id is null then return; end if;
  -- The same lock as consume_ai_session, taken before the conversation's row.
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || chat.user_id::text));
  select * into chat from public.ai_chats c where c.id = p_chat for update;
  if chat.id is null then return; end if;

  if p_message is not null then
    select * into asked from public.ai_messages m where m.id = p_message and m.chat_id = chat.id and m.role = 'user';
    if asked.id is not null
       and not exists (select 1 from public.ai_messages m where m.chat_id = chat.id and m.role = 'assistant' and m.created_at >= asked.created_at) then
      delete from public.ai_messages m where m.id = asked.id;
      update public.ai_chats c set
        context_used = greatest(0, c.context_used - asked.tokens_est),
        -- A question that filled the session closed it; taken back, the session is open again.
        session_closed_at = case when greatest(0, c.context_used - asked.tokens_est) < c.context_budget then null else c.session_closed_at end
      where c.id = chat.id;
    end if;
  end if;

  if not exists (select 1 from public.ai_messages m where m.chat_id = chat.id) then
    delete from public.ai_chats c where c.id = chat.id;
    update public.ai_usage_daily d set sessions_used = greatest(0, d.sessions_used - 1)
    where d.user_id = chat.user_id and d.day = (chat.created_at at time zone 'Europe/Warsaw')::date;
  end if;
end;
$$;

create function public.undo_ai_turn(p_chat uuid, p_message uuid default null)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.undo_ai_turn(p_chat, p_message) $$;

revoke execute on function private.undo_ai_turn(uuid, uuid), public.undo_ai_turn(uuid, uuid) from public, anon, authenticated;
grant execute on function private.undo_ai_turn(uuid, uuid), public.undo_ai_turn(uuid, uuid) to service_role;
