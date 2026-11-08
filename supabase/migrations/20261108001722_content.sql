-- A. Curriculum and content (docs/database/SCHEMA.md §3).
--
-- Reference tables (exams, subjects, syllabus_versions, topics, topic_exams)
-- are readable by everyone. Papers and tasks are readable once published; a
-- task, its group, figures and topic tags only when the task AND its paper
-- are published. task_solutions and task_explanations are not readable at
-- all: no grant, no policy. Only the service role writes content.

-- ── exams ─────────────────────────────────────────────────────────────────
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]+$'),
  name text not null,
  kind text not null check (kind in ('e8', 'matura')),
  level text check (level in ('basic', 'extended')),
  has_papers boolean not null,
  sort_order smallint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── subjects ──────────────────────────────────────────────────────────────
create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z]+$'),
  name text not null,
  status text not null check (status in ('live', 'soon')),
  sort_order smallint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ── syllabus_versions ─────────────────────────────────────────────────────
create table public.syllabus_versions (
  id uuid primary key default gen_random_uuid(),
  exam_kind text not null check (exam_kind in ('e8', 'matura')),
  code text not null unique,
  name text not null,
  valid_from_year smallint not null,
  valid_to_year smallint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (valid_to_year is null or valid_to_year >= valid_from_year)
);

-- ── topics ────────────────────────────────────────────────────────────────
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id),
  parent_id uuid references public.topics (id),
  kind text not null check (kind in ('chapter', 'topic', 'concept')),
  key text not null unique,
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  description text,
  sort_order int not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((kind = 'chapter') = (parent_id is null))
);

create index topics_subject_id_idx on public.topics (subject_id);
create index topics_parent_id_idx on public.topics (parent_id);
create unique index topics_parent_slug_key on public.topics (subject_id, parent_id, slug) nulls not distinct;

-- A topic's parent is a chapter, a concept's parent a topic, of the same subject.
create function private.check_topic_parent()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  parent public.topics;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into parent from public.topics where id = new.parent_id;
  if parent.subject_id is distinct from new.subject_id
     or (new.kind = 'topic' and parent.kind <> 'chapter')
     or (new.kind = 'concept' and parent.kind <> 'topic') then
    raise exception using errcode = 'EX422', message = 'invalid_topic_parent',
      detail = format('%s %s cannot sit under %s %s', new.kind, new.key, parent.kind, parent.key);
  end if;
  return new;
end;
$$;

revoke execute on function private.check_topic_parent() from public, anon, authenticated;

create trigger topics_check_parent
  before insert or update of parent_id, kind, subject_id on public.topics
  for each row execute function private.check_topic_parent();

-- ── topic_exams ───────────────────────────────────────────────────────────
create table public.topic_exams (
  topic_id uuid not null references public.topics (id) on delete cascade,
  exam_id uuid not null references public.exams (id),
  created_at timestamptz not null default now(),
  primary key (topic_id, exam_id)
);

create index topic_exams_exam_id_idx on public.topic_exams (exam_id);

-- ── papers ────────────────────────────────────────────────────────────────
create table public.papers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  exam_id uuid not null references public.exams (id),
  subject_id uuid not null references public.subjects (id),
  syllabus_version_id uuid not null references public.syllabus_versions (id),
  year smallint not null check (year between 2000 and 2100),
  session public.paper_session not null,
  held_on date,
  cke_code text,
  minutes smallint not null check (minutes > 0),
  formula_sheet boolean not null,
  calculator boolean not null,
  points_total smallint not null check (points_total > 0),
  pdf_url text not null check (pdf_url ~ '^https://'),
  marking_url text check (marking_url ~ '^https://'),
  report_url text check (report_url ~ '^https://'),
  status public.task_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The level is in the exam (mp/mr); the syllabus separates formuła 2015 and
  -- formuła 2023 papers of one session (both sat 2023–2029).
  unique (exam_id, subject_id, year, session, syllabus_version_id)
);

create index papers_subject_id_idx on public.papers (subject_id);
create index papers_syllabus_version_id_idx on public.papers (syllabus_version_id);
create index papers_published_idx on public.papers (subject_id, year) where status = 'published';

