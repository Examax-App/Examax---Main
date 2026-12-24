-- The real bank, function side (docs/database/SCHEMA.md §5–§6).
--
-- - get_session_tasks(session): the caller's own session's tasks, public
--   content only (never solutions, explanations or transcripts).
-- - start_session picks from p_filters when no task ids are given; only exam
--   papers can be a simulation; 20 starts a minute and 200 a day.
-- - search_tasks: full-text over published, canonical tasks; 30 a minute.
-- - submit_attempt: learning mode is one try; the first graded answer reveals.
-- - Duplicates: picking, search and "Daj inny przykład" use canonical tasks
--   only; a first attempt on any copy counts for the canonical task; the
--   reveal lists the other sources.
-- - The reveal carries Examax's why/next-time lines and, for listening, the
--   transcript.

-- ══ Rate limits ══════════════════════════════════════════════════════════

-- Events for actions that leave no row of their own (search). Private, no grant.
create table private.rate_events (
  user_id uuid not null,
  action text not null,
  created_at timestamptz not null default now()
);

create index rate_events_user_action_created_idx on private.rate_events (user_id, action, created_at desc);
alter table private.rate_events enable row level security;

-- start_session: 20 a minute, 200 a day (counted on training_sessions).
-- search: 30 a minute (counted on rate_events, pruned to a day as it goes).
create function private.check_action_rate(p_user uuid, p_action text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_action = 'start_session' then
    if (select count(*) from public.training_sessions s where s.user_id = p_user and s.started_at > now() - interval '1 minute') >= 20
       or (select count(*) from public.training_sessions s where s.user_id = p_user and s.started_at > now() - interval '1 day') >= 200 then
      perform private.fail('EX429', 'rate_limited');
    end if;
  elsif p_action = 'search' then
    delete from private.rate_events r where r.user_id = p_user and r.action = 'search' and r.created_at < now() - interval '1 day';
    if (select count(*) from private.rate_events r where r.user_id = p_user and r.action = 'search' and r.created_at > now() - interval '1 minute') >= 30 then
      perform private.fail('EX429', 'rate_limited');
    end if;
    insert into private.rate_events (user_id, action) values (p_user, 'search');
  else
    perform private.fail('EX422', 'unknown_action');
  end if;
end;
$$;

-- ══ Duplicates ═══════════════════════════════════════════════════════════

-- is_first goes to the first final attempt on a task OR any copy of it.
create or replace function private.assign_first_attempt(p_attempt uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  a public.attempts;
  canonical uuid;
begin
  select * into a from public.attempts where id = p_attempt;
  select coalesce(t.duplicate_of, t.id) into canonical from public.tasks t where t.id = a.task_id;
  if exists (
    select 1 from public.attempts x join public.tasks xt on xt.id = x.task_id
    where x.user_id = a.user_id and x.is_first and coalesce(xt.duplicate_of, xt.id) = canonical
  ) then
    return false;
  end if;
  begin
    update public.attempts set is_first = true where id = p_attempt;
  exception when unique_violation then
    return false;
  end;
  return true;
end;
$$;

-- ══ The reveal ═══════════════════════════════════════════════════════════

-- CKE's key, criteria and solution; Examax's published help; the listening
-- transcript; the other places CKE printed the task. Only after an attempt.
create or replace function private.reveal_payload(p_task uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with t0 as (
    select t.id, t.group_id, coalesce(t.duplicate_of, t.id) as canonical from public.tasks t where t.id = p_task
  )
  select jsonb_build_object(
    'answer', s.answer,
    'criteria', s.criteria,
    'official_solution_md', s.official_solution_md,
    'explanation', case when e.task_id is null then null else jsonb_build_object(
      'hints', to_jsonb(e.hints),
      'steps', to_jsonb(e.steps),
      'mistakes', to_jsonb(e.mistakes),
      'explanation_md', e.explanation_md,
      'why_md', e.why_md,
      'next_time_md', e.next_time_md,
      'written_by', e.written_by
    ) end,
    'transcript_md', (select tr.transcript_md from public.task_group_transcripts tr where tr.group_id = t0.group_id),
    'also', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'paper_slug', p.slug, 'source_kind', p.source_kind, 'cke_code', p.cke_code, 'year', p.year, 'number', o.number
        ) order by p.year, p.slug), '[]'::jsonb)
      from public.tasks o join public.papers p on p.id = o.paper_id
      where (o.id = t0.canonical or o.duplicate_of = t0.canonical) and o.id <> t0.id
        and o.status = 'published' and p.status = 'published'
    )
  )
  from t0
  join public.task_solutions s on s.task_id = t0.id
  left join public.task_explanations e on e.task_id = t0.id and e.status = 'published';
