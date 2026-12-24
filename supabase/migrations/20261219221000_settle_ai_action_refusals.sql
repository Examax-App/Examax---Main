-- settle_ai_action runs as the server's key, which may not execute private.fail: a refusal came out as "permission denied"
-- instead of its own code. It raises the code itself; a missing item id is refused on an old row too.

create or replace function public.settle_ai_action(p_user uuid, p_chat uuid, p_message uuid, p_item text, p_state text)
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
  if p_state is null or p_state not in ('done', 'declined', 'pending') then raise exception using errcode = 'EX422', message = 'invalid_state'; end if;
  select * into msg from public.ai_messages m
  where m.id = p_message and m.chat_id = p_chat and m.user_id = p_user and m.role = 'assistant'
  for update;
  if msg.id is null or msg.action is null then raise exception using errcode = 'EX404', message = 'ask_not_found'; end if;

  if msg.action ? 'v' then
    items := msg.action -> 'items';
    select (x.n - 1)::int, x.item ->> 'state' into at, was
    from jsonb_array_elements(items) with ordinality as x(item, n) where x.item ->> 'id' = p_item limit 1;
    if at is null then raise exception using errcode = 'EX404', message = 'ask_not_found'; end if;
  else
    if p_item is distinct from 'a0' then raise exception using errcode = 'EX404', message = 'ask_not_found'; end if;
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