comment on column public.papers.pdf_url is 'The arkusz on cke.gov.pl. CKE PDFs are linked, never copied into Storage.';

-- ── task_groups ───────────────────────────────────────────────────────────
create table public.task_groups (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id) on delete cascade,
  label text not null,
  intro_md text not null,
  source_regions jsonb not null check (jsonb_typeof(source_regions) = 'array' and source_regions <> '[]'::jsonb),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (paper_id, label)
);

-- ── tasks ─────────────────────────────────────────────────────────────────
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  paper_id uuid not null references public.papers (id),
  group_id uuid references public.task_groups (id) on delete set null,
  number text not null check (number ~ '^[0-9]+(\.[0-9]+)*$'),
  type public.task_type not null,
  content_md text not null,
  choices jsonb check (choices is null or jsonb_typeof(choices) in ('array', 'object')),
  answer_spec jsonb,
  max_points smallint not null check (max_points > 0),
  facility numeric(4, 3) check (facility between 0 and 1),
  difficulty text generated always as (
    case
      when facility is null then null
      when facility >= 0.70 then 'easy'
      when facility >= 0.50 then 'medium'
      else 'hard'
    end
  ) stored,
  source_page smallint not null check (source_page >= 1),
  source_regions jsonb not null check (jsonb_typeof(source_regions) = 'array' and source_regions <> '[]'::jsonb),
  status public.task_status not null default 'draft',
  review_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (paper_id, number),
  check (type not in ('closed_single', 'closed_multi', 'true_false', 'match') or choices is not null)
);

create index tasks_group_id_idx on public.tasks (group_id);
create index tasks_published_idx on public.tasks (paper_id) where status = 'published';

comment on column public.tasks.answer_spec is
  'The answer form exactly as the printed PDF shows it, and nothing more: a printed unit, as many labelled boxes as the PDF prints, the options per gap. '
  'It must never reveal anything about the answer that the printed form does not, such as how many values the key holds. '
  'If the PDF prints one blank line, this says one free answer. Checked against the crop at review.';
comment on column public.tasks.source_regions is 'Crop boxes in PDF points, [{page, x, y, w, h}]; several when the task spans pages. source_page is the first page.';
comment on column public.tasks.difficulty is 'From CKE''s facility (łatwość): p ≥ 0.70 easy, 0.50–0.69 medium, < 0.50 hard; null without a CKE figure.';

