-- E1 (round 2026-11-21b): the per-user backend's missing pieces, from the E0 inventory (DATA-CONTRACT §9.1.1), with the
-- director's decisions of 21 Nov (production-rollout.md, "decided 21 Nov, director"):
--   Pamięć AI is Max only (Free 0, Pro 0, Max 200); P1 auto memory is derived, only the student's items are stored;
--   P2 the week is summed from ai_usage_daily (ai_usage_weekly dropped); P3 user_topic_mastery stays the one maintained
--   aggregate; P4 pen marks in session_tasks.marks; P5 ai_chats.message_count dropped; P6 notifications_seen_at;
--   P7 saved_tasks parked (untouched); P8 training_sessions.title only for a custom name; P9 AI assist in filters.
-- docs/database/SCHEMA.md §4b.

-- ══ 1. The numbers (one server copy of lib/dashboard/plans.ts PLAN_LIMITS) ════

-- Pamięć AI: Max only (memory_items: Free 0, Pro 0, Max 200). The rest as B1.
create or replace function private.ai_limits(p_plan public.plan_tier)
returns table (sessions_daily int, sessions_weekly int, context_budget int, chats_kept int, memory_items int, tutor_agents int, daily_tokens int)
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'max' then 30 when 'pro' then 10 else 3 end,
         case p_plan when 'max' then 120 when 'pro' then 40 end,
         case p_plan when 'max' then 24000 when 'pro' then 8000 else 1600 end,
         case p_plan when 'max' then 1000 when 'pro' then 200 else 20 end,
         case p_plan when 'max' then 200 else 0 end,
         case p_plan when 'max' then 20 when 'pro' then 5 else 1 end,
         case p_plan when 'max' then 500000 when 'pro' then 150000 else 20000 end;
$$;

-- "Arkusze": Free 1 in total, Pro 4 a Warsaw month, Max unlimited (null).
create function private.simulation_limits(p_plan public.plan_tier)
returns table (sittings int, per text)
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'max' then null when 'pro' then 4 else 1 end,
         case p_plan when 'free' then 'total' else 'month' end;
$$;

