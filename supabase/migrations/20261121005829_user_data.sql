-- User data foundation (round 2026-11-21, B1; docs/database/SCHEMA.md §4a).
--
-- From docs/backend/proposed-tables.sql §1, §4, §6, §7, §8, §10, §11, adjusted
-- (SCHEMA.md §4a lists every change), plus billing (billing_customers,
-- subscriptions, stripe_events), consume_ai_session() and topic_task_counts().
-- Not now: routines, share codes, scratchpad pages, simulation notes and
-- marks, oral prompts, the training_sessions columns of proposal §3.
--
-- Every new table: RLS on, own rows only with (select auth.uid()), no anon
-- grant, an index on every foreign key. Writes that enforce a cap or a limit
-- go through security definer bodies in `private` (search_path = ''), with a
-- security invoker wrapper in `public` (SCHEMA.md §5).

-- ══ Supporting change ════════════════════════════════════════════════════

-- Child rows reference exam_profiles through (id, user_id), so a row can't point at another student's exam profile.
alter table public.exam_profiles add constraint exam_profiles_id_user_key unique (id, user_id);

-- ══ The numbers (one server copy of lib/dashboard/plans.ts PLAN_LIMITS) ══

create function private.ai_limits(p_plan public.plan_tier)
returns table (sessions_daily int, sessions_weekly int, context_budget int, chats_kept int, memory_items int, tutor_agents int, daily_tokens int)
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'max' then 30 when 'pro' then 10 else 3 end,
         case p_plan when 'max' then 120 when 'pro' then 40 end,
         case p_plan when 'max' then 24000 when 'pro' then 8000 else 1600 end,
         case p_plan when 'max' then 1000 when 'pro' then 200 else 20 end,
         case p_plan when 'max' then 200 when 'pro' then 30 else 0 end,
         case p_plan when 'max' then 20 when 'pro' then 5 else 1 end,
         case p_plan when 'max' then 500000 when 'pro' then 150000 else 20000 end;
$$;

