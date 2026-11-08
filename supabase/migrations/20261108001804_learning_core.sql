-- B. Learning core (docs/database/SCHEMA.md §4).
--
-- One student's own data, readable by its owner only. Rows the server must
-- vouch for (attempts, mastery, usage, the plan) have no write grant for
-- students: only the functions and the service role write them.

-- ── profiles ──────────────────────────────────────────────────────────────
-- First name only: no last name, age, birth date, school or email copy.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  first_name text check (char_length(first_name) <= 40),
  onboarding_state text not null default 'pending' check (onboarding_state in ('pending', 'done', 'skipped')),
  active_exam_profile_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── user_plans ────────────────────────────────────────────────────────────
-- The plan in its own table with NO write grant for anon or authenticated:
-- a later `grant update on profiles` can never make it writable. Only the
-- service role (the Stripe webhook, on the server) changes it.
create table public.user_plans (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  plan public.plan_tier not null default 'free',
  source text not null default 'default' check (source in ('default', 'stripe')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── exam_profiles ─────────────────────────────────────────────────────────
create table public.exam_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  exam_kind text not null check (exam_kind in ('e8', 'matura', 'exploring')),
  level text check (level in ('basic', 'extended')),
  subjects text[] not null check (cardinality(subjects) between 1 and 3 and subjects <@ array['math', 'polish', 'english']),
  exam_date date not null,
  pace smallint not null check (pace in (3, 5, 7)),
  confidence smallint not null check (confidence between 0 and 4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index exam_profiles_user_id_idx on public.exam_profiles (user_id);

alter table public.profiles
  add constraint profiles_active_exam_profile_id_fkey
  foreign key (active_exam_profile_id) references public.exam_profiles (id) on delete set null;

create index profiles_active_exam_profile_id_idx on public.profiles (active_exam_profile_id);

-- The active exam profile must be one of the student's own.
create function private.check_active_exam_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.active_exam_profile_id is not null
     and not exists (select 1 from public.exam_profiles e where e.id = new.active_exam_profile_id and e.user_id = new.id) then
    raise exception using errcode = 'EX403', message = 'not_own_exam_profile';
  end if;
  return new;
end;
$$;

revoke execute on function private.check_active_exam_profile() from public, anon, authenticated;

create trigger profiles_check_active_exam_profile
  before insert or update of active_exam_profile_id on public.profiles
  for each row execute function private.check_active_exam_profile();

-- ── training_sessions ─────────────────────────────────────────────────────
create table public.training_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  exam_profile_id uuid references public.exam_profiles (id) on delete set null,
  kind public.session_kind not null,
  mode public.session_mode not null,
  subject_id uuid not null references public.subjects (id),
  paper_id uuid references public.papers (id),
  filters jsonb not null default '{}' check (jsonb_typeof(filters) = 'object' and pg_column_size(filters) <= 4096),
  status public.session_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  deadline timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A simulation is sat in exam mode, on a paper, against the clock; nothing else is.
  check ((kind = 'simulation') = (mode = 'exam')),
  check (kind <> 'simulation' or (paper_id is not null and deadline is not null))
);

create index training_sessions_user_started_idx on public.training_sessions (user_id, started_at desc);
create index training_sessions_exam_profile_id_idx on public.training_sessions (exam_profile_id);
create index training_sessions_subject_id_idx on public.training_sessions (subject_id);
create index training_sessions_paper_id_idx on public.training_sessions (paper_id);
-- The simulation lock (SCHEMA.md §6) looks up a student's sitting in progress.
create index training_sessions_live_simulation_idx on public.training_sessions (user_id) where kind = 'simulation' and status = 'in_progress';

-- ── session_tasks ─────────────────────────────────────────────────────────
create table public.session_tasks (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.training_sessions (id) on delete cascade,
  task_id uuid not null references public.tasks (id),
  position smallint not null check (position >= 1),
  tries smallint not null default 0,
  hints_used smallint not null default 0 check (hints_used between 0 and 3),
  revealed_at timestamptz,
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Deferred, so "Daj inny przykład" can shift the positions after it in one statement.
  constraint session_tasks_session_position_key unique (session_id, position) deferrable initially deferred,
  constraint session_tasks_session_task_key unique (session_id, task_id)
);

create index session_tasks_task_id_idx on public.session_tasks (task_id);

-- ── attempts ──────────────────────────────────────────────────────────────
-- Insert-only, written by submit_attempt and finish_session.
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  task_id uuid not null references public.tasks (id),
  session_id uuid not null references public.training_sessions (id) on delete cascade,
  session_task_id uuid not null references public.session_tasks (id) on delete cascade,
  try_number smallint not null check (try_number >= 1),
  answer jsonb not null check (pg_column_size(answer) <= 8192),
  answer_raw text check (char_length(answer_raw) <= 5000),
  status public.attempt_status not null,
  points smallint check (points >= 0),
  correct boolean,
  -- The one attempt per student and task that counts for mastery and readiness (SCHEMA.md §6).
  is_first boolean not null default false,
  time_ms int check (time_ms >= 0),
  hints_used smallint not null default 0,
  tutor_used boolean not null default false,
  marked_by text check (marked_by in ('sql', 'ai', 'human')),
  created_at timestamptz not null default now()
);

create index attempts_user_created_idx on public.attempts (user_id, created_at desc);
create index attempts_task_id_idx on public.attempts (task_id);
create index attempts_session_id_idx on public.attempts (session_id);
create index attempts_session_task_id_idx on public.attempts (session_task_id);
create unique index attempts_first_per_task_key on public.attempts (user_id, task_id) where is_first;

-- ── user_topic_mastery ────────────────────────────────────────────────────
-- A table kept current by private.apply_attempt_to_mastery, in the same
-- transaction as the attempt it counts (SCHEMA.md §4 says why not a view).
create table public.user_topic_mastery (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic_id uuid not null references public.topics (id),
  answered int not null default 0,
  correct int not null default 0,
  recent boolean[] not null default '{}' check (cardinality(recent) <= 10),
  wrong_streak smallint not null default 0,
  score smallint not null default 0 check (score between 0 and 100),
  last_practiced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);

create index user_topic_mastery_topic_id_idx on public.user_topic_mastery (topic_id);

-- ── ai_usage_daily ────────────────────────────────────────────────────────
-- Incremented only by public.consume_ai_question().
create table public.ai_usage_daily (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  questions_used smallint not null default 0 check (questions_used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

-- ── private.signup_failures ───────────────────────────────────────────────
-- What handle_new_user could not create. No FK, so logging itself can't fail;
-- no personal data beyond the user's id.
create table private.signup_failures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  error text not null,
  created_at timestamptz not null default now()
);

alter table private.signup_failures enable row level security;

-- ── updated_at triggers ───────────────────────────────────────────────────
create trigger profiles_updated_at before update on public.profiles for each row execute function private.set_updated_at();
create trigger user_plans_updated_at before update on public.user_plans for each row execute function private.set_updated_at();
create trigger exam_profiles_updated_at before update on public.exam_profiles for each row execute function private.set_updated_at();
create trigger training_sessions_updated_at before update on public.training_sessions for each row execute function private.set_updated_at();
create trigger session_tasks_updated_at before update on public.session_tasks for each row execute function private.set_updated_at();
create trigger user_topic_mastery_updated_at before update on public.user_topic_mastery for each row execute function private.set_updated_at();
create trigger ai_usage_daily_updated_at before update on public.ai_usage_daily for each row execute function private.set_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.user_plans enable row level security;
alter table public.exam_profiles enable row level security;
alter table public.training_sessions enable row level security;
alter table public.session_tasks enable row level security;
alter table public.attempts enable row level security;
alter table public.user_topic_mastery enable row level security;
alter table public.ai_usage_daily enable row level security;

create policy "own profile is readable" on public.profiles
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = id);

create policy "own profile is editable" on public.profiles
  for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "own plan is readable" on public.user_plans
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own exam profiles are readable" on public.exam_profiles
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own exam profiles can be added" on public.exam_profiles
  for insert to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own exam profiles are editable" on public.exam_profiles
  for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "own exam profiles can be removed" on public.exam_profiles
  for delete to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own sessions are readable" on public.training_sessions
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own sessions' filters are editable" on public.training_sessions
  for update to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "tasks of own sessions are readable" on public.session_tasks
  for select to authenticated
  using (
    (select auth.uid()) is not null
    and exists (select 1 from public.training_sessions s where s.id = session_tasks.session_id and s.user_id = (select auth.uid()))
  );

create policy "tasks of own sessions can be flagged" on public.session_tasks
  for update to authenticated
  using (
    (select auth.uid()) is not null
    and exists (select 1 from public.training_sessions s where s.id = session_tasks.session_id and s.user_id = (select auth.uid()))
  )
  with check (
    exists (select 1 from public.training_sessions s where s.id = session_tasks.session_id and s.user_id = (select auth.uid()))
  );

create policy "own attempts are readable" on public.attempts
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own mastery is readable" on public.user_topic_mastery
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

create policy "own AI usage is readable" on public.ai_usage_daily
  for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- private.signup_failures: RLS on, no policies, no grants.

-- ── Grants ────────────────────────────────────────────────────────────────
-- Column grants: a student edits these fields and nothing else.
grant select on table public.profiles to authenticated;
grant update (first_name, onboarding_state, active_exam_profile_id) on table public.profiles to authenticated;

grant select on table public.user_plans to authenticated;

grant select, insert, update, delete on table public.exam_profiles to authenticated;

grant select on table public.training_sessions to authenticated;
grant update (filters) on table public.training_sessions to authenticated;

grant select on table public.session_tasks to authenticated;
grant update (flagged) on table public.session_tasks to authenticated;

grant select on table public.attempts, public.user_topic_mastery, public.ai_usage_daily to authenticated;

grant select, insert, update, delete on table
  public.profiles, public.user_plans, public.exam_profiles, public.training_sessions, public.session_tasks,
  public.attempts, public.user_topic_mastery, public.ai_usage_daily
  to service_role;

-- ── Sign-up ───────────────────────────────────────────────────────────────
-- Creates the profile and plan rows for a new account. It can never block a
-- sign-up: any failure is logged to private.signup_failures with a WARNING,
-- and ensure_profile() creates the rows on first use. It never reads
-- raw_user_meta_data, which the user can edit.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
    insert into public.user_plans (user_id) values (new.id) on conflict (user_id) do nothing;
  exception when others then
    begin
      insert into private.signup_failures (user_id, error) values (new.id, sqlstate || ': ' || sqlerrm);
    exception when others then
      null; -- logging must not block the sign-up either
    end;
    raise warning 'handle_new_user could not create the profile of %: %', new.id, sqlerrm;
  end;
  return new;
end;
$$;

revoke execute on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- The caller's missing profile and plan rows, created on first use (the
-- dashboard's server helper calls it when it first resolves a signed-in user).
create function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  result public.profiles;
begin
  if uid is null then
    raise exception using errcode = 'EX401', message = 'not_signed_in';
  end if;
  insert into public.profiles (id) values (uid) on conflict (id) do nothing;
  insert into public.user_plans (user_id) values (uid) on conflict (user_id) do nothing;
  select * into result from public.profiles where id = uid;
  return result;
end;
$$;

revoke execute on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;