create function private.warsaw_month_start(p_at timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select date_trunc('month', p_at at time zone 'Europe/Warsaw') at time zone 'Europe/Warsaw';
$$;

-- "3 tematy", "5 tematów" (lib/dashboard/content.ts topicsCount).
create function private.topics_count(p_n int)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_n || ' ' || case
    when p_n = 1 then 'temat'
    when p_n % 10 between 2 and 4 and p_n % 100 not between 12 and 14 then 'tematy'
    else 'tematów' end;
$$;

-- ══ 2. Profile photo ═════════════════════════════════════════════════════

-- "<user id>/<file>" in the private avatars bucket.
alter table public.profiles add column avatar_path text
  check (avatar_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9._-]{1,80}$');
alter table public.profiles add constraint profiles_avatar_own_folder check (avatar_path is null or split_part(avatar_path, '/', 1) = id::text);
grant update (avatar_path) on public.profiles to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- The first folder of the object's name is the owner's user id; upsert needs all four.
create policy "own avatar is readable" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (select auth.uid()) is not null and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar can be added" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (select auth.uid()) is not null and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar can be replaced" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (select auth.uid()) is not null and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own avatar can be removed" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (select auth.uid()) is not null and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ══ 3. Exam profiles: the extended subject (D2) ══════════════════════════

alter table public.exam_profiles add column extended_subject text
  check (extended_subject in ('math', 'polish', 'english'));
alter table public.exam_profiles add constraint exam_profiles_extended_subject_level
  check (extended_subject is null or (exam_kind = 'matura' and level = 'extended'));
grant insert (extended_subject), update (extended_subject) on public.exam_profiles to authenticated;

-- ══ 4. Settings: dismissed auto memory (P1), notifications seen (P6) ═════

alter table public.user_settings
  add column memory_dismissed text[] not null default '{}'
    check (cardinality(memory_dismissed) <= 100 and char_length(array_to_string(memory_dismissed, '')) <= 12000),
  add column notifications_seen_at timestamptz;
grant update (memory_dismissed, notifications_seen_at) on public.user_settings to authenticated;

-- ══ 5. Roadmap edits: user_topic_prefs ═══════════════════════════════════

create table public.user_topic_prefs (
  exam_profile_id  uuid not null,
  user_id          uuid not null references public.profiles (id) on delete cascade,
  topic_id         uuid not null references public.topics (id) on delete cascade,
  familiar         boolean not null default false,
  lesson_done      boolean not null default false,
  removed          boolean not null default false,
  added            boolean not null default false,
  priority         smallint check (priority between 0 and 999),
  updated_at       timestamptz not null default now(),
  primary key (exam_profile_id, topic_id),
  foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade
);

create index user_topic_prefs_profile_user_idx on public.user_topic_prefs (exam_profile_id, user_id);
create index user_topic_prefs_user_idx on public.user_topic_prefs (user_id);
create index user_topic_prefs_topic_idx on public.user_topic_prefs (topic_id);
create trigger user_topic_prefs_updated_at before update on public.user_topic_prefs
  for each row execute function private.set_updated_at();

alter table public.user_topic_prefs enable row level security;
-- Written only through set_topic_prefs (it also logs the change); the student reads their own.
grant select on public.user_topic_prefs to authenticated;
create policy user_topic_prefs_select on public.user_topic_prefs for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- ══ 6. Sessions: the practice's own fields; drafts and pen marks (P4, P8, P9) ══

alter table public.practice_templates add constraint practice_templates_id_user_key unique (id, user_id);

alter table public.training_sessions
  -- Only a name the student gave; the default is derived from the subject and the topics (P8).
  add column title text check (char_length(title) between 1 and 80),
  add column origin text not null default 'custom'
    check (origin in ('custom', 'library', 'recommended', 'ai', 'review', 'diagnostic', 'routine', 'simulation')),
  add column reason text check (char_length(reason) <= 300),
  add column current_position smallint not null default 0 check (current_position between 0 and 200),
  add column elapsed_ms bigint not null default 0 check (elapsed_ms between 0 and 86400000),
  add column template_id uuid,
  add foreign key (template_id, user_id) references public.practice_templates (id, user_id) on delete set null (template_id);
create index training_sessions_template_user_idx on public.training_sessions (template_id, user_id);
grant update (title, origin, reason, current_position, elapsed_ms, template_id) on public.training_sessions to authenticated;

alter table public.session_tasks
  add column draft_text text check (char_length(draft_text) <= 20000),
  -- A sitting's pen strokes on this task, written whole (PaperMark[] by tool).
  add column marks jsonb check (marks is null or (jsonb_typeof(marks) in ('object', 'array') and pg_column_size(marks) <= 65536));
grant update (draft_text, marks) on public.session_tasks to authenticated;

-- ══ 7. Simulation notes ══════════════════════════════════════════════════

create table public.simulation_notes (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  session_task_id  uuid not null references public.session_tasks (id) on delete cascade,
  text             text not null check (char_length(text) between 1 and 2000),
  created_at       timestamptz not null default now()
);

create index simulation_notes_task_idx on public.simulation_notes (session_task_id, created_at desc);
create index simulation_notes_user_idx on public.simulation_notes (user_id);

-- At most 20 notes on one task of a sitting.
create function private.check_note_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('simulation_notes:' || new.session_task_id::text));
  if (select count(*) from public.simulation_notes n where n.session_task_id = new.session_task_id) >= 20 then
    perform private.fail('EX429', 'notes_full');
  end if;
  return new;
end;
$$;

create trigger simulation_notes_cap before insert on public.simulation_notes
  for each row execute function private.check_note_cap();

alter table public.simulation_notes enable row level security;
grant select, delete on public.simulation_notes to authenticated;
grant insert (session_task_id, text, user_id) on public.simulation_notes to authenticated;
create policy simulation_notes_select on public.simulation_notes for select to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
create policy simulation_notes_delete on public.simulation_notes for delete to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);
-- Only on a task of the student's own sitting.
create policy simulation_notes_insert on public.simulation_notes for insert to authenticated
  with check (
    (select auth.uid()) is not null and (select auth.uid()) = user_id
    and exists (
      select 1 from public.session_tasks st join public.training_sessions s on s.id = st.session_id
      where st.id = session_task_id and s.user_id = (select auth.uid()) and s.kind = 'simulation'
    )
  );

