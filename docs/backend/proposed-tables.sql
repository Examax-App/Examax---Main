-- =============================================================================
-- Examax — PROPOSED tables for the dashboard's user-owned data
-- =============================================================================
--
-- STATUS: PROPOSAL ONLY. Not a migration, not applied anywhere, not in
-- supabase/migrations/. The user approves it first; then it is split into
-- migrations with `supabase migration new`, pgTAP tests and advisors, as
-- docs/database/SCHEMA.md §12 sets out.
--
-- Covers what the dashboard keeps in the browser today (lib/dashboard/types.ts,
-- `DashboardState`) and SCHEMA.md doesn't create yet. The mapping of every
-- state key, and what already has a table, is in docs/backend/DATA-CONTRACT.md.
--
-- Conventions (SCHEMA.md §1), kept throughout:
--   * uuid pk default gen_random_uuid(); the owner column is `user_id` →
--     profiles(id) on delete cascade, as in SCHEMA.md's learning core.
--   * created_at / updated_at timestamptz, updated_at kept by the existing
--     private.set_updated_at() trigger.
--   * closed sets as check constraints; every text and jsonb capped.
--   * an index on every foreign key; RLS on every table; policies name their
--     role and wrap (select auth.uid()); user rows also require it not null.
--   * grants explicit (the defaults are revoked in the conventions migration).
--   * rows the server must vouch for (assistant messages, usage, activity from
--     RPCs) have no write grant for `authenticated`; only RPC bodies in
--     `private` (security definer, search_path = '') write them.
--   * exam-profile-scoped rows reference exam_profiles through (id, user_id),
--     so a row can't point at another student's exam profile.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 0. Supporting change: exam_profiles(id, user_id) is unique, so child tables
--    can reference both columns and ownership is enforced by the foreign key.
-- -----------------------------------------------------------------------------
alter table public.exam_profiles
  add constraint exam_profiles_id_user_key unique (id, user_id);


-- -----------------------------------------------------------------------------
-- 1. user_settings — Settings, the first-visit flags, the onboarding answers
--    the app keeps (DashboardState.settings, .tour, .passkeyPrompt, .aiIntro,
--    .profile.source, .profile.status). 1:1 with profiles.
-- -----------------------------------------------------------------------------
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
  -- { "<NotificationKey>": { "email": bool, "push": bool } } — ten fixed keys.
  notifications         jsonb not null default '{}' check (jsonb_typeof(notifications) = 'object' and pg_column_size(notifications) <= 2048),
  ai_tone               text not null default 'warm' check (ai_tone in ('warm', 'direct', 'motivating')),
  ai_auto_practice      boolean not null default false,
  ai_proactive          boolean not null default true,
  ai_use_memory         boolean not null default true,
  ai_auto_memory        boolean not null default true,
  tour_state            text not null default 'pending' check (tour_state in ('pending', 'running', 'done')),
  -- The passkey announcement: shown once per account (Round 1, task 7).
  passkey_prompt_state  text not null default 'pending' check (passkey_prompt_state in ('pending', 'done')),
  ai_intro_state        text not null default 'pending' check (ai_intro_state in ('pending', 'done')),
  -- "Skąd dowiedziałeś się o Examax?" — one of the onboarding's fixed answers.
  discovery_source      text check (char_length(discovery_source) <= 40),
  learner_status        text check (learner_status in ('student', 'graduate')),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);

create trigger user_settings_updated_at before update on public.user_settings
  for each row execute function private.set_updated_at();

alter table public.user_settings enable row level security;
grant select, insert, update on public.user_settings to authenticated;
create policy user_settings_select on public.user_settings for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy user_settings_insert on public.user_settings for insert to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy user_settings_update on public.user_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 2. user_topic_prefs — the student's own marks on their roadmap
--    (DashboardState.topicPrefs[examProfileId][topicKey]). SCHEMA.md §8 sketches
--    this as user_node_progress over roadmap_nodes; until roadmap nodes exist,
--    the marks hang off topics directly.
-- -----------------------------------------------------------------------------
create table public.user_topic_prefs (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id  uuid not null,
  topic_id         uuid not null references public.topics (id) on delete cascade,
  familiar         boolean not null default false,  -- "Już umiem"
  lesson_done      boolean not null default false,
  removed          boolean not null default false,  -- off the plan, never deleted
  added            boolean not null default false,  -- added from outside the exam's scope
  priority         smallint check (priority between 0 and 999),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade,
  unique (exam_profile_id, topic_id)
);

