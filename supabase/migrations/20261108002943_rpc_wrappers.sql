-- No security definer function on the exposed API (docs/database/SCHEMA.md §1, §5;
-- Supabase advisor lint 0029).
--
-- The seven RPC bodies move to private, unchanged: still security definer with
-- search_path '', and still checking (select auth.uid()) themselves. public
-- keeps a security invoker wrapper with the same name and signature, so the
-- app's calls and the generated types stay the same. private is not exposed to
-- the Data API; authenticated gets USAGE on it and EXECUTE on these seven
-- bodies only. Every other private function and table stays without a grant.

-- ── Move the bodies ───────────────────────────────────────────────────────
alter function public.ensure_profile() set schema private;
alter function public.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid) set schema private;
alter function public.submit_attempt(uuid, jsonb, text, int) set schema private;
alter function public.finish_session(uuid, text) set schema private;
alter function public.get_hint(uuid, int) set schema private;
alter function public.add_session_task(uuid, int) set schema private;
alter function public.consume_ai_question() set schema private;

-- ── The wrappers ──────────────────────────────────────────────────────────
create function public.ensure_profile()
returns public.profiles
language sql
security invoker
set search_path = ''
as $$
  select * from private.ensure_profile();
$$;

create function public.start_session(
  p_kind public.session_kind,
  p_mode public.session_mode,
  p_subject text,
  p_task_ids uuid[] default null,
  p_paper_id uuid default null,
  p_filters jsonb default '{}'::jsonb,
  p_exam_profile_id uuid default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.start_session(p_kind, p_mode, p_subject, p_task_ids, p_paper_id, p_filters, p_exam_profile_id);
$$;

create function public.submit_attempt(p_session_task_id uuid, p_answer jsonb, p_answer_raw text default null, p_time_ms int default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.submit_attempt(p_session_task_id, p_answer, p_answer_raw, p_time_ms);
$$;

create function public.finish_session(p_session_id uuid, p_how text default 'completed')
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select private.finish_session(p_session_id, p_how);
$$;

create function public.get_hint(p_session_task_id uuid, p_n int)
returns text
language sql
security invoker
set search_path = ''
as $$
  select private.get_hint(p_session_task_id, p_n);
$$;

create function public.add_session_task(p_session_id uuid, p_after_position int)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.add_session_task(p_session_id, p_after_position);
$$;

create function public.consume_ai_question()
returns int
language sql
security invoker
set search_path = ''
as $$
  select private.consume_ai_question();
$$;

-- ── Privileges ────────────────────────────────────────────────────────────
grant usage on schema private to authenticated;

revoke execute on function
  private.ensure_profile(),
  private.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid),
  private.submit_attempt(uuid, jsonb, text, int),
  private.finish_session(uuid, text),
  private.get_hint(uuid, int),
  private.add_session_task(uuid, int),
  private.consume_ai_question(),
  public.ensure_profile(),
  public.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid),
  public.submit_attempt(uuid, jsonb, text, int),
  public.finish_session(uuid, text),
  public.get_hint(uuid, int),
  public.add_session_task(uuid, int),
  public.consume_ai_question()
from public, anon;

grant execute on function
  private.ensure_profile(),
  private.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid),
  private.submit_attempt(uuid, jsonb, text, int),
  private.finish_session(uuid, text),
  private.get_hint(uuid, int),
  private.add_session_task(uuid, int),
  private.consume_ai_question(),
  public.ensure_profile(),
  public.start_session(public.session_kind, public.session_mode, text, uuid[], uuid, jsonb, uuid),
  public.submit_attempt(uuid, jsonb, text, int),
  public.finish_session(uuid, text),
  public.get_hint(uuid, int),
  public.add_session_task(uuid, int),
  public.consume_ai_question()
to authenticated;