-- ══ 8. Simulation limits ═════════════════════════════════════════════════

-- A sitting is a simulation session; the app creates it when the seal is broken, so a row is an opened sitting.
create function private.simulation_usage_of(p_user uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with lim as (select * from private.simulation_limits(private.user_plan(p_user)))
  select jsonb_build_object(
    'used', (
      select count(*)::int from public.training_sessions s
      where s.user_id = p_user and s.kind = 'simulation'
        and ((select per from lim) = 'total' or s.started_at >= private.warsaw_month_start(now()))
    ),
    'limit', (select sittings from lim),
    'per', (select per from lim),
    'resets_at', case when (select per from lim) = 'month'
      then (private.warsaw_month_start(now()) at time zone 'Europe/Warsaw' + interval '1 month') at time zone 'Europe/Warsaw' end
  );
$$;

-- Before a sitting is created: the plan's "Arkusze", one start at a time per student.
create function private.check_simulation_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  usage jsonb;
begin
  if new.kind <> 'simulation' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('simulations:' || new.user_id::text));
  usage := private.simulation_usage_of(new.user_id);
  if usage ->> 'limit' is not null and (usage ->> 'used')::int >= (usage ->> 'limit')::int then
    raise exception using errcode = 'EX429', message = 'simulation_limit',
      detail = jsonb_build_object('resets_at', usage -> 'resets_at')::text;
  end if;
  return new;
end;
$$;

create trigger training_sessions_simulation_limit before insert on public.training_sessions
  for each row execute function private.check_simulation_limit();

create function private.simulation_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  return private.simulation_usage_of(uid);
end;
$$;

create function public.simulation_usage()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.simulation_usage() $$;

-- ══ 9. Self-marking an open answer ═══════════════════════════════════════

alter table public.attempts drop constraint attempts_marked_by_check;
alter table public.attempts add constraint attempts_marked_by_check check (marked_by in ('sql', 'ai', 'human', 'self'));