create index user_topic_prefs_user_idx on public.user_topic_prefs (user_id);
create index user_topic_prefs_profile_user_idx on public.user_topic_prefs (exam_profile_id, user_id);
create index user_topic_prefs_topic_idx on public.user_topic_prefs (topic_id);
create trigger user_topic_prefs_updated_at before update on public.user_topic_prefs
  for each row execute function private.set_updated_at();

alter table public.user_topic_prefs enable row level security;
grant select, insert, update, delete on public.user_topic_prefs to authenticated;
create policy user_topic_prefs_all on public.user_topic_prefs for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 3. training_sessions / session_tasks — the columns a practice has that
--    SCHEMA.md's tables don't (DashboardState.practices: title, origin, reason,
--    "Pomoc AI", position, clock, the saved training it came from, typed but
--    unsent answers).
-- -----------------------------------------------------------------------------
alter table public.training_sessions
  add column title            text check (char_length(title) <= 80),
  add column origin           text not null default 'custom'
    check (origin in ('custom', 'library', 'recommended', 'ai', 'review', 'diagnostic', 'routine', 'simulation')),
  add column reason           text check (char_length(reason) <= 300),
  -- "Pomoc AI": { "explain": bool, "hints": bool, "similar": bool }
  add column assist           jsonb check (assist is null or (jsonb_typeof(assist) = 'object' and pg_column_size(assist) <= 256)),
  add column current_position smallint not null default 0 check (current_position >= 0),
  add column elapsed_ms       bigint not null default 0 check (elapsed_ms >= 0),
  add column template_id      uuid;  -- → practice_templates (below), on delete set null

alter table public.session_tasks
  add column draft_text text check (char_length(draft_text) <= 5000);  -- typed, not yet submitted

-- The student may now keep their position, clock and drafts (column grants, as SCHEMA.md does for `filters`).
grant update (current_position, elapsed_ms) on public.training_sessions to authenticated;
grant update (draft_text) on public.session_tasks to authenticated;


-- -----------------------------------------------------------------------------
-- 4. practice_templates — "Zapisz jako własny" (DashboardState.templates).
-- -----------------------------------------------------------------------------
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

alter table public.practice_templates enable row level security;
grant select, insert, update, delete on public.practice_templates to authenticated;
create policy practice_templates_all on public.practice_templates for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

alter table public.training_sessions
  add constraint training_sessions_template_fk foreign key (template_id)
    references public.practice_templates (id) on delete set null;
create index training_sessions_template_idx on public.training_sessions (template_id);


