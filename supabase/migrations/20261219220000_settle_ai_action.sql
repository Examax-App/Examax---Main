-- AI-core item 5 (19 Dec 2026): one reply of the tutor's may carry several requests, each settled on its own.
-- ai_messages.action is { v: 2, items: [ { id, state: pending | done | declined, type, … } ] }; a row from before has no v
-- and is one request, 'a0', with its state in action_state. action_state stays the row's summary: pending while any
-- request waits. The server's key only: the route proves the student from their session and passes their id.

create function public.settle_ai_action(p_user uuid, p_chat uuid, p_message uuid, p_item text, p_state text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  msg public.ai_messages;
  at int;
  was text;
  items jsonb;
  waiting int;
begin
  if p_state is null or p_state not in ('done', 'declined', 'pending') then perform private.fail('EX422', 'invalid_state'); end if;
  select * into msg from public.ai_messages m
  where m.id = p_message and m.chat_id = p_chat and m.user_id = p_user and m.role = 'assistant'
  for update;
  if msg.id is null or msg.action is null then perform private.fail('EX404', 'ask_not_found'); end if;

  if msg.action ? 'v' then
    items := msg.action -> 'items';
    select (x.n - 1)::int, x.item ->> 'state' into at, was
    from jsonb_array_elements(items) with ordinality as x(item, n) where x.item ->> 'id' = p_item limit 1;
    if at is null then perform private.fail('EX404', 'ask_not_found'); end if;
  else
    if p_item <> 'a0' then perform private.fail('EX404', 'ask_not_found'); end if;
    was := coalesce(msg.action_state, 'pending');
  end if;

  -- Only the first answer counts. 'pending' puts one back whose effect couldn't be saved.
  if (p_state = 'pending') = (was = 'pending') then
    return jsonb_build_object('state', was, 'first', false);
  end if;

  if msg.action ? 'v' then
    items := jsonb_set(items, array[at::text, 'state'], to_jsonb(p_state));
    select count(*) into waiting from jsonb_array_elements(items) i where i ->> 'state' = 'pending';
    update public.ai_messages m set
      action = jsonb_set(msg.action, '{items}', items),
      action_state = case when waiting > 0 then 'pending'
        when exists (select 1 from jsonb_array_elements(items) i where i ->> 'state' = 'done') then 'done' else 'declined' end
    where m.id = msg.id;
  else
    update public.ai_messages m set action_state = p_state where m.id = msg.id;
  end if;
  return jsonb_build_object('state', p_state, 'first', true);
end;
$$;

revoke all on function public.settle_ai_action(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.settle_ai_action(uuid, uuid, uuid, text, text) to service_role;
comment on function public.settle_ai_action(uuid, uuid, uuid, text, text) is
  'Settles one of the tutor''s requests once, from the student''s click (AI-core item 5). The server''s key only.';