$$;

-- ══ start_session: picking, rate limits, exam-only simulations ═══════════

create or replace function private.start_session(
  p_kind public.session_kind,
  p_mode public.session_mode,
  p_subject text,
  p_task_ids uuid[] default null,
  p_paper_id uuid default null,
  p_filters jsonb default '{}'::jsonb,
  p_exam_profile_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  subject uuid;
  paper public.papers;
  ids uuid[];
  new_session uuid;
  deadline timestamptz;
  f_exam text;
  f_topics text[];
  f_types text[];
  f_difficulty text;
  f_count int;
  f_exclude uuid[];
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_filters is null or jsonb_typeof(p_filters) <> 'object' then perform private.fail('EX422', 'invalid_filters'); end if;
  if pg_column_size(p_filters) > 4096 then perform private.fail('EX413', 'filters_too_large'); end if;

  select id into subject from public.subjects where code = p_subject and status = 'live';
  if subject is null then perform private.fail('EX422', 'unknown_subject'); end if;

  if p_exam_profile_id is not null
     and not exists (select 1 from public.exam_profiles e where e.id = p_exam_profile_id and e.user_id = uid) then
    perform private.fail('EX403', 'not_own_exam_profile');
  end if;

  perform private.check_action_rate(uid, 'start_session');

  if p_kind = 'simulation' then
    if p_mode <> 'exam' or p_paper_id is null or p_task_ids is not null then perform private.fail('EX422', 'invalid_simulation'); end if;
    select * into paper from public.papers p where p.id = p_paper_id and p.status = 'published' and p.subject_id = subject;
    if paper.id is null then perform private.fail('EX404', 'unknown_paper'); end if;
    if paper.source_kind <> 'exam' then perform private.fail('EX422', 'not_an_exam_paper'); end if;
    ids := array(
      select t.id from public.tasks t
      where t.paper_id = paper.id and t.status = 'published'
      order by private.task_number_order(t.number)
    );
    if cardinality(ids) = 0 then perform private.fail('EX404', 'empty_paper'); end if;
    deadline := now() + make_interval(mins => paper.minutes);

  elsif p_task_ids is not null then
    if p_mode = 'exam' or p_paper_id is not null then perform private.fail('EX422', 'invalid_mode'); end if;
    if cardinality(p_task_ids) not between 1 and 200 then perform private.fail('EX422', 'invalid_task_count'); end if;
    if cardinality(p_task_ids) <> (select count(distinct x) from unnest(p_task_ids) x) then perform private.fail('EX422', 'duplicate_tasks'); end if;
    if exists (
      select 1 from unnest(p_task_ids) x
      where not exists (
        select 1 from public.tasks t join public.papers p on p.id = t.paper_id
        where t.id = x and t.status = 'published' and p.status = 'published' and p.subject_id = subject
      )
    ) then
      perform private.fail('EX404', 'unknown_task');
    end if;
    ids := p_task_ids;

  else
    -- Picking from the filters: {exam, topic_keys[], types[], difficulty, count ≤ 60, exclude_ids[] ≤ 200}.
    if p_mode = 'exam' or p_paper_id is not null then perform private.fail('EX422', 'invalid_mode'); end if;
    begin
      f_exam := p_filters ->> 'exam';
      f_topics := case when p_filters ? 'topic_keys' then array(select jsonb_array_elements_text(p_filters -> 'topic_keys')) end;
      f_types := case when p_filters ? 'types' then array(select jsonb_array_elements_text(p_filters -> 'types')) end;
      f_difficulty := coalesce(p_filters ->> 'difficulty', 'mixed');
      f_count := coalesce((p_filters ->> 'count')::int, 10);
      f_exclude := case when p_filters ? 'exclude_ids' then array(select x::uuid from jsonb_array_elements_text(p_filters -> 'exclude_ids') x) else '{}' end;
    exception when others then
      perform private.fail('EX422', 'invalid_filters');
    end;
    if f_count not between 1 and 60
       or cardinality(f_exclude) > 200
       or cardinality(coalesce(f_topics, '{}')) > 50
       or f_difficulty not in ('easy', 'medium', 'hard', 'mixed')
       or exists (select 1 from unnest(coalesce(f_types, '{}')) x where x not in ('closed_single', 'closed_multi', 'true_false', 'match', 'numeric', 'open_short', 'open_long')) then
      perform private.fail('EX422', 'invalid_filters');
    end if;

    -- (a) must match, published, canonical, not simulation-locked;
    -- (b) not had yet first; (c) weakest topics first when no topic is chosen;
    -- (d) difficulty: a requested level only; "mixed" spreads across the
    --     levels, tasks without a CKE figure after them; (e) newer papers; (f) random.
    ids := array(
      with locked as (
        select st.task_id from public.training_sessions s join public.session_tasks st on st.session_id = s.id
        where s.user_id = uid and s.kind = 'simulation' and s.status = 'in_progress' and s.deadline > now()
      ),
      had as (
        select distinct coalesce(xt.duplicate_of, xt.id) as task_id
        from public.attempts a join public.tasks xt on xt.id = a.task_id
        where a.user_id = uid and a.is_first
      ),
      candidates as (
        select t.id, t.difficulty, p.year,
          (h.task_id is not null) as had_it,
          case when f_topics is null then (
            select min(m.score) from public.task_topics tt
            join public.topics tp on tp.id = tt.topic_id
            join public.user_topic_mastery m on m.user_id = uid and m.topic_id = case when tp.kind = 'concept' then tp.parent_id else tp.id end
            where tt.task_id = t.id
          ) end as weakness
        from public.tasks t
        join public.papers p on p.id = t.paper_id
        join public.exams e on e.id = p.exam_id
        left join had h on h.task_id = t.id
        where t.status = 'published' and p.status = 'published' and p.subject_id = subject
          and t.duplicate_of is null
          and (f_exam is null or e.code = f_exam)
          and (f_types is null or t.type::text = any (f_types))
          and (f_difficulty = 'mixed' or t.difficulty = f_difficulty)
          and not (t.id = any (f_exclude))
          and t.id not in (select l.task_id from locked l)
          and (f_topics is null or exists (
            select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
            where tt.task_id = t.id and exists (select 1 from unnest(f_topics) k where tp.key = k or tp.key like k || '.%')
          ))
      ),
      ranked as (
        select c.*, random() as tie,
          row_number() over (partition by c.had_it, c.difficulty order by coalesce(c.weakness, 101), c.year desc, random()) as spread
        from candidates c
      )
      select r.id from ranked r
      order by r.had_it, coalesce(r.weakness, 101), (r.difficulty is null), r.spread, r.year desc, r.tie
      limit f_count
    );
    if cardinality(ids) = 0 then perform private.fail('EX404', 'no_tasks'); end if;
  end if;

  if exists (select 1 from unnest(ids) x where private.task_locked_by_simulation(uid, x, null)) then
    perform private.fail('EX409', 'task_in_simulation');
  end if;

  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline)
  values (uid, p_exam_profile_id, p_kind, p_mode, subject, paper.id, p_filters, deadline)
  returning id into new_session;

  insert into public.session_tasks (session_id, task_id, position)
  select new_session, u.task_id, u.n from unnest(ids) with ordinality as u(task_id, n);

  return new_session;
