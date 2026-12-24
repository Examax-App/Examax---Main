-- CHATS 1.4 (20 Dec 2026): a call's real tokens count even when its chat was deleted while the answer was being written.
-- The function read the owner from the chat and refused without one, so nothing was counted. The server now passes the
-- student from its verified session: the month and the daily ceiling always get the tokens; the per-conversation row
-- only while the chat is there. The old signature goes in the next migration, once nothing calls it.

create function private.add_chat_tokens(p_user uuid, p_chat uuid, p_in bigint, p_out bigint, p_summary bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
begin
  -- The lock holds a deletion back until the row below is in; it then goes with the chat.
  select c.user_id into owner from public.ai_chats c where c.id = p_chat for key share;
  if owner <> p_user then perform private.fail('EX404', 'chat_not_found'); end if;
  if owner is not null then
    insert into private.ai_chat_tokens as t (chat_id, user_id, tokens_in, tokens_out, tokens_summary)
    values (p_chat, owner, greatest(p_in, 0), greatest(p_out, 0), greatest(p_summary, 0))
    on conflict (chat_id) do update set
      tokens_in = t.tokens_in + excluded.tokens_in,
      tokens_out = t.tokens_out + excluded.tokens_out,
      tokens_summary = t.tokens_summary + excluded.tokens_summary,
      updated_at = now();
  end if;
  perform public.add_ai_tokens(p_user, (now() at time zone 'Europe/Warsaw')::date, (greatest(p_in, 0) + greatest(p_out, 0) + greatest(p_summary, 0))::int);
end;
$$;

create function public.add_chat_tokens(p_user uuid, p_chat uuid, p_in bigint, p_out bigint, p_summary bigint)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.add_chat_tokens(p_user, p_chat, p_in, p_out, p_summary) $$;

revoke execute on function private.add_chat_tokens(uuid, uuid, bigint, bigint, bigint), public.add_chat_tokens(uuid, uuid, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function private.add_chat_tokens(uuid, uuid, bigint, bigint, bigint), public.add_chat_tokens(uuid, uuid, bigint, bigint, bigint) to service_role;
