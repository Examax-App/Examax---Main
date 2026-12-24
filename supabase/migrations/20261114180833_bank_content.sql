-- The real bank, content side (docs/database/SCHEMA.md §3, §7).
--
-- 1. Papers: a source_kind (exam, probny, diagnostyczny, pokazowy, informator,
--    zbior); minutes, held_on and points_total may be null only outside real
--    exams. Their documents move to paper_documents (one paper, many files:
--    Matura polski PP has two arkusze; a zasady or sprawozdanie can be shared).
-- 2. The bank is locked against scraping: anon and authenticated lose SELECT on
--    tasks, task_groups, task_topics, task_assets and task_group_assets, and
--    their policies go. Papers stay readable by authenticated, published only.
--    Content reaches a student only through the session RPCs.
-- 3. Tasks gain checks, audit_reason, duplicate_of and a search vector.
-- 4. Assets gain a kind (figure | audio). A private task-audio bucket.
-- 5. Files are readable only for a task in one of the caller's own sessions
--    (private.can_read_task_file); the client signs a short-lived URL with
--    its own JWT.
-- 6. New: requirements (CKE's wymagania, reference), task_requirements and
--    task_group_transcripts (locked), saved_tasks (the student's own).
-- 7. task_explanations (Examax's own help) gains why_md, next_time_md,
--    tutor_notes and written_by. Still no grant.

create extension if not exists unaccent with schema extensions;

-- ══ Papers ═══════════════════════════════════════════════════════════════

alter table public.papers
  add column source_kind text not null default 'exam'
    check (source_kind in ('exam', 'probny', 'diagnostyczny', 'pokazowy', 'informator', 'zbior')),
  alter column minutes drop not null,
  alter column points_total drop not null,
  -- A real exam always has its time, its date and its total.
  add constraint papers_exam_fields_check check (source_kind <> 'exam' or (minutes is not null and held_on is not null and points_total is not null));

comment on column public.papers.source_kind is 'What CKE material this is. Only exam papers can be a simulation. The attribution follows it: Arkusz CKE, Arkusz próbny CKE, Arkusz diagnostyczny CKE, Arkusz pokazowy CKE, Informator CKE, Zbiór zadań CKE.';

-- One real sitting per exam, subject, year, session and syllabus; other material may repeat (two diagnostic sittings in 2022).
alter table public.papers drop constraint papers_exam_id_subject_id_year_session_syllabus_version_id_key;
create unique index papers_exam_sitting_key on public.papers (exam_id, subject_id, year, session, syllabus_version_id) where source_kind = 'exam';
create index papers_exam_id_idx on public.papers (exam_id);

-- ── paper_documents ───────────────────────────────────────────────────────
create table public.paper_documents (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id) on delete cascade,
  kind text not null check (kind in ('arkusz', 'zasady', 'sprawozdanie', 'wzory', 'transkrypcja', 'audio')),
  -- 1, 2 for Matura polski PP's Arkusz 1 and Arkusz 2; null for a paper in one part.
  part smallint check (part >= 1),
  url text not null check (url ~ '^https://cke\.gov\.pl/'),
  cke_code text,
  sort_order smallint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Also the paper_id index (its leading column).
  unique nulls not distinct (paper_id, kind, part, url)
);

comment on table public.paper_documents is 'A paper''s documents on cke.gov.pl: links only, CKE PDFs are never copied. A shared zasady or sprawozdanie is the same URL on several papers.';

insert into public.paper_documents (paper_id, kind, url, cke_code)
select id, 'arkusz', pdf_url, cke_code from public.papers
union all select id, 'zasady', marking_url, null from public.papers where marking_url is not null
union all select id, 'sprawozdanie', report_url, null from public.papers where report_url is not null;

alter table public.papers drop column pdf_url, drop column marking_url, drop column report_url;

create trigger paper_documents_updated_at before update on public.paper_documents for each row execute function private.set_updated_at();
alter table public.paper_documents enable row level security;

-- ══ Tasks ════════════════════════════════════════════════════════════════

-- unaccent is not immutable as installed; this wrapper names its dictionary, so it is.
create function private.immutable_unaccent(p_text text)
returns text
language sql
immutable
parallel safe
strict
set search_path = ''
as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, p_text);
$$;

revoke execute on function private.immutable_unaccent(text) from public, anon, authenticated;
grant execute on function private.immutable_unaccent(text) to service_role;

alter table public.tasks
  add column checks jsonb check (checks is null or jsonb_typeof(checks) = 'object'),
  add column audit_reason text,
  add column duplicate_of uuid references public.tasks (id) on delete set null,
  add constraint tasks_duplicate_not_self check (duplicate_of <> id),
  add column search_tsv tsvector generated always as (to_tsvector('simple', private.immutable_unaccent(content_md))) stored;

create index tasks_duplicate_of_idx on public.tasks (duplicate_of);
create index tasks_search_idx on public.tasks using gin (search_tsv);

comment on column public.tasks.checks is 'Results of the automated checks (pnpm cke:verify), including the sprawozdanie page the facility came from.';
comment on column public.tasks.audit_reason is 'Non-null puts the task on the user''s audit list.';
comment on column public.tasks.duplicate_of is 'The canonical copy of a task CKE printed again (the earliest exam paper, else the earliest by date). Picking, search and mastery use canonical tasks only; the paper keeps its full list.';
comment on column public.tasks.reviewed_by is 'The reviewer''s name, or ''auto-check'' for an automated approval. A human review is never overwritten.';

-- ── Assets: figures and audio ─────────────────────────────────────────────
alter table public.task_assets
  add column kind text not null default 'figure' check (kind in ('figure', 'audio')),
  alter column width drop not null,
  alter column height drop not null,
  drop constraint task_assets_storage_path_check,
  -- Content-hashed: <paper slug>/<task number>-<position>-<12 hex of sha256>.(webp|svg|mp3)
  add constraint task_assets_storage_path_check check (storage_path ~ '^[a-z0-9-]+/[0-9.]+-[0-9]+-[0-9a-f]{12}\.(webp|svg|mp3)$'),
  add constraint task_assets_kind_file_check check ((kind = 'audio') = (storage_path ~ '\.mp3$') and (kind = 'audio' or (width is not null and height is not null)));

alter table public.task_group_assets
  add column kind text not null default 'figure' check (kind in ('figure', 'audio')),
  alter column width drop not null,
  alter column height drop not null,
  drop constraint task_group_assets_storage_path_check,
  add constraint task_group_assets_storage_path_check check (storage_path ~ '^[a-z0-9-]+/group-[0-9.]+-[0-9]+-[0-9a-f]{12}\.(webp|svg|mp3)$'),
  add constraint task_group_assets_kind_file_check check ((kind = 'audio') = (storage_path ~ '\.mp3$') and (kind = 'audio' or (width is not null and height is not null)));

-- ── task_explanations: Examax's own help ─────────────────────────────────
alter table public.task_explanations
  add column why_md text,
  add column next_time_md text check (next_time_md is null or char_length(next_time_md) <= 200),
  add column tutor_notes jsonb check (tutor_notes is null or jsonb_typeof(tutor_notes) = 'object'),
  add column written_by text not null default 'examax';

comment on column public.task_explanations.why_md is 'Why the answer is right.';
comment on column public.task_explanations.next_time_md is 'One line for next time.';
comment on column public.task_explanations.tutor_notes is '{key_idea, prerequisites: [topic keys], ask_first: [questions]} for the AI tutor, so it guides from these and does not improvise.';

-- ══ New tables ═══════════════════════════════════════════════════════════

-- CKE's wymagania egzaminacyjne, verbatim: general ("I.") and specific ("I.2)") under it.
create table public.requirements (
  id uuid primary key default gen_random_uuid(),
  syllabus_version_id uuid not null references public.syllabus_versions (id),
  subject_id uuid not null references public.subjects (id),
  parent_id uuid references public.requirements (id),
  code text not null,
  description text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Also the syllabus_version_id index.
  unique (syllabus_version_id, subject_id, code)
);

create index requirements_subject_id_idx on public.requirements (subject_id);
create index requirements_parent_id_idx on public.requirements (parent_id);

create table public.task_requirements (
  task_id uuid not null references public.tasks (id) on delete cascade,
  requirement_id uuid not null references public.requirements (id),
  created_at timestamptz not null default now(),
  primary key (task_id, requirement_id)
);

create index task_requirements_requirement_id_idx on public.task_requirements (requirement_id);

-- A listening text, hidden until the results (locked like task_solutions).
create table public.task_group_transcripts (
  group_id uuid primary key references public.task_groups (id) on delete cascade,
  transcript_md text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.task_group_transcripts is 'CKE''s transkrypcja nagrań for a listening group. No grant and no policy for anon or authenticated: revealed with the results only.';

-- A student's saved tasks: only tasks they had in one of their sessions.
create table public.saved_tasks (
  user_id uuid not null references public.profiles (id) on delete cascade,
  task_id uuid not null references public.tasks (id) on delete cascade,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

create index saved_tasks_user_created_idx on public.saved_tasks (user_id, created_at desc);
create index saved_tasks_task_id_idx on public.saved_tasks (task_id);

create trigger requirements_updated_at before update on public.requirements for each row execute function private.set_updated_at();
create trigger task_group_transcripts_updated_at before update on public.task_group_transcripts for each row execute function private.set_updated_at();
create trigger saved_tasks_updated_at before update on public.saved_tasks for each row execute function private.set_updated_at();

alter table public.requirements enable row level security;
alter table public.task_requirements enable row level security;
alter table public.task_group_transcripts enable row level security;
alter table public.saved_tasks enable row level security;

-- ══ Lock the bank ════════════════════════════════════════════════════════

drop policy "published tasks of published papers are readable" on public.tasks;
drop policy "groups of visible tasks are readable" on public.task_groups;
drop policy "topic tags of visible tasks are readable" on public.task_topics;
drop policy "figures of visible tasks are readable" on public.task_assets;
drop policy "figures of visible groups are readable" on public.task_group_assets;

revoke select on table public.tasks, public.task_groups, public.task_topics, public.task_assets, public.task_group_assets from anon, authenticated;

-- Papers: metadata for signed-in students, published only.
drop policy "published papers are readable" on public.papers;
revoke select on table public.papers from anon;
create policy "published papers are readable when signed in" on public.papers
  for select to authenticated
  using (status = 'published');

create policy "documents of published papers are readable when signed in" on public.paper_documents
  for select to authenticated
  using (exists (select 1 from public.papers p where p.id = paper_documents.paper_id and p.status = 'published'));

create policy "requirements are readable" on public.requirements for select to anon, authenticated using (true);

-- saved_tasks: own rows; a task can be saved only once the student has had it in a session.
create policy "own saved tasks are readable" on public.saved_tasks
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "tasks had in a session can be saved" on public.saved_tasks
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.session_tasks st join public.training_sessions s on s.id = st.session_id
      where st.task_id = saved_tasks.task_id and s.user_id = (select auth.uid())
    )
  );

create policy "own saved tasks' notes are editable" on public.saved_tasks
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "own saved tasks can be removed" on public.saved_tasks
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ── Grants ────────────────────────────────────────────────────────────────
grant select on table public.paper_documents to authenticated;
grant select on table public.requirements to anon, authenticated;
grant select, insert, delete on table public.saved_tasks to authenticated;
grant update (note) on table public.saved_tasks to authenticated;

grant select, insert, update, delete on table
  public.paper_documents, public.requirements, public.task_requirements, public.task_group_transcripts, public.saved_tasks
  to service_role;

-- ══ Storage ══════════════════════════════════════════════════════════════

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-audio', 'task-audio', false, 52428800, array['audio/mpeg'])
on conflict (id) do nothing;

-- True when the object is a figure or recording of a task (or the task's
-- group) that is published and sits in one of the caller's own sessions.
create function private.can_read_task_file(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1
    from public.session_tasks st
    join public.training_sessions s on s.id = st.session_id
    join public.tasks t on t.id = st.task_id
    join public.papers p on p.id = t.paper_id
    where s.user_id = (select auth.uid())
      and t.status = 'published'
      and p.status = 'published'
      and (
        exists (select 1 from public.task_assets a where a.task_id = t.id and a.storage_path = p_object_name)
        or exists (select 1 from public.task_group_assets ga where ga.group_id = t.group_id and ga.storage_path = p_object_name)
      )
  );
$$;

revoke execute on function private.can_read_task_file(text) from public, anon;
grant execute on function private.can_read_task_file(text) to authenticated;

drop policy "figures of visible tasks and groups are readable" on storage.objects;

create policy "files of own session tasks are readable"
  on storage.objects for select
  to authenticated
  using (bucket_id in ('task-assets', 'task-audio') and private.can_read_task_file(name));