end;
$$;

-- ══ get_session_tasks ════════════════════════════════════════════════════

-- The caller's own session's tasks in order, public content only: no key,
-- criteria, solution, Examax help or transcript. Shared introductions come
-- with their own figures; files are fetched by asset id with a signed URL.
create function private.get_session_tasks(p_session_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.training_sessions;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  select * into s from public.training_sessions where id = p_session_id;
  if s.id is null then perform private.fail('EX404', 'unknown_session'); end if;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;

  return (
    select coalesce(jsonb_agg(jsonb_build_object(
        'session_task_id', st.id,
        'position', st.position,
        'revealed', st.revealed_at is not null,
        'id', t.id,
        'number', t.number,
        'type', t.type,
        'content_md', t.content_md,
        'choices', t.choices,
        'answer_spec', t.answer_spec,
        'max_points', t.max_points,
        'difficulty', t.difficulty,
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
          'label', g.label,
          'intro_md', g.intro_md,
          'assets', (
            select coalesce(jsonb_agg(jsonb_build_object('id', ga.id, 'position', ga.position, 'kind', ga.kind, 'alt', ga.alt, 'width', ga.width, 'height', ga.height) order by ga.position), '[]'::jsonb)
            from public.task_group_assets ga where ga.group_id = g.id
          )
        ) end,
        'assets', (
          select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'position', a.position, 'kind', a.kind, 'alt', a.alt, 'width', a.width, 'height', a.height) order by a.position), '[]'::jsonb)
          from public.task_assets a where a.task_id = t.id
        )
      ) order by st.position), '[]'::jsonb)
    from public.session_tasks st
    join public.tasks t on t.id = st.task_id
    join public.papers p on p.id = t.paper_id
    left join public.task_groups g on g.id = t.group_id
    where st.session_id = s.id
  );