-- The student's own open answer, waiting for marking, after its solution is shown: points clamped to the task's maximum,
-- marked once (EX409 already_marked), then counted on the topic as any first answer is.
create function private.self_mark(p_attempt uuid, p_points int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  a public.attempts;
  max_points int;
  given int;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_points is null then perform private.fail('EX422', 'invalid_points'); end if;
  select * into a from public.attempts x where x.id = p_attempt for update;
  if a.id is null or a.user_id <> uid then perform private.fail('EX403', 'not_your_attempt'); end if;
  if a.status <> 'awaiting_marking' then perform private.fail('EX409', 'already_marked'); end if;
  select t.max_points into max_points from public.tasks t where t.id = a.task_id and t.type in ('open_short', 'open_long');
  if max_points is null then perform private.fail('EX422', 'not_an_open_task'); end if;
  if not exists (select 1 from public.session_tasks st where st.id = a.session_task_id and st.revealed_at is not null) then
    perform private.fail('EX403', 'not_revealed');
  end if;
  given := least(greatest(p_points, 0), max_points);
  update public.attempts set status = 'graded', points = given, correct = (given = max_points), marked_by = 'self' where id = a.id;
  perform private.apply_attempt_to_mastery(a.id);
  return jsonb_build_object('points', given, 'max_points', max_points);
end;
$$;

create function public.self_mark(p_attempt uuid, p_points int)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.self_mark(p_attempt, p_points) $$;

-- ══ 10. AI: the builder chat; no message_count (P5); no weekly table (P2) ══

alter table public.ai_chats add column purpose text check (purpose in ('builder'));

-- A new message: as B1, the 200 per chat counted on insert instead of kept in a column.
create or replace function private.ai_message_insert()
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
  if (select count(*) from public.ai_messages m where m.chat_id = chat.id) >= 200 then perform private.fail('EX422', 'chat_full'); end if;
  update public.ai_chats c set
    context_used = c.context_used + new.tokens_est,
    session_started_at = coalesce(c.session_started_at, now()),
    session_closed_at = case when c.context_used + new.tokens_est >= c.context_budget then now() end
  where c.id = chat.id;
  return new;
end;
$$;

alter table public.ai_chats drop column message_count;

-- One study session at p_at: one at a time per student (an advisory lock, so two calls on any days of a week queue),
-- today's row and the week summed from the daily rows since Monday; refusals and the result as B1.
create or replace function private.consume_ai_session_at(p_user uuid, p_at timestamptz)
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
  perform pg_advisory_xact_lock(hashtext('ai_usage:' || p_user::text));
  insert into public.ai_usage_daily (user_id, day) values (p_user, day_) on conflict (user_id, day) do nothing;
  select d.sessions_used into day_used from public.ai_usage_daily d where d.user_id = p_user and d.day = day_ for update;
  select coalesce(sum(d.sessions_used), 0)::int into week_used from public.ai_usage_daily d where d.user_id = p_user and d.day between week_ and week_ + 6;

  if day_used >= lim.sessions_daily then
    raise exception using errcode = 'EX429', message = 'ai_daily_limit',
      detail = jsonb_build_object('resets_at', (day_ + 1)::timestamp at time zone 'Europe/Warsaw')::text;
  end if;
  if lim.sessions_weekly is not null and week_used >= lim.sessions_weekly then
    raise exception using errcode = 'EX429', message = 'ai_weekly_limit',
      detail = jsonb_build_object('resets_at', (week_ + 7)::timestamp at time zone 'Europe/Warsaw')::text;
  end if;

  update public.ai_usage_daily d set sessions_used = d.sessions_used + 1 where d.user_id = p_user and d.day = day_;
  day_left := lim.sessions_daily - day_used - 1;
  week_left := case when lim.sessions_weekly is null then null else lim.sessions_weekly - week_used - 1 end;
  return jsonb_build_object(
    'left', least(day_left, coalesce(week_left, day_left)),
    'by', case when week_left is not null and week_left < day_left then 'week' else 'day' end
  );
end;
$$;

drop table public.ai_usage_weekly;

-- ══ 11. Memory: the student's own items only (P1), Max only ══════════════

drop function private.save_memory(uuid, text, text, text, text, uuid);
drop index public.tutor_memory_key_idx;
alter table public.tutor_memory drop column key, drop column source;

-- One memory item within the plan's cap: Free and Pro 0 (EX403 memory_not_in_plan), Max 200 (EX429 memory_full).
create function private.save_memory(p_user uuid, p_section text, p_text text, p_exam_profile uuid default null)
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
  if (select count(*) from public.tutor_memory m where m.user_id = p_user) >= cap then
    perform private.fail('EX429', 'memory_full');
  end if;
  insert into public.tutor_memory (user_id, exam_profile_id, section, text)
  values (p_user, p_exam_profile, p_section, p_text)
  returning id into saved;
  return saved;
end;
$$;

create or replace function private.add_memory(p_section text, p_text text, p_exam_profile uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  return private.save_memory(uid, p_section, p_text, p_exam_profile);
end;
$$;

-- ══ 12. Roadmap edits, with their activity line ══════════════════════════

-- One change to some topics of one of the student's exam profiles, as the app makes them, logged as one
-- "roadmap_change" line worded as the app words it. "reset" clears the profile's edits (keys ignored);
-- "prioritize" puts the given topics first, in the given order.
create function private.set_topic_prefs(p_exam_profile uuid, p_topic_keys text[], p_change text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  ids uuid[];
  names text[];
  n int;
  title text;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if not exists (select 1 from public.exam_profiles e where e.id = p_exam_profile and e.user_id = uid) then
    perform private.fail('EX403', 'not_own_exam_profile');
  end if;
  if p_change not in ('familiar', 'unfamiliar', 'lesson_done', 'remove', 'restore', 'add', 'prioritize', 'reset') then
    perform private.fail('EX422', 'invalid_change');
  end if;
  -- 60 changes a minute, counted on the lines this function writes.
  if (select count(*) from public.activity_events a where a.user_id = uid and a.kind = 'roadmap_change' and a.created_at > now() - interval '1 minute') >= 60 then
    perform private.fail('EX429', 'rate_limited');
  end if;

  if p_change = 'reset' then
    delete from public.user_topic_prefs p where p.exam_profile_id = p_exam_profile;
    title := 'Przywrócono domyślną roadmapę';
  else
    if p_topic_keys is null or cardinality(p_topic_keys) not between 1 and 100 then perform private.fail('EX422', 'invalid_topics'); end if;
    select array_agg(t.id order by k.ord), array_agg(t.name order by k.ord) into ids, names
    from unnest(p_topic_keys) with ordinality k(key, ord)
    join public.topics t on t.key = k.key and t.kind = 'topic';
    n := coalesce(cardinality(ids), 0);
    if n <> cardinality(p_topic_keys) then perform private.fail('EX404', 'unknown_topic'); end if;

    if p_change = 'prioritize' then
      -- The chosen topics first, in order; the profile's other priorities move behind them.
      update public.user_topic_prefs p set priority = least(p.priority + n, 999)
      where p.exam_profile_id = p_exam_profile and p.priority is not null and not (p.topic_id = any (ids));
    end if;

    insert into public.user_topic_prefs as p (exam_profile_id, user_id, topic_id, familiar, lesson_done, removed, added, priority)
    select p_exam_profile, uid, x.id,
      p_change = 'familiar', p_change = 'lesson_done', p_change = 'remove', p_change = 'add',
      case when p_change = 'prioritize' then (x.ord - 1)::smallint end
    from unnest(ids) with ordinality x(id, ord)
    on conflict (exam_profile_id, topic_id) do update set
      familiar = case p_change when 'familiar' then true when 'unfamiliar' then false else p.familiar end,
      lesson_done = p.lesson_done or p_change = 'lesson_done',
      removed = case p_change when 'remove' then true when 'restore' then false when 'add' then false else p.removed end,
      added = p.added or p_change = 'add',
      priority = case when p_change = 'prioritize' then excluded.priority else p.priority end;

    title := case p_change
      when 'lesson_done' then 'Lekcja: ' || names[1]
      when 'familiar' then 'Oznaczono jako znane: ' || array_to_string(names, ', ')
      when 'unfamiliar' then 'Cofnięto „znam”: ' || array_to_string(names, ', ')
      when 'remove' then case when n > 1 then 'Usunięto z roadmapy ' || private.topics_count(n) else 'Usunięto z roadmapy: ' || names[1] end
      when 'restore' then case when n > 1 then 'Przywrócono ' || private.topics_count(n) else 'Przywrócono: ' || names[1] end
      when 'add' then 'Dodano do roadmapy: ' || array_to_string(names, ', ')
      when 'prioritize' then 'Na początek roadmapy: ' || array_to_string(names, ', ')
    end;
  end if;

  insert into public.activity_events (user_id, exam_profile_id, kind, title)
  values (uid, p_exam_profile, 'roadmap_change', left(title, 200));
end;
$$;

create function public.set_topic_prefs(p_exam_profile uuid, p_topic_keys text[], p_change text)
returns void
language sql
security invoker
set search_path = ''
as $$ select private.set_topic_prefs(p_exam_profile, p_topic_keys, p_change) $$;

-- ══ 13. Activity writers ═════════════════════════════════════════════════

-- A session's default name, as the app's builder makes it: "Matematyka · wszystkie tematy" / one topic / "3 tematy".
create function private.session_title(p_subject uuid, p_filters jsonb)
returns text
language sql
stable
set search_path = ''
as $$
  with keys as (select jsonb_array_elements_text(coalesce(p_filters -> 'topic_keys', '[]'::jsonb)) as key)
  select (select s.name from public.subjects s where s.id = p_subject) || ' · ' || case (select count(*) from keys)
    when 0 then 'wszystkie tematy'
    when 1 then coalesce((select t.name from public.topics t where t.key = (select key from keys limit 1)), 'Trening')
    else private.topics_count((select count(*)::int from keys)) end;
$$;

-- A paper's name, as lib/dashboard/papers.ts paperName: "Matura 2025 · maj · matematyka · poziom podstawowy".
create function private.paper_name(p_paper uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select concat_ws(' · ',
    case e.kind when 'e8' then 'Egzamin ósmoklasisty' else 'Matura' end || ' ' || p.year,
    (array['styczeń','luty','marzec','kwiecień','maj','czerwiec','lipiec','sierpień','wrzesień','październik','listopad','grudzień'])[extract(month from p.held_on)::int],
    lower(s.name),
    case when e.kind = 'e8' then null when e.level = 'extended' then 'poziom rozszerzony' else 'poziom podstawowy' end)
  from public.papers p join public.exams e on e.id = p.exam_id join public.subjects s on s.id = p.subject_id
  where p.id = p_paper;
$$;

-- "12/20 pkt · 60%": the graded points of a session's latest answers over its tasks' points.
create function private.session_score(p_session uuid)
returns text
language sql
stable
set search_path = ''
as $$
  with per_task as (
    select t.max_points,
      (select a.points from public.attempts a where a.session_task_id = st.id and a.status = 'graded' order by a.try_number desc limit 1) as points
    from public.session_tasks st join public.tasks t on t.id = st.task_id
    where st.session_id = p_session
  )
  select coalesce(sum(points), 0) || '/' || coalesce(sum(max_points), 0) || ' pkt · '
    || case when coalesce(sum(max_points), 0) = 0 then 0 else round(coalesce(sum(points), 0) * 100.0 / sum(max_points)) end || '%'
  from per_task;
$$;

create function private.log_session()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  name text;
begin
  if tg_op = 'INSERT' then
    if new.kind = 'simulation' then return null; end if;
    insert into public.activity_events (user_id, exam_profile_id, kind, title, href, subject_id)
    values (new.user_id, new.exam_profile_id, 'practice_started',
      left('Rozpoczęto trening: ' || coalesce(new.title, private.session_title(new.subject_id, new.filters)), 200),
      '/dashboard/training/session/' || new.id, new.subject_id);
  elsif old.status = 'in_progress' and new.status in ('completed', 'ended') then
    if new.kind = 'simulation' then
      name := coalesce(private.paper_name(new.paper_id), '');
      insert into public.activity_events (user_id, exam_profile_id, kind, title, detail, href, subject_id)
      values (new.user_id, new.exam_profile_id,
        case new.status when 'completed' then 'simulation_completed' else 'simulation_ended' end,
        left(case new.status when 'completed' then 'Ukończono symulację: ' else 'Przerwano symulację: ' end || name, 200),
        private.session_score(new.id), '/dashboard/simulations/attempt/' || new.id || '/report', new.subject_id);
    else
      insert into public.activity_events (user_id, exam_profile_id, kind, title, detail, href, subject_id)
      values (new.user_id, new.exam_profile_id, 'practice_completed',
        left('Ukończono trening: ' || coalesce(new.title, private.session_title(new.subject_id, new.filters)), 200),
        private.session_score(new.id), '/dashboard/training/' || new.id, new.subject_id);
    end if;
  end if;
  return null;
end;
$$;

create trigger training_sessions_log after insert or update of status on public.training_sessions
  for each row execute function private.log_session();

-- A topic's status, as lib/dashboard/engine.ts judge(): Opanowany ≥ 85% over ≥ 8 answers, Przećwiczony ≥ 60%,
-- W nauce below, Do odkrycia with none; "znam" counts as Opanowany with no answers, or under 3 at ≥ 60%.
create function private.topic_status(p_answered int, p_correct int, p_familiar boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_answered = 0 then case when p_familiar then 'Opanowany' else 'Do odkrycia' end
    when p_familiar and p_answered < 3 and p_correct >= 0.6 * p_answered then 'Opanowany'
    when p_answered >= 8 and p_correct >= 0.85 * p_answered then 'Opanowany'
    when p_correct >= 0.6 * p_answered then 'Przećwiczony'
    else 'W nauce' end;
$$;

create function private.log_topic_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  profile_id uuid := (select p.active_exam_profile_id from public.profiles p where p.id = new.user_id);
  familiar boolean := coalesce((select u.familiar from public.user_topic_prefs u where u.exam_profile_id = profile_id and u.topic_id = new.topic_id), false);
  before text := private.topic_status(case when tg_op = 'INSERT' then 0 else old.answered end, case when tg_op = 'INSERT' then 0 else old.correct end, familiar);
  after text := private.topic_status(new.answered, new.correct, familiar);
  topic public.topics;
begin
  -- A rebuild (rebuild_mastery) recounts every topic from scratch: no lines for it.
  if before = after or current_setting('examax.rebuilding_mastery', true) = 'on' then return null; end if;
  select * into topic from public.topics t where t.id = new.topic_id;
  insert into public.activity_events (user_id, exam_profile_id, kind, title, href, subject_id)
  values (new.user_id, profile_id, 'topic_status', left(topic.name || ': ' || before || ' → ' || after, 200),
    '/dashboard/roadmap/topics/' || topic.key, topic.subject_id);
  return null;
end;
$$;

-- rebuild_mastery as before, marked for the activity trigger above.
create or replace function private.rebuild_mastery(p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  attempt_id uuid;
begin
  perform set_config('examax.rebuilding_mastery', 'on', true);
  delete from public.user_topic_mastery where user_id = p_user;
  for attempt_id in
    select id from public.attempts where user_id = p_user and is_first and correct is not null order by created_at, id
  loop
    perform private.apply_attempt_to_mastery(attempt_id);
  end loop;
  perform set_config('examax.rebuilding_mastery', 'off', true);
end;
$$;

create trigger user_topic_mastery_log after insert or update of answered, correct on public.user_topic_mastery
  for each row execute function private.log_topic_status();

create function private.log_plan()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.plan is distinct from new.plan then
    insert into public.activity_events (user_id, kind, title)
    values (new.user_id, 'profile', 'Plan: ' || case new.plan when 'max' then 'Max' when 'pro' then 'Pro' else 'Free' end);
  end if;
  return null;
end;
$$;

create trigger user_plans_log after update of plan on public.user_plans
  for each row execute function private.log_plan();

-- The onboarding's end ("Utworzono plan nauki"), and an exam profile added after the first.
create function private.log_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'profiles' then
    if old.onboarding_state is distinct from new.onboarding_state and new.onboarding_state = 'done' then
      insert into public.activity_events (user_id, exam_profile_id, kind, title)
      values (new.id, new.active_exam_profile_id, 'profile', 'Utworzono plan nauki');
    end if;
  elsif (select count(*) from public.exam_profiles e where e.user_id = new.user_id) > 1 then
    insert into public.activity_events (user_id, exam_profile_id, kind, title)
    values (new.user_id, new.id, 'profile', 'Dodano profil egzaminu');
  end if;
  return null;
end;
$$;

create trigger profiles_log after update of onboarding_state on public.profiles
  for each row execute function private.log_profile();
create trigger exam_profiles_log after insert on public.exam_profiles
  for each row execute function private.log_profile();

-- ══ Privileges ═══════════════════════════════════════════════════════════

revoke execute on function
  private.simulation_limits(public.plan_tier),
  private.warsaw_month_start(timestamptz),
  private.topics_count(int),
  private.check_note_cap(),
  private.simulation_usage_of(uuid),
  private.check_simulation_limit(),
  private.save_memory(uuid, text, text, uuid),
  private.session_title(uuid, jsonb),
  private.paper_name(uuid),
  private.session_score(uuid),
  private.log_session(),
  private.topic_status(int, int, boolean),
  private.log_topic_status(),
  private.log_plan(),
  private.log_profile()
from public, anon, authenticated;

revoke execute on function
  private.simulation_usage(),
  private.self_mark(uuid, int),
  private.set_topic_prefs(uuid, text[], text),
  public.simulation_usage(),
  public.self_mark(uuid, int),
  public.set_topic_prefs(uuid, text[], text)
from public, anon;

grant execute on function
  private.simulation_usage(),
  private.self_mark(uuid, int),
  private.set_topic_prefs(uuid, text[], text),
  public.simulation_usage(),
  public.self_mark(uuid, int),
  public.set_topic_prefs(uuid, text[], text)
to authenticated;

-- The server (service role) saves the tutor's memory for B3; it reads and writes the new rows.
grant execute on function private.save_memory(uuid, text, text, uuid) to service_role;
grant select, insert, update, delete on public.user_topic_prefs, public.simulation_notes to service_role;
