-- CHATS part 2 (decided 20 Dec 2026): what a removed exam profile leaves behind, and no chat lost in silence.

-- 1. A removed profile's trainings and simulations are gone for the student, but the day's and the month's limits still
-- count them. An empty exam_profile_id can't be the sign: older sessions have none for other reasons. Rows from before
-- this migration are left as they are. The rows are erased once their month is over (BE2's scheduled jobs).
alter table public.training_sessions add column profile_removed_at timestamptz;
comment on column public.training_sessions.profile_removed_at is 'Set when the session''s exam profile was removed: hidden from every result, still counted by the limits.';
-- The tutor's context leaves them out with the student's own client (RLS). Nobody but the trigger writes it.
grant select (profile_removed_at) on public.training_sessions to authenticated;

-- Before the delete: the foreign key empties exam_profile_id after it.
create function private.mark_removed_profile_sessions()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  update public.training_sessions s set profile_removed_at = now() where s.exam_profile_id = old.id and s.profile_removed_at is null;
  return old;
end;
$$;
revoke all on function private.mark_removed_profile_sessions() from public, anon, authenticated;

create trigger exam_profiles_mark_sessions
before delete on public.exam_profiles
for each row execute function private.mark_removed_profile_sessions();

-- History and reports.
create or replace function private.my_history(p_limit int default 100, p_before timestamptz default null)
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
  if p_limit is null or p_limit not between 1 and 200 then perform private.fail('EX422', 'invalid_limit'); end if;
  return (
    with s as (
      select x.* from public.training_sessions x where x.user_id = uid and x.profile_removed_at is null and (p_before is null or x.started_at < p_before)
      order by x.started_at desc limit p_limit
    ),
    st as (
      select y.*, s.id as sid from public.session_tasks y join s on s.id = y.session_id
    )
    select jsonb_build_object(
      'sessions', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.id, 'kind', s.kind, 'mode', s.mode, 'subject', sub.code, 'paper_slug', p.slug, 'filters', s.filters,
          'status', s.status, 'started_at', s.started_at, 'finished_at', s.finished_at, 'deadline', s.deadline,
          'exam_profile_id', s.exam_profile_id, 'title', s.title, 'origin', s.origin, 'reason', s.reason,
          'current_position', s.current_position, 'elapsed_ms', s.elapsed_ms, 'template_id', s.template_id,
          'tasks', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'session_task_id', st.id, 'task_id', st.task_id, 'position', st.position, 'added', st.added,
              'revealed', st.revealed_at is not null, 'flagged', st.flagged, 'hints_used', st.hints_used,
              'draft_text', st.draft_text, 'marks', st.marks,
              -- What a row never reached is worth, once the session is over (finish_session says the same): it still scores 0 of it.
              'max_points', case when st.delivered_at is null and s.status <> 'in_progress' then (select t.max_points from public.tasks t where t.id = st.task_id) end,
              'attempt', (
                select jsonb_build_object('answer', a.answer, 'answer_raw', a.answer_raw, 'status', a.status, 'correct', a.correct,
                  'points', a.points, 'time_ms', a.time_ms, 'hints_used', a.hints_used, 'tutor_used', a.tutor_used,
                  'marked_by', a.marked_by, 'created_at', a.created_at)
                from public.attempts a where a.session_task_id = st.id and a.status <> 'superseded'
                order by a.try_number desc limit 1
              ),
              -- A solution only for a task the student was given: never for one never reached, even after the end.
              'reveal', case when st.delivered_at is not null and (st.revealed_at is not null or s.status <> 'in_progress') then private.reveal_payload(st.task_id) end,
              'notes', (
                select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'text', n.text, 'created_at', n.created_at) order by n.created_at desc), '[]'::jsonb)
                from public.simulation_notes n where n.session_task_id = st.id
              )
            ) order by st.position), '[]'::jsonb)
            from st where st.sid = s.id
          )
        ) order by s.started_at desc)
        from s join public.subjects sub on sub.id = s.subject_id left join public.papers p on p.id = s.paper_id
      ), '[]'::jsonb),
      'tasks', coalesce((
        select jsonb_object_agg(t.id, jsonb_build_object(
          'id', t.id, 'number', t.number, 'type', t.type, 'content_md', t.content_md, 'choices', t.choices,
          'answer_spec', t.answer_spec, 'max_points', t.max_points, 'difficulty', t.difficulty,
          'topic_keys', (
            select coalesce(jsonb_agg(tp.key order by tt.is_primary desc, tp.key), '[]'::jsonb)
            from public.task_topics tt join public.topics tp on tp.id = tt.topic_id where tt.task_id = t.id
          ),
          'requirements', (
            select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'description', r.description) order by r.sort_order, r.code), '[]'::jsonb)
            from public.task_requirements tr join public.requirements r on r.id = tr.requirement_id where tr.task_id = t.id
          ),
          'source', jsonb_build_object('paper_slug', p.slug, 'source_kind', p.source_kind, 'cke_code', p.cke_code, 'year', p.year, 'page', t.source_page),
          'group', case when g.id is null then null else jsonb_build_object(
            'label', g.label, 'intro_md', g.intro_md,
            'assets', (
              select coalesce(jsonb_agg(jsonb_build_object('id', ga.id, 'position', ga.position, 'kind', ga.kind, 'alt', ga.alt, 'width', ga.width, 'height', ga.height) order by ga.position), '[]'::jsonb)
              from public.task_group_assets ga where ga.group_id = g.id
            )
          ) end,
          'assets', (
            select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'position', a.position, 'kind', a.kind, 'alt', a.alt, 'width', a.width, 'height', a.height) order by a.position), '[]'::jsonb)
            from public.task_assets a where a.task_id = t.id
          )
        ))
        from public.tasks t
        join public.papers p on p.id = t.paper_id
        left join public.task_groups g on g.id = t.group_id
        -- Content only for tasks delivered to the student (brief L5): a row never reached stays an id and a position.
        where t.id in (select st.task_id from st where st.delivered_at is not null)
      ), '{}'::jsonb)
    )
  );