end;
$$;

-- ══ search_tasks ═════════════════════════════════════════════════════════

-- Published, canonical tasks matching the words (accents ignored). Never an answer.
create function private.search_tasks(p_q text, p_subject text default null, p_exam text default null, p_limit int default 10)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  query tsquery;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_q is null or char_length(btrim(p_q)) not between 2 and 200 then perform private.fail('EX422', 'invalid_query'); end if;
  if p_limit is null or p_limit not between 1 and 20 then perform private.fail('EX422', 'invalid_limit'); end if;
  perform private.check_action_rate(uid, 'search');

  query := websearch_to_tsquery('simple', private.immutable_unaccent(p_q));
  return (
    select coalesce(jsonb_agg(x.item order by x.rank desc, x.year desc), '[]'::jsonb)
    from (
      select
        ts_rank(t.search_tsv, query) as rank,
        p.year,
        jsonb_build_object(
          'id', t.id,
          'number', t.number,
          'source', jsonb_build_object('paper_slug', p.slug, 'source_kind', p.source_kind, 'cke_code', p.cke_code, 'year', p.year),
          'snippet', left(regexp_replace(t.content_md, '\s+', ' ', 'g'), 160),
          'topic', (
            select jsonb_build_object('key', tp.key, 'name', tp.name)
            from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
            where tt.task_id = t.id and tt.is_primary
          ),
          'difficulty', t.difficulty
        ) as item
      from public.tasks t
      join public.papers p on p.id = t.paper_id
      join public.subjects sj on sj.id = p.subject_id
      join public.exams e on e.id = p.exam_id
      where t.search_tsv @@ query
        and t.status = 'published' and p.status = 'published' and t.duplicate_of is null
        and (p_subject is null or sj.code = p_subject)
        and (p_exam is null or e.code = p_exam)
      order by ts_rank(t.search_tsv, query) desc, p.year desc
      limit p_limit
    ) x
  );
end;
$$;

-- ══ submit_attempt: one try in learning mode ═════════════════════════════

create or replace function private.submit_attempt(p_session_task_id uuid, p_answer jsonb, p_answer_raw text default null, p_time_ms int default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  st public.session_tasks;
  s public.training_sessions;
  t public.tasks;
  key jsonb;
  g record;
  attempt uuid;
  try smallint;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;

  select * into st from public.session_tasks where id = p_session_task_id for update;
  if st.id is null then perform private.fail('EX404', 'unknown_session_task'); end if;
  select * into s from public.training_sessions where id = st.session_id;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;
  if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
  if s.kind = 'simulation' and now() >= s.deadline then perform private.fail('EX410', 'deadline_passed'); end if;
  if st.revealed_at is not null then perform private.fail('EX410', 'already_answered'); end if;
  if not private.task_visible(st.task_id) then perform private.fail('EX404', 'unknown_task'); end if;
  if private.task_locked_by_simulation(uid, st.task_id, s.id) then perform private.fail('EX409', 'task_in_simulation'); end if;
  perform private.check_rate_limit(uid);

  if p_answer is null then perform private.fail('EX422', 'invalid_answer'); end if;
  if pg_column_size(p_answer) > 8192 or char_length(coalesce(p_answer_raw, '')) > 5000 then perform private.fail('EX413', 'answer_too_large'); end if;
  if p_time_ms is not null and p_time_ms < 0 then perform private.fail('EX422', 'invalid_time'); end if;

  select * into t from public.tasks where id = st.task_id;
  if not private.valid_answer(t.type, p_answer) then perform private.fail('EX422', 'invalid_answer'); end if;
  try := st.tries + 1;

  -- test / exam: saved, not graded.
  if s.mode in ('test', 'exam') then
    update public.attempts set status = 'superseded' where session_task_id = st.id and status = 'pending';
    insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, answer_raw, status, time_ms, hints_used)
    values (uid, t.id, s.id, st.id, try, p_answer, p_answer_raw, 'pending', p_time_ms, st.hints_used);
    update public.session_tasks set tries = try where id = st.id;
    return jsonb_build_object('status', 'pending', 'saved', true);
  end if;

  -- learning / review: one try. Record first, then grade and reveal.
  insert into public.attempts (user_id, task_id, session_id, session_task_id, try_number, answer, answer_raw, status, time_ms, hints_used)
  values (uid, t.id, s.id, st.id, try, p_answer, p_answer_raw,
          case when t.type in ('open_short', 'open_long') then 'awaiting_marking' else 'graded' end::public.attempt_status,
          p_time_ms, st.hints_used)
  returning id into attempt;

  if t.type in ('open_short', 'open_long') then
    perform private.assign_first_attempt(attempt);
    update public.session_tasks set tries = try, revealed_at = now() where id = st.id;
    return jsonb_build_object('status', 'awaiting_marking', 'final', true, 'max_points', t.max_points, 'solution', private.reveal_payload(t.id));
  end if;

  select answer into key from public.task_solutions where task_id = t.id;
  if key is null then perform private.fail('EX404', 'no_key'); end if;
  select * into g from private.grade_closed(t.type, p_answer, key, t.max_points);
  update public.attempts set correct = g.correct, points = g.points, marked_by = 'sql' where id = attempt;

  if private.assign_first_attempt(attempt) then
    perform private.apply_attempt_to_mastery(attempt);
  end if;

  update public.session_tasks set tries = try, revealed_at = now() where id = st.id;
  return jsonb_build_object('status', 'graded', 'final', true, 'correct', g.correct, 'points', g.points, 'max_points', t.max_points, 'solution', private.reveal_payload(t.id));
