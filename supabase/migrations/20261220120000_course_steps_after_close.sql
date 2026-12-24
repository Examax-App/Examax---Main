-- AI-TEACH item 3 (20 Dec 2026): the steps of a course the student allowed can be opened after their conversation's
-- session has closed (its messages or its context used up). Everything else a closed session refuses, it still refuses,
-- and a step opened then doesn't open it again. Only the server writes ai_messages (no insert grant for students).

-- Whether a message is a course step's opening or its reply. Both name the step in their attachments: "<message>:<n>",
-- the message being the one in this conversation whose course the student allowed. A conversation the guard closed
-- (three refusals) has no such messages.
create function private.is_course_step(p_message public.ai_messages, p_refusals int)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ref text;
begin
  if p_refusals >= 3 or jsonb_typeof(p_message.attachments) is distinct from 'array' then return false; end if;
  select a ->> 'ref' into ref from jsonb_array_elements(p_message.attachments) a where a ->> 'kind' = 'step' limit 1;
  if ref is null or ref !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[0-9]$' then return false; end if;

  if not exists (
    select 1 from public.ai_messages m
    cross join lateral jsonb_array_elements(case when jsonb_typeof(m.action -> 'items') = 'array' then m.action -> 'items' else '[]' end) i
    where m.id = split_part(ref, ':', 1)::uuid and m.chat_id = p_message.chat_id and m.user_id = p_message.user_id and m.role = 'assistant'
      and i ->> 'type' = 'course' and i ->> 'state' = 'done'
      and jsonb_typeof(i -> 'proposal' -> 'steps') = 'array'
      and jsonb_array_length(i -> 'proposal' -> 'steps') > split_part(ref, ':', 2)::int
  ) then return false; end if;

  -- A reply needs its opening.
  return p_message.role = 'user' or exists (
    select 1 from public.ai_messages m
    where m.chat_id = p_message.chat_id and m.user_id = p_message.user_id and m.role = 'user'
      and m.attachments @> jsonb_build_array(jsonb_build_object('kind', 'step', 'ref', ref))
  );
end;
$$;
revoke execute on function private.is_course_step(public.ai_messages, int) from public, anon, authenticated;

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
  step boolean;
begin
  select * into chat from public.ai_chats c where c.id = new.chat_id for update;
  if chat.id is null or chat.user_id <> new.user_id then perform private.fail('EX403', 'not_your_chat'); end if;
  step := private.is_course_step(new, chat.refusals);
  if chat.session_closed_at is not null and not step then perform private.fail('EX410', 'session_closed'); end if;
  if (select count(*) from public.ai_messages m where m.chat_id = chat.id) >= 200 then perform private.fail('EX422', 'chat_full'); end if;
  select l.messages_per_session into cap from private.ai_limits(private.user_plan(chat.user_id)) l;
  select count(*) into asked from public.ai_messages m where m.chat_id = chat.id and m.role = 'user';
  if new.role = 'user' and asked >= cap and not step then perform private.fail('EX410', 'message_limit'); end if;
  update public.ai_chats c set
    context_used = c.context_used + new.tokens_est,
    session_started_at = coalesce(c.session_started_at, now()),
    session_closed_at = case
      -- A step of a course in a closed session: it stays closed, since when it was.
      when c.session_closed_at is not null then c.session_closed_at
      when c.context_used + new.tokens_est >= c.context_budget then now()
      -- A reply that waits for the student's permission isn't the last one: the tutor goes on after the answer.
      when new.role = 'assistant' and asked >= cap and new.action_state is distinct from 'pending' then now()
    end
  where c.id = chat.id;
  return new;
end;
$$;

-- Taking back a question reopens the session only if that question closed it, never one closed before it was asked.
create or replace function private.undo_ai_turn(p_chat uuid, p_message uuid default null)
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
        session_closed_at = case
          when c.session_closed_at < asked.created_at then c.session_closed_at
          when greatest(0, c.context_used - asked.tokens_est) < c.context_budget then null
          else c.session_closed_at end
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