-- -----------------------------------------------------------------------------
-- 5. training_share_codes — "Udostępnij": a 6-character code for a saved
--    training. The owner manages their codes; anyone signed in reads a
--    training by code only through the RPC below, which returns its settings
--    and nothing about the owner.
-- -----------------------------------------------------------------------------
create table public.training_share_codes (
  code         text primary key check (code ~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$'),
  template_id  uuid not null unique references public.practice_templates (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz
);

create index training_share_codes_user_idx on public.training_share_codes (user_id);

alter table public.training_share_codes enable row level security;
grant select, insert, delete on public.training_share_codes to authenticated;
grant update (revoked_at) on public.training_share_codes to authenticated;
create policy training_share_codes_owner on public.training_share_codes for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check (
    (select auth.uid()) is not null and (select auth.uid()) = user_id
    and exists (select 1 from public.practice_templates t where t.id = template_id and t.user_id = (select auth.uid()))
  );

-- get_shared_training(code): the body in `private` (security definer), a security invoker wrapper in
-- `public`, execute to authenticated only — the SCHEMA.md §5 pattern. EX404 for an unknown or revoked
-- code; EX429 past 20 lookups a minute (codes are short, so guessing is rate-limited).
create function private.get_shared_training(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  result jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = 'EX401';
  end if;
  if p_code !~ '^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$' then
    raise exception 'invalid code' using errcode = 'EX422';
  end if;
  -- Rate limit: see "Backend needs" in DATA-CONTRACT.md (a small lookups log or pg advisory counter).
  select jsonb_build_object('code', c.code, 'title', t.title, 'subject', s.code, 'mode', t.mode, 'filters', t.filters)
    into result
    from public.training_share_codes c
    join public.practice_templates t on t.id = c.template_id
    join public.subjects s on s.id = t.subject_id
   where c.code = p_code and c.revoked_at is null;
  if result is null then
    raise exception 'unknown code' using errcode = 'EX404';
  end if;
  return result;
end;
$$;

create function public.get_shared_training(p_code text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.get_shared_training(p_code) $$;

revoke execute on function private.get_shared_training(text) from public, anon;
revoke execute on function public.get_shared_training(text) from public, anon;
grant execute on function private.get_shared_training(text) to authenticated;
grant execute on function public.get_shared_training(text) to authenticated;


-- -----------------------------------------------------------------------------
-- 6. tutor_agents — custom tutors ("Korepetytorzy"; DashboardState.agents).
--    SCHEMA.md §8 calls this `agents`.
-- -----------------------------------------------------------------------------
create table public.tutor_agents (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 40),
  face         text not null check (char_length(face) <= 24),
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
grant select, insert, update, delete on public.tutor_agents to authenticated;
create policy tutor_agents_all on public.tutor_agents for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 7. ai_chats / ai_messages — Korepetytor AI conversations, each one study
--    session with its context budget (DashboardState.chats). SCHEMA.md §8
--    calls these conversations / messages. The student writes their own
--    messages; assistant messages come from the server only.
-- -----------------------------------------------------------------------------
create table public.ai_chats (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id     uuid,
  agent_id            uuid references public.tutor_agents (id) on delete set null,  -- null = Korepetytor AI itself
  title               text not null default '' check (char_length(title) <= 120),
  -- A conversation opened inside a practice is about one task.
  context_session_task_id uuid references public.session_tasks (id) on delete set null,
  -- The study session (2026-11-13): opened by the first message, closed when its context is spent or left.
  session_started_at  timestamptz,
  session_closed_at   timestamptz,
  context_used        integer not null default 0 check (context_used >= 0),
  -- The plan's budget when the session opened (Free 1600, Pro 8000, Max 24000 estimated tokens).
  context_budget      integer check (context_budget between 1 and 200000),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete set null (exam_profile_id)
);

create index ai_chats_user_idx on public.ai_chats (user_id, updated_at desc);
create index ai_chats_profile_user_idx on public.ai_chats (exam_profile_id, user_id);
create index ai_chats_agent_idx on public.ai_chats (agent_id);
create index ai_chats_session_task_idx on public.ai_chats (context_session_task_id);
create trigger ai_chats_updated_at before update on public.ai_chats
  for each row execute function private.set_updated_at();

alter table public.ai_chats enable row level security;
-- Sessions open and close through the tutor RPC (it counts usage and the budget); the student may rename or delete.
grant select, delete on public.ai_chats to authenticated;
grant update (title) on public.ai_chats to authenticated;
create policy ai_chats_select on public.ai_chats for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy ai_chats_update on public.ai_chats for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy ai_chats_delete on public.ai_chats for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.ai_messages (
  id            uuid primary key default gen_random_uuid(),
  chat_id       uuid not null references public.ai_chats (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  role          text not null check (role in ('user', 'assistant')),
  content       text not null check (char_length(content) <= 20000),
  -- Estimated tokens this message added to the session (engine estimateTokens).
  tokens_est    integer not null default 0 check (tokens_est >= 0),
  -- What the student attached: [{ kind, ref, label, detail }], at most a few.
  attachments   jsonb check (attachments is null or (jsonb_typeof(attachments) = 'array' and pg_column_size(attachments) <= 4096)),
  steps         text[] check (cardinality(steps) <= 12),
  suggestions   text[] check (cardinality(suggestions) <= 6),
  -- A change the tutor proposes (TutorAction) and whether the student took it.
  action        jsonb check (action is null or pg_column_size(action) <= 4096),
  action_state  text check (action_state in ('pending', 'done', 'declined')),
  feedback      text check (feedback in ('up', 'down')),
  reported      text check (char_length(reported) <= 500),
  created_at    timestamptz not null default now()
);

create index ai_messages_chat_idx on public.ai_messages (chat_id, created_at);
create index ai_messages_user_idx on public.ai_messages (user_id);

alter table public.ai_messages enable row level security;
-- Messages are written by the tutor RPC (it checks the session, counts tokens and writes the reply).
-- The student may only rate, report or answer a proposed action on their own rows.
grant select on public.ai_messages to authenticated;
grant update (feedback, reported, action_state) on public.ai_messages to authenticated;
create policy ai_messages_select on public.ai_messages for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy ai_messages_update on public.ai_messages for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 8. ai_usage_weekly — the weekly cap beside SCHEMA.md's ai_usage_daily
--    (DashboardState.usage.week / weekSessions). Written only by the session
--    RPC; see "Backend needs" for the new consume_ai_session() signature.
-- -----------------------------------------------------------------------------
create table public.ai_usage_weekly (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  week_start     date not null check (extract(isodow from week_start) = 1),  -- Monday, Europe/Warsaw
  sessions_used  smallint not null default 0 check (sessions_used >= 0),
  primary key (user_id, week_start)
);

alter table public.ai_usage_weekly enable row level security;
grant select on public.ai_usage_weekly to authenticated;
create policy ai_usage_weekly_select on public.ai_usage_weekly for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 9. routines — the tutor's scheduled work (DashboardState.routines).
-- -----------------------------------------------------------------------------
create table public.routines (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id   uuid not null,
  agent_id          uuid references public.tutor_agents (id) on delete set null,  -- null = Korepetytor AI
  type              text not null check (type in ('study', 'review', 'reminder')),
  title             text not null check (char_length(title) between 1 and 80),
  days              smallint[] not null default '{}' check (days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  run_time          time not null,
  before_exam_days  smallint check (before_exam_days between 1 and 365),
  subject_id        uuid not null references public.subjects (id),
  minutes           smallint not null check (minutes between 5 and 240),
  active            boolean not null default true,
  runs              integer not null default 0 check (runs >= 0),
  last_run_at       timestamptz,
  next_run_at       timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade,
  check (cardinality(days) > 0 or before_exam_days is not null)
);

create index routines_user_idx on public.routines (user_id);
create index routines_profile_user_idx on public.routines (exam_profile_id, user_id);
create index routines_agent_idx on public.routines (agent_id);
create index routines_subject_idx on public.routines (subject_id);
create index routines_due_idx on public.routines (next_run_at) where active;  -- the scheduler's scan
create trigger routines_updated_at before update on public.routines
  for each row execute function private.set_updated_at();

alter table public.routines enable row level security;
-- runs / last_run_at / next_run_at are the scheduler's (service role); the student edits the rest.
grant select, insert, delete on public.routines to authenticated;
grant update (agent_id, type, title, days, run_time, before_exam_days, subject_id, minutes, active) on public.routines to authenticated;
create policy routines_all on public.routines for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 10. tutor_memory — "Pamięć Korepetytora" (DashboardState.memory and
--     .memoryDismissed). A removed auto item keeps its row with deleted_at,
--     so it isn't written back ("memoryDismissed") and can be restored.
-- -----------------------------------------------------------------------------
create table public.tutor_memory (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id  uuid,  -- memory per plan (product definition v0.1); null = the whole account
  section          text not null check (section in ('learning', 'preferences', 'behavior')),
  text             text not null check (char_length(text) between 1 and 500),
  source           text not null check (source in ('auto', 'user')),
  key              text check (char_length(key) <= 120),  -- an auto item's stable key
  deleted_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade,
  check (source = 'user' or key is not null)
);

create index tutor_memory_user_idx on public.tutor_memory (user_id) where deleted_at is null;
create index tutor_memory_profile_user_idx on public.tutor_memory (exam_profile_id, user_id);
create unique index tutor_memory_key_idx on public.tutor_memory (user_id, key) where key is not null;
create trigger tutor_memory_updated_at before update on public.tutor_memory
  for each row execute function private.set_updated_at();

alter table public.tutor_memory enable row level security;
-- Auto items are written by the server; the student adds their own, edits text and removes (soft delete).
grant select on public.tutor_memory to authenticated;
grant insert (section, text, source, exam_profile_id, user_id) on public.tutor_memory to authenticated;
grant update (text, deleted_at) on public.tutor_memory to authenticated;
create policy tutor_memory_select on public.tutor_memory for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy tutor_memory_insert on public.tutor_memory for insert to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id and source = 'user');
create policy tutor_memory_update on public.tutor_memory for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 11. activity_events — "Ostatnia praca" and the activity log
--     (DashboardState.activity). Written by the RPCs and triggers that cause
--     them (a finished session, a status change); read-only for the student.
-- -----------------------------------------------------------------------------
create table public.activity_events (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id  uuid,
  kind             text not null check (kind in ('practice_started', 'practice_completed', 'simulation_completed', 'simulation_ended', 'topic_status', 'roadmap_change', 'profile', 'routine_run', 'memory')),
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

alter table public.activity_events enable row level security;
grant select on public.activity_events to authenticated;
create policy activity_events_select on public.activity_events for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);


-- -----------------------------------------------------------------------------
-- 12. scratchpad_pages — Brudnopis, one page per task of a session (or one for
--     a whole simulation paper). Today: localStorage `examax:dashboard:scratch:<owner>`.
--     Strokes: [{ "c": "ink|blue|red|green", "p": [[x, y, pressure?], …] }].
-- -----------------------------------------------------------------------------
create table public.scratchpad_pages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  session_id  uuid not null references public.training_sessions (id) on delete cascade,
  task_id     uuid references public.tasks (id),  -- null = the paper's single Brudnopis page
  strokes     jsonb not null default '[]' check (jsonb_typeof(strokes) = 'array' and pg_column_size(strokes) <= 262144),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique nulls not distinct (session_id, task_id)
);

create index scratchpad_pages_user_idx on public.scratchpad_pages (user_id);
create index scratchpad_pages_task_idx on public.scratchpad_pages (task_id);
create trigger scratchpad_pages_updated_at before update on public.scratchpad_pages
  for each row execute function private.set_updated_at();

alter table public.scratchpad_pages enable row level security;
grant select, insert, update, delete on public.scratchpad_pages to authenticated;
create policy scratchpad_pages_all on public.scratchpad_pages for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check (
    (select auth.uid()) is not null and (select auth.uid()) = user_id
    and exists (select 1 from public.training_sessions s where s.id = session_id and s.user_id = (select auth.uid()))
  );


-- -----------------------------------------------------------------------------
-- 13. simulation_notes and simulation_marks — a sitting's "Notatki" and the
--     highlighter and pen on its sheets (SimulationAttempt.notes, .marks).
--     simulation_runs (the report) is SCHEMA.md §8's.
-- -----------------------------------------------------------------------------
create table public.simulation_notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  session_id  uuid not null references public.training_sessions (id) on delete cascade,
  task_id     uuid not null references public.tasks (id),
  text        text not null check (char_length(text) between 1 and 1000),
  created_at  timestamptz not null default now()
);

create index simulation_notes_session_idx on public.simulation_notes (session_id, created_at);
create index simulation_notes_user_idx on public.simulation_notes (user_id);
create index simulation_notes_task_idx on public.simulation_notes (task_id);

create table public.simulation_marks (
  session_id  uuid not null references public.training_sessions (id) on delete cascade,
  page        smallint not null check (page >= 1),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  -- [{ "tool": "highlight|pen", "points": [x, y, …] }] in A4 px (794 × 1123)
  marks       jsonb not null default '[]' check (jsonb_typeof(marks) = 'array' and pg_column_size(marks) <= 262144),
  updated_at  timestamptz not null default now(),
  primary key (session_id, page)
);

create index simulation_marks_user_idx on public.simulation_marks (user_id);
create trigger simulation_marks_updated_at before update on public.simulation_marks
  for each row execute function private.set_updated_at();

alter table public.simulation_notes enable row level security;
alter table public.simulation_marks enable row level security;
grant select, insert, delete on public.simulation_notes to authenticated;
grant select, insert, update, delete on public.simulation_marks to authenticated;
create policy simulation_notes_all on public.simulation_notes for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check (
    (select auth.uid()) is not null and (select auth.uid()) = user_id
    and exists (select 1 from public.training_sessions s where s.id = session_id and s.user_id = (select auth.uid()) and s.kind = 'simulation')
  );
create policy simulation_marks_all on public.simulation_marks for all to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check (
    (select auth.uid()) is not null and (select auth.uid()) = user_id
    and exists (select 1 from public.training_sessions s where s.id = session_id and s.user_id = (select auth.uid()) and s.kind = 'simulation')
  );


-- -----------------------------------------------------------------------------
-- 14. oral_prompts — Matura ustna task cards (content, like `tasks`).
--     Readable when published; written by the service role only. A recording,
--     if one is ever added, goes to a private `oral-audio` bucket served by a
--     same-origin route, as figures are (SCHEMA.md §7).
-- -----------------------------------------------------------------------------
create table public.oral_prompts (
  id             uuid primary key default gen_random_uuid(),
  subject_id     uuid not null references public.subjects (id),
  text           text not null check (char_length(text) between 1 and 2000),
  criteria       text[] not null check (cardinality(criteria) between 1 and 8),
  prep_seconds   smallint not null default 900 check (prep_seconds between 0 and 3600),
  speak_seconds  smallint not null default 600 check (speak_seconds between 60 and 3600),
  audio_path     text check (char_length(audio_path) <= 300),
  status         public.task_status not null default 'draft',
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index oral_prompts_subject_idx on public.oral_prompts (subject_id) where status = 'published';
create trigger oral_prompts_updated_at before update on public.oral_prompts
  for each row execute function private.set_updated_at();

alter table public.oral_prompts enable row level security;
grant select on public.oral_prompts to anon, authenticated;
create policy oral_prompts_published on public.oral_prompts for select to anon, authenticated
  using (status = 'published');
