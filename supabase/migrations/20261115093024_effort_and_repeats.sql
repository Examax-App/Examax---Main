-- Difficulty as effort, and fewer repeats (docs/database/SCHEMA.md §3, §5).
--
-- 1. tasks.difficulty is no longer generated from CKE's łatwość. It is the
--    effort a task takes: easy (almost no counting), medium (real work: a
--    written calculation, several steps, a short own answer), hard (long,
--    text-based zadania: word problems to model, proofs, essays). A
--    deterministic default comes from type + points + subject + stem markers
--    (private.default_difficulty); the transcriber may override it per task
--    with a one-line reason in checks.difficulty_basis. facility stays, stored,
--    and no longer sets anything. Every task has a level.
-- 2. Picking (start_session without task ids) ranks never shown → shown in the
--    last 30 days but not attempted → attempted; takes at most ceil(count/3)
--    tasks from one paper while other papers have candidates, and one task per
--    group unless topics were asked for; returns the session in sheet order
--    (easy → medium → hard, then the task's number).

-- ══ 1. Difficulty ════════════════════════════════════════════════════════

-- The default level. Immutable: everything it reads is passed in.
create function private.default_difficulty(p_type public.task_type, p_max_points int, p_subject text, p_content text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  c text := lower(coalesce(p_content, ''));
  -- The stem without its bold command lines ("**Dokończ zdanie…**"): what is left to read and work on.
  stem text := regexp_replace(coalesce(p_content, ''), '\*\*[^*]*\*\*', '', 'g');
  is_open boolean := p_type in ('open_short', 'open_long');
  is_closed boolean := p_type in ('closed_single', 'closed_multi', 'true_false', 'match');
begin
  if p_subject = 'math' then
    -- Proofs, any open task of 3 points or more, and word problems to model (a long open stem) are hard.
    if c ~ '(udowodnij|wykaż)' then return 'hard'; end if;
    if is_open and p_max_points >= 3 then return 'hard'; end if;
    if p_type = 'open_long' and char_length(stem) > 250 then return 'hard'; end if;
    -- Written work: open tasks of 1–2 points and numeric answers.
    if is_open or p_type = 'numeric' then return 'medium'; end if;
    -- Closed: a calculation (roots, powers, logarithms, fractions, trigonometry, a system) or a long stem is medium.
    if stem ~ '\\(frac|dfrac|tfrac|sqrt|log|sin|cos|operatorname|cdot|begin\{cases\})|\^' or char_length(stem) > 300 then
      return 'medium';
    end if;
    return 'easy';
  end if;

  if p_subject in ('polish', 'english') then
    -- Written texts (essays, notes, e-mails) and long open answers.
    if p_type = 'open_long' then return 'hard'; end if;
    -- Comparing texts for 2 points or more.
    if p_type = 'open_short' and p_max_points >= 2 and c ~ '(porównaj|obu tekst|oba teksty|both texts)' then return 'hard'; end if;
    -- Reading and listening items: find it in the text.
    if is_closed then return 'easy'; end if;
    -- A short open answer: easy when it only names a fact; medium when it needs an explanation,
    -- an interpretation, a transformation or a gap fill.
    if p_subject = 'polish' and p_type = 'open_short'
       and c !~ '(wyjaśnij|uzasadnij|wykaż|rozstrzygnij|porównaj|zinterpretuj|uzupełnij|przekształć|sformułuj|określ|napisz|oceń|odpowiedz|czy )' then
      return 'easy';
    end if;
    return 'medium';
  end if;

  -- Any other subject: closed easy, open long hard, the rest medium.
  if is_closed then return 'easy'; end if;
  if p_type = 'open_long' then return 'hard'; end if;
  return 'medium';
end;
$$;

-- Sets the default when no level is given. An update keeps the level when it
-- changes it, or when the transcriber's reason (checks.difficulty_basis) is
-- there; otherwise it recomputes, so an edited stem gets its new default.
create function private.set_task_difficulty()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  subject text;
begin
  if new.difficulty is null
     or (tg_op = 'UPDATE' and new.difficulty is not distinct from old.difficulty
         and not coalesce(new.checks ? 'difficulty_basis', false)) then
    select s.code into subject from public.papers p join public.subjects s on s.id = p.subject_id where p.id = new.paper_id;
    new.difficulty := private.default_difficulty(new.type, new.max_points, subject, new.content_md);
  end if;
  return new;
end;
$$;

revoke execute on function private.default_difficulty(public.task_type, int, text, text), private.set_task_difficulty() from public, anon, authenticated;

alter table public.tasks drop column difficulty;
alter table public.tasks add column difficulty text check (difficulty in ('easy', 'medium', 'hard'));

create trigger tasks_set_difficulty
before insert or update on public.tasks
for each row execute function private.set_task_difficulty();

-- Backfill: every task gets its default (no override exists yet).
update public.tasks set difficulty = null;
alter table public.tasks alter column difficulty set not null;

comment on column public.tasks.difficulty is
  'Effort, not łatwość: easy = almost no counting (a fact, reading a figure, one mental step, a closed reading or listening item); '
  'medium = real work (a written calculation or several steps, numeric, short open answers, gap fills, transformations); '
  'hard = long text-based zadania (word problems to model, proofs, open tasks of 3+ points in maths, essays, comparing texts, written texts). '
  'Default from private.default_difficulty; a transcriber override carries its reason in checks.difficulty_basis.';
comment on column public.tasks.facility is 'CKE''s łatwość from the sprawozdanie, stored as published; it does not set difficulty.';

-- ══ 2. Picking ═══════════════════════════════════════════════════════════

-- The picked task ids for start_session's filters, in sheet order.
create function private.pick_tasks(
  p_user uuid,
  p_subject uuid,
  p_exam text,
  p_topics text[],
  p_types text[],
  p_difficulty text,
  p_count int,
  p_exclude uuid[]
)
returns uuid[]
language plpgsql
volatile
set search_path = ''
as $$
declare
  cap int := ceil(p_count / 3.0)::int;
  picked uuid[] := '{}';
  picked_papers uuid[] := '{}';
  picked_groups uuid[] := '{}';
  over_ids uuid[] := '{}';
  over_papers uuid[] := '{}';
  over_groups uuid[] := '{}';
  r record;
  i int;
begin
  -- Ranked: (1) never shown, then shown in the last 30 days but not attempted, then attempted, each
  -- oldest first; (2) weakest topics first when no topic is chosen; (3) "mixed" spreads across the
  -- levels; (4) newer papers; (5) random.
  for r in
    with locked as (
      select st.task_id from public.training_sessions s join public.session_tasks st on st.session_id = s.id
      where s.user_id = p_user and s.kind = 'simulation' and s.status = 'in_progress' and s.deadline > now()
    ),
    attempted as (
      select coalesce(xt.duplicate_of, xt.id) as task_id, max(a.created_at) as last_at
      from public.attempts a join public.tasks xt on xt.id = a.task_id
      where a.user_id = p_user
      group by 1
    ),
    shown as (
      select coalesce(xt.duplicate_of, xt.id) as task_id, max(s.started_at) as last_at
      from public.training_sessions s
      join public.session_tasks st on st.session_id = s.id
      join public.tasks xt on xt.id = st.task_id
      where s.user_id = p_user and s.started_at > now() - interval '30 days'
      group by 1
    ),
    candidates as (
      select t.id, t.paper_id, t.group_id, t.difficulty, p.year,
        case when att.task_id is not null then 2 when shw.task_id is not null then 1 else 0 end as tier,
        coalesce(att.last_at, shw.last_at) as last_at,
        case when p_topics is null then (
          select min(m.score) from public.task_topics tt
          join public.topics tp on tp.id = tt.topic_id
          join public.user_topic_mastery m on m.user_id = p_user and m.topic_id = case when tp.kind = 'concept' then tp.parent_id else tp.id end
          where tt.task_id = t.id
        ) end as weakness
      from public.tasks t
      join public.papers p on p.id = t.paper_id
      join public.exams e on e.id = p.exam_id
      left join attempted att on att.task_id = t.id
      left join shown shw on shw.task_id = t.id
      where t.status = 'published' and p.status = 'published' and p.subject_id = p_subject
        and t.duplicate_of is null
        and (p_exam is null or e.code = p_exam)
        and (p_types is null or t.type::text = any (p_types))
        and (p_difficulty = 'mixed' or t.difficulty = p_difficulty)
        and not (t.id = any (p_exclude))
        and t.id not in (select l.task_id from locked l)
        and (p_topics is null or exists (
          select 1 from public.task_topics tt join public.topics tp on tp.id = tt.topic_id
          where tt.task_id = t.id and exists (select 1 from unnest(p_topics) k where tp.key = k or tp.key like k || '.%')
        ))
    )
    select c.id, c.paper_id, c.group_id
    from (
      select c.*, random() as tie,
        row_number() over (partition by c.tier, c.difficulty order by coalesce(c.weakness, 101), c.year desc, random()) as spread
      from candidates c
    ) c
    order by c.tier, c.last_at nulls first, coalesce(c.weakness, 101), c.spread, c.year desc, c.tie
  loop
    exit when cardinality(picked) >= p_count;
    -- One task per group, unless the student asked for topics.
    continue when p_topics is null and r.group_id is not null and r.group_id = any (picked_groups);
    -- At most ceil(count/3) from one paper; the rest wait in case other papers run out.
    if (select count(*) from unnest(picked_papers) x where x = r.paper_id) >= cap then
      over_ids := over_ids || r.id;
      over_papers := over_papers || r.paper_id;
      over_groups := over_groups || r.group_id;
      continue;
    end if;
    picked := picked || r.id;
    picked_papers := picked_papers || r.paper_id;
    picked_groups := picked_groups || r.group_id;
  end loop;

  -- Other papers ran out: fill from the waiting ones, in rank order.
  i := 1;
  while cardinality(picked) < p_count and i <= cardinality(over_ids) loop
    if not (p_topics is null and over_groups[i] is not null and over_groups[i] = any (picked_groups)) then
      picked := picked || over_ids[i];
      picked_groups := picked_groups || over_groups[i];
    end if;
    i := i + 1;
  end loop;

  -- Sheet order: easy → medium → hard, then the task's number, then the newer paper.
  return array(
    select t.id
    from unnest(picked) x
    join public.tasks t on t.id = x
    join public.papers p on p.id = t.paper_id
    order by case t.difficulty when 'easy' then 0 when 'medium' then 1 else 2 end,
      private.task_number_order(t.number), p.year desc, p.slug
  );
end;
$$;

revoke execute on function private.pick_tasks(uuid, uuid, text, text[], text[], text, int, uuid[]) from public, anon, authenticated;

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
    if cardinality(p_task_ids) not between 1 and 60 then perform private.fail('EX422', 'invalid_task_count'); end if;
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

    ids := private.pick_tasks(uid, subject, f_exam, f_topics, f_types, f_difficulty, f_count, f_exclude);
    if cardinality(ids) = 0 then perform private.fail('EX404', 'no_tasks'); end if;
  end if;

  if exists (select 1 from unnest(ids) x where private.task_locked_by_simulation(uid, x, null)) then
    perform private.fail('EX409', 'task_in_simulation');
  end if;
  perform private.check_daily_tasks(uid, ids);

  insert into public.training_sessions (user_id, exam_profile_id, kind, mode, subject_id, paper_id, filters, deadline)
  values (uid, p_exam_profile_id, p_kind, p_mode, subject, paper.id, p_filters, deadline)
  returning id into new_session;

  insert into public.session_tasks (session_id, task_id, position)
  select new_session, u.task_id, u.n from unnest(ids) with ordinality as u(task_id, n);

  return new_session;
end;
$$;