-- ── task_solutions (locked) ───────────────────────────────────────────────
create table public.task_solutions (
  task_id uuid primary key references public.tasks (id) on delete cascade,
  answer jsonb not null,
  criteria jsonb check (criteria is null or jsonb_typeof(criteria) = 'array'),
  official_solution_md text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.task_solutions is 'The key. No grant and no policy for anon or authenticated: read only by the RPCs, after an attempt is recorded.';

-- ── task_explanations (locked) ────────────────────────────────────────────
create table public.task_explanations (
  task_id uuid primary key references public.tasks (id) on delete cascade,
  hints text[] not null check (cardinality(hints) = 3),
  steps text[] not null,
  mistakes text[] not null default '{}',
  explanation_md text,
  status public.task_status not null default 'draft',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.task_explanations is 'Examax''s own help on a task, always labelled as Examax''s, never as CKE''s. Locked like task_solutions.';

-- ── task_topics ───────────────────────────────────────────────────────────
create table public.task_topics (
  task_id uuid not null references public.tasks (id) on delete cascade,
  topic_id uuid not null references public.topics (id),
  is_primary boolean not null default false,
  tagged_by text not null check (tagged_by in ('ai', 'human')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (task_id, topic_id)
);

create index task_topics_topic_id_idx on public.task_topics (topic_id);
create unique index task_topics_one_primary_key on public.task_topics (task_id) where is_primary;

-- ── task_assets ───────────────────────────────────────────────────────────
create table public.task_assets (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  position smallint not null check (position >= 1),
  -- Content-hashed: <paper slug>/<task number>-<position>-<12 hex of sha256>.webp
  storage_path text not null unique check (storage_path ~ '^[a-z0-9-]+/[0-9.]+-[0-9]+-[0-9a-f]{12}\.webp$'),
  alt text not null,
  width smallint not null check (width > 0),
  height smallint not null check (height > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (task_id, position)
);

-- ── updated_at triggers ───────────────────────────────────────────────────
create trigger exams_updated_at before update on public.exams for each row execute function private.set_updated_at();
create trigger subjects_updated_at before update on public.subjects for each row execute function private.set_updated_at();
create trigger syllabus_versions_updated_at before update on public.syllabus_versions for each row execute function private.set_updated_at();
create trigger topics_updated_at before update on public.topics for each row execute function private.set_updated_at();
create trigger papers_updated_at before update on public.papers for each row execute function private.set_updated_at();
create trigger task_groups_updated_at before update on public.task_groups for each row execute function private.set_updated_at();
create trigger tasks_updated_at before update on public.tasks for each row execute function private.set_updated_at();
create trigger task_solutions_updated_at before update on public.task_solutions for each row execute function private.set_updated_at();
create trigger task_explanations_updated_at before update on public.task_explanations for each row execute function private.set_updated_at();
create trigger task_topics_updated_at before update on public.task_topics for each row execute function private.set_updated_at();
create trigger task_assets_updated_at before update on public.task_assets for each row execute function private.set_updated_at();

-- ── RLS ───────────────────────────────────────────────────────────────────
alter table public.exams enable row level security;
alter table public.subjects enable row level security;
alter table public.syllabus_versions enable row level security;
alter table public.topics enable row level security;
alter table public.topic_exams enable row level security;
alter table public.papers enable row level security;
alter table public.task_groups enable row level security;
alter table public.tasks enable row level security;
alter table public.task_solutions enable row level security;
alter table public.task_explanations enable row level security;
alter table public.task_topics enable row level security;
alter table public.task_assets enable row level security;

create policy "exams are readable" on public.exams for select to anon, authenticated using (true);
create policy "subjects are readable" on public.subjects for select to anon, authenticated using (true);
create policy "syllabus versions are readable" on public.syllabus_versions for select to anon, authenticated using (true);
create policy "topics are readable" on public.topics for select to anon, authenticated using (true);
create policy "topic exams are readable" on public.topic_exams for select to anon, authenticated using (true);

create policy "published papers are readable" on public.papers
  for select to anon, authenticated
  using (status = 'published');

-- A task is visible only when it and its paper are both published.
create policy "published tasks of published papers are readable" on public.tasks
  for select to anon, authenticated
  using (
    status = 'published'
    and exists (select 1 from public.papers p where p.id = tasks.paper_id and p.status = 'published')
  );

create policy "groups of visible tasks are readable" on public.task_groups
  for select to anon, authenticated
  using (
    exists (select 1 from public.papers p where p.id = task_groups.paper_id and p.status = 'published')
    and exists (select 1 from public.tasks t where t.group_id = task_groups.id and t.status = 'published')
  );

create policy "topic tags of visible tasks are readable" on public.task_topics
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.tasks t join public.papers p on p.id = t.paper_id
      where t.id = task_topics.task_id and t.status = 'published' and p.status = 'published'
    )
  );

create policy "figures of visible tasks are readable" on public.task_assets
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.tasks t join public.papers p on p.id = t.paper_id
      where t.id = task_assets.task_id and t.status = 'published' and p.status = 'published'
    )
  );

-- task_solutions and task_explanations: RLS on, no policies.

-- ── Grants ────────────────────────────────────────────────────────────────
grant select on table
  public.exams, public.subjects, public.syllabus_versions, public.topics, public.topic_exams,
  public.papers, public.task_groups, public.tasks, public.task_topics, public.task_assets
  to anon, authenticated;

grant select, insert, update, delete on table
  public.exams, public.subjects, public.syllabus_versions, public.topics, public.topic_exams,
  public.papers, public.task_groups, public.tasks, public.task_solutions, public.task_explanations,
  public.task_topics, public.task_assets
  to service_role;