-- Monday 00:00 in Warsaw of the week holding p_at, and the next one.
create function private.warsaw_week_start(p_at timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$
  select date_trunc('week', p_at at time zone 'Europe/Warsaw')::date;
$$;

-- ══ 1. user_settings ═════════════════════════════════════════════════════

create table public.user_settings (
  user_id               uuid primary key references public.profiles (id) on delete cascade,
  appearance            text not null default 'light' check (appearance in ('light', 'dark', 'system')),
  text_size             text not null default 'standard' check (text_size in ('standard', 'large')),
  reduce_motion         boolean not null default false,
  hint_level            smallint not null default 3 check (hint_level between 1 and 3),
  explanation_style     text not null default 'steps' check (explanation_style in ('short', 'steps', 'examples')),
  difficulty            text not null default 'mixed' check (difficulty in ('easy', 'medium', 'hard', 'advanced', 'mixed')),
  practice_length       smallint not null default 10 check (practice_length between 3 and 60),
  daily_goal_minutes    smallint check (daily_goal_minutes between 5 and 240),
  reminders_push        boolean not null default false,
  reminders_email       boolean not null default false,
  reminders_time        time not null default '17:00',
  reminders_days        smallint[] not null default '{1,2,3,4,5}' check (reminders_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  -- { "<NotificationKey>": { "email": bool, "push": bool } }, at most 4 KB.
  notifications         jsonb not null default '{}' check (jsonb_typeof(notifications) = 'object' and pg_column_size(notifications) <= 4096),
  ai_tone               text not null default 'warm' check (ai_tone in ('warm', 'direct', 'motivating')),
  ai_auto_practice      boolean not null default false,
  ai_proactive          boolean not null default true,
  ai_use_memory         boolean not null default true,
  ai_auto_memory        boolean not null default true,
  tour_state            text not null default 'pending' check (tour_state in ('pending', 'running', 'done')),
  passkey_prompt_state  text not null default 'pending' check (passkey_prompt_state in ('pending', 'done')),
  ai_intro_state        text not null default 'pending' check (ai_intro_state in ('pending', 'done')),
  discovery_source      text check (char_length(discovery_source) <= 40),
  learner_status        text check (learner_status in ('student', 'graduate')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function private.set_updated_at();

alter table public.user_settings enable row level security;
-- The row is created with the profile (below); the student reads and edits it, never inserts or deletes it.
grant select on public.user_settings to authenticated;
grant update (appearance, text_size, reduce_motion, hint_level, explanation_style, difficulty, practice_length, daily_goal_minutes,
  reminders_push, reminders_email, reminders_time, reminders_days, notifications, ai_tone, ai_auto_practice, ai_proactive,
  ai_use_memory, ai_auto_memory, tour_state, passkey_prompt_state, ai_intro_state, discovery_source, learner_status)
  on public.user_settings to authenticated;
create policy user_settings_select on public.user_settings for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy user_settings_update on public.user_settings for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Created with every profile, on both sign-up paths (handle_new_user and ensure_profile insert the profile), without
-- touching either: a trigger on profiles. It can never block the profile: a failure is logged and skipped.
create function private.create_user_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.user_settings (user_id) values (new.id) on conflict (user_id) do nothing;
  exception when others then
    begin
      insert into private.signup_failures (user_id, error) values (new.id, 'user_settings ' || sqlstate || ': ' || sqlerrm);
    exception when others then
      null;
    end;
  end;
  return new;
end;
$$;

create trigger profiles_create_user_settings after insert on public.profiles
  for each row execute function private.create_user_settings();

-- Existing profiles get their row now.
insert into public.user_settings (user_id) select p.id from public.profiles p on conflict (user_id) do nothing;

-- ══ 2. practice_templates ════════════════════════════════════════════════

create table public.practice_templates (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id  uuid,
  title            text not null check (char_length(title) between 1 and 80),
  subject_id       uuid not null references public.subjects (id),
  mode             public.session_mode not null check (mode in ('learning', 'test', 'review')),
  -- { "topicKeys": [...], "difficulty": "...", "count": n, "split": {...}, "kinds": [...], "assist": {...} }
  filters          jsonb not null default '{}' check (jsonb_typeof(filters) = 'object' and pg_column_size(filters) <= 4096),
  runs             integer not null default 0 check (runs >= 0),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete set null (exam_profile_id)
);

create index practice_templates_user_idx on public.practice_templates (user_id, created_at desc);
create index practice_templates_profile_user_idx on public.practice_templates (exam_profile_id, user_id);
create index practice_templates_subject_idx on public.practice_templates (subject_id);
create trigger practice_templates_updated_at before update on public.practice_templates
  for each row execute function private.set_updated_at();

-- At most 50 saved trainings per student (EX422 template_limit). The user's lock makes two inserts at once count each other.
create function private.check_template_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Someone else's row is left to RLS (42501), so the cap never answers about another student's count.
  if (select auth.uid()) is not null and new.user_id <> (select auth.uid()) then return new; end if;
  perform pg_advisory_xact_lock(hashtext('practice_templates:' || new.user_id::text));
  if (select count(*) from public.practice_templates t where t.user_id = new.user_id) >= 50 then
    perform private.fail('EX422', 'template_limit');
  end if;
  return new;
end;
$$;

create trigger practice_templates_cap before insert on public.practice_templates
  for each row execute function private.check_template_cap();

alter table public.practice_templates enable row level security;
grant select, insert, delete on public.practice_templates to authenticated;
grant update (title, mode, filters, exam_profile_id) on public.practice_templates to authenticated;
create policy practice_templates_all on public.practice_templates for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- ══ 3. tutor_agents ══════════════════════════════════════════════════════

create table public.tutor_agents (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40),
  face         text not null check (char_length(face) between 1 and 24),
  color        text check (color ~ '^#[0-9a-fA-F]{6}$'),
  purpose      text not null default '' check (char_length(purpose) <= 500),
  permissions  text[] not null default '{}'
    check (permissions <@ array['explain', 'check', 'test', 'pick', 'plan', 'review']::text[]),
  tone         text check (tone in ('warm', 'direct', 'motivating')),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index tutor_agents_user_idx on public.tutor_agents (user_id);
create trigger tutor_agents_updated_at before update on public.tutor_agents
  for each row execute function private.set_updated_at();

alter table public.tutor_agents enable row level security;
-- Created only through create_tutor_agent (the plan's cap); edited and removed directly.
grant select, delete on public.tutor_agents to authenticated;
grant update (name, face, color, purpose, permissions, tone) on public.tutor_agents to authenticated;
create policy tutor_agents_select on public.tutor_agents for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy tutor_agents_update on public.tutor_agents for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy tutor_agents_delete on public.tutor_agents for delete to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create function private.create_tutor_agent(p_name text, p_face text, p_color text default null, p_purpose text default '', p_permissions text[] default '{}', p_tone text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  cap int;
  created uuid;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  perform pg_advisory_xact_lock(hashtext('tutor_agents:' || uid::text));
  select l.tutor_agents into cap from private.ai_limits(private.user_plan(uid)) l;
  if (select count(*) from public.tutor_agents a where a.user_id = uid) >= cap then
    perform private.fail('EX429', 'agent_limit');
  end if;
  insert into public.tutor_agents (user_id, name, face, color, purpose, permissions, tone)
  values (uid, p_name, p_face, p_color, coalesce(p_purpose, ''), coalesce(p_permissions, '{}'), p_tone)
  returning id into created;
  return created;
end;
$$;

create function public.create_tutor_agent(p_name text, p_face text, p_color text default null, p_purpose text default '', p_permissions text[] default '{}', p_tone text default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.create_tutor_agent(p_name, p_face, p_color, p_purpose, p_permissions, p_tone) $$;

-- ══ 4. ai_chats / ai_messages ════════════════════════════════════════════

create table public.ai_chats (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id          uuid,
  agent_id                 uuid references public.tutor_agents (id) on delete set null,  -- null = Korepetytor AI itself
  title                    text not null default '' check (char_length(title) <= 120),
  context_session_task_id  uuid references public.session_tasks (id) on delete set null,
  session_started_at       timestamptz,
  session_closed_at        timestamptz,
  context_used             integer not null default 0 check (context_used >= 0),
  -- The plan's budget when the chat opened (Free 1 600, Pro 8 000, Max 24 000 estimated tokens).
  context_budget           integer not null check (context_budget between 1 and 200000),
  message_count            smallint not null default 0 check (message_count between 0 and 200),
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete set null (exam_profile_id)
);

create index ai_chats_user_idx on public.ai_chats (user_id, created_at);
create index ai_chats_profile_user_idx on public.ai_chats (exam_profile_id, user_id);
create index ai_chats_agent_idx on public.ai_chats (agent_id);
create index ai_chats_session_task_idx on public.ai_chats (context_session_task_id);
create trigger ai_chats_updated_at before update on public.ai_chats
  for each row execute function private.set_updated_at();

create table public.ai_messages (
  id            uuid primary key default gen_random_uuid(),
  chat_id       uuid not null references public.ai_chats (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          text not null check (role in ('user', 'assistant')),
  content       text not null check (char_length(content) <= 8000),
  -- Tokens this message added to the session: the provider's real usage for a reply, an estimate for the student's.
  tokens_est    integer not null default 0 check (tokens_est between 0 and 100000),
  attachments   jsonb check (attachments is null or (jsonb_typeof(attachments) = 'array' and pg_column_size(attachments) <= 4096)),
  steps         text[] check (cardinality(steps) <= 12),
  suggestions   text[] check (cardinality(suggestions) <= 6),
  action        jsonb check (action is null or pg_column_size(action) <= 4096),
  action_state  text check (action_state in ('pending', 'done', 'declined')),
  feedback      text check (feedback in ('up', 'down')),
  reported      text check (char_length(reported) <= 500),
  created_at    timestamptz not null default now()
);

create index ai_messages_chat_idx on public.ai_messages (chat_id, created_at);
create index ai_messages_user_idx on public.ai_messages (user_id);

-- A new chat: the plan's context budget, and past the plan's number of chats kept the oldest goes, with its messages.
create function private.ai_chat_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim record;
begin
  select * into lim from private.ai_limits(private.user_plan(new.user_id));
  if new.context_budget is null then new.context_budget := lim.context_budget; end if;
  perform pg_advisory_xact_lock(hashtext('ai_chats:' || new.user_id::text));
  delete from public.ai_chats c
  where c.id in (
    select x.id from public.ai_chats x where x.user_id = new.user_id
    order by x.created_at desc, x.id desc
    offset greatest(lim.chats_kept - 1, 0)
  );
  return new;
end;
$$;

create trigger ai_chats_insert before insert on public.ai_chats
  for each row execute function private.ai_chat_insert();

-- A new message: its chat is the same student's and still open; at most 200 per chat; it counts toward the context
-- budget, and the message that reaches the budget closes the session (later ones are refused).
create function private.ai_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  chat public.ai_chats;
begin
  select * into chat from public.ai_chats c where c.id = new.chat_id for update;
  if chat.id is null or chat.user_id <> new.user_id then perform private.fail('EX403', 'not_your_chat'); end if;
  if chat.session_closed_at is not null then perform private.fail('EX410', 'session_closed'); end if;
  if chat.message_count >= 200 then perform private.fail('EX422', 'chat_full'); end if;
  update public.ai_chats c set
    message_count = c.message_count + 1,
    context_used = c.context_used + new.tokens_est,
    session_started_at = coalesce(c.session_started_at, now()),
    session_closed_at = case when c.context_used + new.tokens_est >= c.context_budget then now() end
  where c.id = chat.id;
  return new;
end;
$$;

create trigger ai_messages_insert before insert on public.ai_messages
  for each row execute function private.ai_message_insert();

alter table public.ai_chats enable row level security;
alter table public.ai_messages enable row level security;
-- Chats and messages are written by the server (B3's tutor route); the student reads, renames, rates, reports and deletes.
grant select, delete on public.ai_chats to authenticated;
grant update (title) on public.ai_chats to authenticated;
grant select on public.ai_messages to authenticated;
grant update (feedback, reported, action_state) on public.ai_messages to authenticated;
create policy ai_chats_select on public.ai_chats for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy ai_chats_update on public.ai_chats for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy ai_chats_delete on public.ai_chats for delete to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy ai_messages_select on public.ai_messages for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy ai_messages_update on public.ai_messages for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ══ 5. AI usage: sessions per day and week ═══════════════════════════════

alter table public.ai_usage_daily rename column questions_used to sessions_used;
-- B3's daily token ceiling (Free 20k, Pro 150k, Max 500k).
alter table public.ai_usage_daily add column tokens_used integer not null default 0 check (tokens_used >= 0);
comment on table public.ai_usage_daily is 'Study sessions with Korepetytor AI per Europe/Warsaw day; written only by consume_ai_session() and the tutor route.';

create table public.ai_usage_weekly (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  week_start     date not null check (extract(isodow from week_start) = 1),  -- Monday, Europe/Warsaw
  sessions_used  smallint not null default 0 check (sessions_used >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (user_id, week_start)
);

create trigger ai_usage_weekly_updated_at before update on public.ai_usage_weekly
  for each row execute function private.set_updated_at();

alter table public.ai_usage_weekly enable row level security;
grant select on public.ai_usage_weekly to authenticated;
grant select, insert, update, delete on public.ai_usage_weekly to service_role;
create policy ai_usage_weekly_select on public.ai_usage_weekly for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- consume_ai_question (questions per day) is replaced by consume_ai_session (sessions per day and week).
drop function public.consume_ai_question();
drop function private.consume_ai_question();
drop function private.ai_daily_limit(public.plan_tier);

-- One study session at p_at: locks the day and week rows, refuses with EX429 (detail {"resets_at"}) when either is
-- spent, else counts one in both and returns {left, by}: what is left, the stricter of the two, and which one that is.
create function private.consume_ai_session_at(p_user uuid, p_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  lim record;
  day_ date := (p_at at time zone 'Europe/Warsaw')::date;
  week_ date := private.warsaw_week_start(p_at);
  day_used int;
  week_used int;
  day_left int;
  week_left int;
begin
  select * into lim from private.ai_limits(private.user_plan(p_user));
  insert into public.ai_usage_daily (user_id, day) values (p_user, day_) on conflict (user_id, day) do nothing;
  insert into public.ai_usage_weekly (user_id, week_start) values (p_user, week_) on conflict (user_id, week_start) do nothing;
  select d.sessions_used into day_used from public.ai_usage_daily d where d.user_id = p_user and d.day = day_ for update;
  select w.sessions_used into week_used from public.ai_usage_weekly w where w.user_id = p_user and w.week_start = week_ for update;

  if day_used >= lim.sessions_daily then
    raise exception using errcode = 'EX429', message = 'ai_daily_limit',
      detail = jsonb_build_object('resets_at', (day_ + 1)::timestamp at time zone 'Europe/Warsaw')::text;
  end if;
  if lim.sessions_weekly is not null and week_used >= lim.sessions_weekly then
    raise exception using errcode = 'EX429', message = 'ai_weekly_limit',
      detail = jsonb_build_object('resets_at', (week_ + 7)::timestamp at time zone 'Europe/Warsaw')::text;
  end if;

  update public.ai_usage_daily d set sessions_used = d.sessions_used + 1 where d.user_id = p_user and d.day = day_;
  update public.ai_usage_weekly w set sessions_used = w.sessions_used + 1 where w.user_id = p_user and w.week_start = week_;
  day_left := lim.sessions_daily - day_used - 1;
  week_left := case when lim.sessions_weekly is null then null else lim.sessions_weekly - week_used - 1 end;
  return jsonb_build_object(
    'left', least(day_left, coalesce(week_left, day_left)),
    'by', case when week_left is not null and week_left < day_left then 'week' else 'day' end
  );
end;
$$;

create function private.consume_ai_session()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  return private.consume_ai_session_at(uid, now());
end;
$$;

create function public.consume_ai_session()
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.consume_ai_session() $$;

-- ══ 6. tutor_memory ══════════════════════════════════════════════════════

create table public.tutor_memory (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id  uuid,  -- memory per plan (product definition v0.1); null = the whole account
  section          text not null check (section in ('learning', 'preferences', 'behavior')),
  text             text not null check (char_length(text) between 1 and 280),
  source           text not null check (source in ('auto', 'user')),
  key              text check (char_length(key) <= 120),  -- an auto item's stable key
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade,
  check (source = 'user' or key is not null)
);

create index tutor_memory_user_idx on public.tutor_memory (user_id, created_at desc);
create index tutor_memory_profile_user_idx on public.tutor_memory (exam_profile_id, user_id);
create unique index tutor_memory_key_idx on public.tutor_memory (user_id, key) where key is not null;
create trigger tutor_memory_updated_at before update on public.tutor_memory
  for each row execute function private.set_updated_at();

alter table public.tutor_memory enable row level security;
-- Added only through add_memory (the plan's cap); the student lists and deletes their own.
grant select, delete on public.tutor_memory to authenticated;
create policy tutor_memory_select on public.tutor_memory for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy tutor_memory_delete on public.tutor_memory for delete to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- One memory item within the plan's cap: Free 0 (EX403 memory_not_in_plan), Pro 30, Max 200 (EX429 memory_full).
-- An auto item with a key already kept is updated in place.
create function private.save_memory(p_user uuid, p_section text, p_text text, p_source text, p_key text default null, p_exam_profile uuid default null)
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
  if p_key is not null then
    update public.tutor_memory m set text = p_text, section = p_section where m.user_id = p_user and m.key = p_key returning m.id into saved;
    if saved is not null then return saved; end if;
  end if;
  if (select count(*) from public.tutor_memory m where m.user_id = p_user) >= cap then
    perform private.fail('EX429', 'memory_full');
  end if;
  insert into public.tutor_memory (user_id, exam_profile_id, section, text, source, key)
  values (p_user, p_exam_profile, p_section, p_text, p_source, p_key)
  returning id into saved;
  return saved;
end;
$$;

create function private.add_memory(p_section text, p_text text, p_exam_profile uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  return private.save_memory(uid, p_section, p_text, 'user', null, p_exam_profile);
end;
$$;

create function public.add_memory(p_section text, p_text text, p_exam_profile uuid default null)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.add_memory(p_section, p_text, p_exam_profile) $$;

-- ══ 7. activity_events ═══════════════════════════════════════════════════

create table public.activity_events (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id  uuid,
  kind             text not null check (kind in ('practice_started', 'practice_completed', 'simulation_completed', 'simulation_ended', 'topic_status', 'roadmap_change', 'profile', 'memory')),
  title            text not null check (char_length(title) <= 200),
  detail           text check (char_length(detail) <= 300),
  href             text check (href ~ '^/dashboard(/|$)' and char_length(href) <= 300),
  subject_id       uuid references public.subjects (id),
  created_at       timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade
);

create index activity_events_user_idx on public.activity_events (user_id, created_at desc);
create index activity_events_profile_user_idx on public.activity_events (exam_profile_id, user_id);
create index activity_events_subject_idx on public.activity_events (subject_id);

-- Kept 180 days: each insert prunes that student's older rows (no pg_cron on dev).
create function private.prune_activity_events()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.activity_events e where e.user_id = new.user_id and e.created_at < now() - interval '180 days';
  return null;
end;
$$;

create trigger activity_events_prune after insert on public.activity_events
  for each row execute function private.prune_activity_events();

alter table public.activity_events enable row level security;
-- Written only by RPCs and triggers (definer) and the service role.
grant select on public.activity_events to authenticated;
create policy activity_events_select on public.activity_events for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- ══ 8. Billing ═══════════════════════════════════════════════════════════

create table public.billing_customers (
  user_id             uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id  text not null unique check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create trigger billing_customers_updated_at before update on public.billing_customers
  for each row execute function private.set_updated_at();

create table public.subscriptions (
  id                    text primary key check (id ~ '^sub_[A-Za-z0-9]+$'),
  user_id               uuid not null references auth.users (id) on delete cascade,
  status                text not null check (status in ('incomplete', 'incomplete_expired', 'trialing', 'active', 'past_due', 'canceled', 'unpaid', 'paused')),
  price_id              text not null check (char_length(price_id) <= 100),
  plan                  text not null check (plan in ('pro', 'max')),
  period                text not null check (period in ('monthly', 'yearly')),
  current_period_end    timestamptz,
  cancel_at_period_end  boolean not null default false,
  updated_at            timestamptz not null default now()
);

create index subscriptions_user_idx on public.subscriptions (user_id, updated_at desc);

create table public.stripe_events (
  id           text primary key check (id ~ '^evt_[A-Za-z0-9]+$'),
  type         text not null check (char_length(type) <= 100),
  received_at  timestamptz not null default now()
);

alter table public.billing_customers enable row level security;
alter table public.subscriptions enable row level security;
alter table public.stripe_events enable row level security;
-- The webhook writes all three with the service role; the student reads their own customer and subscriptions.
grant select on public.billing_customers, public.subscriptions to authenticated;
grant select, insert, update, delete on public.billing_customers, public.subscriptions, public.stripe_events to service_role;
create policy billing_customers_select on public.billing_customers for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy subscriptions_select on public.subscriptions for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
-- stripe_events: RLS on, no policy, no student grant.

-- ══ 9. Topic availability ════════════════════════════════════════════════

-- Published canonical tasks per topic of a subject in an exam (a kind, "e8" / "matura", or a code, "mp"), counting tasks
-- tagged with the topic or any of its concepts. Counts only; never a task.
create function private.topic_task_counts(p_exam text, p_subject text)
returns table (topic_key text, published int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_exam is null or char_length(p_exam) > 20 or p_subject is null or char_length(p_subject) > 20 then
    perform private.fail('EX422', 'invalid_filters');
  end if;
  return query
    select tp.key, count(distinct t.id)::int
    from public.topics tp
    join public.subjects s on s.id = tp.subject_id and s.code = p_subject
    left join public.topics tag on tag.id = tp.id or (tag.kind = 'concept' and tag.parent_id = tp.id)
    left join public.task_topics tt on tt.topic_id = tag.id
    left join public.tasks t on t.id = tt.task_id and t.status = 'published' and t.duplicate_of is null
      and exists (
        select 1 from public.papers p join public.exams e on e.id = p.exam_id
        where p.id = t.paper_id and p.status = 'published' and p.subject_id = s.id and (e.code = p_exam or e.kind = p_exam)
      )
    where tp.kind = 'topic'
    group by tp.key
    order by tp.key;
end;
$$;

create function public.topic_task_counts(p_exam text, p_subject text)
returns table (topic_key text, published int)
language sql
stable
security invoker
set search_path = ''
as $$ select * from private.topic_task_counts(p_exam, p_subject) $$;

-- ══ Privileges ═══════════════════════════════════════════════════════════

revoke execute on function
  private.ai_limits(public.plan_tier),
  private.warsaw_week_start(timestamptz),
  private.create_user_settings(),
  private.check_template_cap(),
  private.ai_chat_insert(),
  private.ai_message_insert(),
  private.consume_ai_session_at(uuid, timestamptz),
  private.save_memory(uuid, text, text, text, text, uuid),
  private.prune_activity_events()
from public, anon, authenticated;

revoke execute on function
  private.create_tutor_agent(text, text, text, text, text[], text),
  private.consume_ai_session(),
  private.add_memory(text, text, uuid),
  private.topic_task_counts(text, text),
  public.create_tutor_agent(text, text, text, text, text[], text),
  public.consume_ai_session(),
  public.add_memory(text, text, uuid),
  public.topic_task_counts(text, text)
from public, anon;

grant execute on function
  private.create_tutor_agent(text, text, text, text, text[], text),
  private.consume_ai_session(),
  private.add_memory(text, text, uuid),
  private.topic_task_counts(text, text),
  public.create_tutor_agent(text, text, text, text, text[], text),
  public.consume_ai_session(),
  public.add_memory(text, text, uuid),
  public.topic_task_counts(text, text)
to authenticated;

-- The server (service role) writes chats, messages, auto memory and activity for B3.
grant select, insert, update, delete on
  public.user_settings, public.practice_templates, public.tutor_agents, public.ai_chats, public.ai_messages,
  public.tutor_memory, public.activity_events
to service_role;
grant execute on function private.consume_ai_session_at(uuid, timestamptz), private.save_memory(uuid, text, text, text, text, uuid) to service_role;