end;
$$;

-- ══ "Daj inny przykład": canonical tasks only ════════════════════════════

create or replace function private.add_session_task(p_session_id uuid, p_after_position int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  s public.training_sessions;
  base uuid;
  pick uuid;
  added uuid;
begin
  if uid is null then perform private.fail('EX401', 'not_signed_in'); end if;
  select * into s from public.training_sessions where id = p_session_id for update;
  if s.id is null then perform private.fail('EX404', 'unknown_session'); end if;
  if s.user_id <> uid then perform private.fail('EX403', 'not_own_session'); end if;
  if s.status <> 'in_progress' then perform private.fail('EX410', 'session_finished'); end if;
  if s.kind = 'simulation' then perform private.fail('EX405', 'not_in_simulation'); end if;

  select task_id into base from public.session_tasks where session_id = s.id and position = p_after_position;
  if base is null then perform private.fail('EX404', 'unknown_position'); end if;

  with base_tags as (
    select tp.id, tp.kind, case when tp.kind = 'concept' then tp.parent_id else tp.id end as topic_level
    from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
    where tt.task_id = base and tp.kind in ('topic', 'concept')
  ),
  candidates as (
    select t.id, p.year, t.number,
      min(case
        when tp.kind = 'concept' and tp.id in (select b.id from base_tags b where b.kind = 'concept') then 0
        when (case when tp.kind = 'concept' then tp.parent_id else tp.id end) in (select b.topic_level from base_tags b) then 1
      end) as rank
    from public.tasks t
    join public.papers p on p.id = t.paper_id
    join public.task_topics tt on tt.task_id = t.id
    join public.topics tp on tp.id = tt.topic_id
    where t.status = 'published' and p.status = 'published' and p.subject_id = s.subject_id
      and t.duplicate_of is null
      and t.id <> base
      and not exists (select 1 from public.session_tasks x where x.session_id = s.id and x.task_id = t.id)
      and not private.task_locked_by_simulation(uid, t.id, s.id)
    group by t.id, p.year, t.number
  )
  select c.id into pick
  from candidates c
  where c.rank is not null
  order by c.rank, c.year desc, private.task_number_order(c.number)
  limit 1;

  if pick is null then
    return null;
  end if;

  update public.session_tasks set position = position + 1 where session_id = s.id and position > p_after_position;
  insert into public.session_tasks (session_id, task_id, position) values (s.id, pick, p_after_position + 1) returning id into added;
  return added;
end;
$$;

-- ══ Wrappers (public, security invoker) ══════════════════════════════════

create function public.get_session_tasks(p_session_id uuid)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.get_session_tasks(p_session_id);
$$;

create function public.search_tasks(p_q text, p_subject text default null, p_exam text default null, p_limit int default 10)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.search_tasks(p_q, p_subject, p_exam, p_limit);
$$;

-- ══ Privileges ═══════════════════════════════════════════════════════════

revoke execute on function private.check_action_rate(uuid, text) from public, anon, authenticated;

revoke execute on function
  private.get_session_tasks(uuid),
  private.search_tasks(text, text, text, int),
  public.get_session_tasks(uuid),
  public.search_tasks(text, text, text, int)
from public, anon;

grant execute on function
  private.get_session_tasks(uuid),
  private.search_tasks(text, text, text, int),
  public.get_session_tasks(uuid),
  public.search_tasks(text, text, text, int)
to authenticated;