end;
$$;

-- The mistakes to review, and what counts as one.
create or replace function private.is_verified_mistake(p_user uuid, p_task uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((
    select a.correct = false
    from public.attempts a
    join public.tasks t on t.id = a.task_id
    where a.user_id = p_user
      and a.status = 'graded'
      and not exists (select 1 from public.training_sessions s where s.id = a.session_id and s.profile_removed_at is not null)
      and coalesce(t.duplicate_of, t.id) = (select coalesce(x.duplicate_of, x.id) from public.tasks x where x.id = p_task)
    order by a.created_at desc, a.try_number desc
    limit 1
  ), false);
$$;

create or replace function private.review_mistakes(p_subject text default null)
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
  if p_subject is not null and char_length(p_subject) > 16 then perform private.fail('EX422', 'unknown_subject'); end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('task_id', m.task_id, 'subject', m.subject) order by m.at desc), '[]'::jsonb)
    from (
      select a.task_id, sj.code as subject, max(a.created_at) as at
      from public.attempts a
      join public.tasks t on t.id = a.task_id and t.status = 'published'
      join public.papers p on p.id = t.paper_id and p.status = 'published'
      join public.subjects sj on sj.id = p.subject_id
      where a.user_id = uid and a.status = 'graded' and a.correct = false
        and (p_subject is null or sj.code = p_subject)
        and private.is_verified_mistake(uid, a.task_id)
        and not exists (select 1 from public.training_sessions s where s.id = a.session_id and s.profile_removed_at is not null)
      group by a.task_id, sj.code
      order by max(a.created_at) desc
      limit 60
    ) m
  );
end;
$$;

-- The weekly e-mail's results.
create or replace function private.notify_weeks(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, answered int, correct int)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, count(a.id)::int, (count(a.id) filter (where a.correct))::int
  from unnest(p_users) as u (id)
  left join public.attempts a on a.user_id = u.id and a.is_first and a.created_at >= p_since and a.created_at < p_until
    and not exists (select 1 from public.training_sessions s where s.id = a.session_id and s.profile_removed_at is not null)
  group by u.id;
$$;

create or replace function private.notify_week_topics(p_users uuid[], p_since timestamptz, p_until timestamptz)
returns table (user_id uuid, topics int, weakest_topic text)
language sql
stable
security definer
set search_path = ''
as $$
  -- Each tag rolled up to its curriculum topic (the key's first three segments), the topic the roadmap shows. An answer
  -- counts once per topic, however many of its tags fall under it.
  with tagged as (
    select distinct a.id as attempt_id, a.user_id, a.correct, t.id as topic_id, t.name
    from public.attempts a
    join public.task_topics tt on tt.task_id = a.task_id
    join public.topics tag on tag.id = tt.topic_id
    join public.topics t on t.key = split_part(tag.key, '.', 1) || '.' || split_part(tag.key, '.', 2) || '.' || split_part(tag.key, '.', 3)
    where a.user_id = any (p_users) and a.is_first and a.created_at >= p_since and a.created_at < p_until
      and not exists (select 1 from public.training_sessions s where s.id = a.session_id and s.profile_removed_at is not null)
  ), per_topic as (
    select tagged.user_id, tagged.topic_id, tagged.name, count(*) as answered, count(*) filter (where tagged.correct) as correct
    from tagged
    group by tagged.user_id, tagged.topic_id, tagged.name
  )
  select
    u.id,
    (select count(*)::int from per_topic p where p.user_id = u.id),
    (
      select p.name
      from per_topic p
      where p.user_id = u.id and p.answered >= 2
      order by p.correct::numeric / p.answered, p.answered desc, p.name
      limit 1
    )
  from unnest(p_users) as u (id);
$$;

-- 2. chats_kept is 1,000 on every plan, only against abuse: no plan promises a number, and a smaller one deleted a Free
-- student's old chats (or a Max student's, back on Free) without a word. ai_chat_insert is the only place that prunes;
-- undo_ai_turn removes only a chat left with no message in it.
create or replace function private.ai_limits(p_plan public.plan_tier)
returns table (sessions_daily int, messages_per_session int, monthly_tokens bigint, context_budget int, chats_kept int, memory_items int, tutor_agents int)
language sql
stable
set search_path to ''
as $$
  select p.sessions_daily,
         p.messages_per_session,
         p.monthly_tokens,
         p.messages_per_session * (a.message_tokens + p.reply_tokens),
         1000,
         case p_plan when 'max' then 200 else 0 end,
         case p_plan when 'max' then 20 when 'pro' then 5 else 1 end
  from private.plan_settings p cross join private.ai_settings a
  where p.plan = p_plan;
$$;
