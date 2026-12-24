-- E2 (round 2026-11-21b): the student's sessions in one read, so a browser with empty storage can rebuild its practices
-- and sittings from the server (DATA-CONTRACT §9.1). One call, not one per session: the sessions with each task's own
-- state, and each distinct task's content once. A task's solution only once its answer is shown, as get_session_tasks
-- and submit_attempt allow; never a key before. It records no delivery (restoring is not a new fetch for the limits).
-- docs/database/SCHEMA.md §4b.

create function private.my_history(p_limit int default 100)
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
      select x.* from public.training_sessions x where x.user_id = uid order by x.started_at desc limit p_limit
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
              'attempt', (
                select jsonb_build_object('answer', a.answer, 'answer_raw', a.answer_raw, 'status', a.status, 'correct', a.correct,
                  'points', a.points, 'time_ms', a.time_ms, 'hints_used', a.hints_used, 'tutor_used', a.tutor_used,
                  'marked_by', a.marked_by, 'created_at', a.created_at)
                from public.attempts a where a.session_task_id = st.id and a.status <> 'superseded'
                order by a.try_number desc limit 1
              ),
              'reveal', case when st.revealed_at is not null or s.status <> 'in_progress' then private.reveal_payload(st.task_id) end,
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
        where t.id in (select st.task_id from st)
      ), '{}'::jsonb)
    )
  );
end;
$$;

create function public.my_history(p_limit int default 100)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$ select private.my_history(p_limit) $$;

revoke execute on function private.my_history(int), public.my_history(int) from public, anon;
grant execute on function private.my_history(int), public.my_history(int) to authenticated;
