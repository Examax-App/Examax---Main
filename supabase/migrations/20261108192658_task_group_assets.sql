-- Figures of a shared introduction (docs/database/SCHEMA.md §3, task_group_assets).
--
-- A group's intro_md references its figures as asset:N, scoped to the group,
-- the same way a task's content_md references task_assets. A group figure is
-- readable exactly when its group is: the paper is published and the group has
-- a published task. Only the service role writes. The task-assets storage
-- policy now covers both owners, still behind the same visibility rule.

create table public.task_group_assets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.task_groups (id) on delete cascade,
  position smallint not null check (position >= 1),
  -- Content-hashed: <paper slug>/group-<label>-<position>-<12 hex of sha256>.webp
  storage_path text not null unique check (storage_path ~ '^[a-z0-9-]+/group-[0-9.]+-[0-9]+-[0-9a-f]{12}\.webp$'),
  alt text not null,
  width smallint not null check (width > 0),
  height smallint not null check (height > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Also the index for the group_id foreign key (its leading column).
  unique (group_id, position)
);

comment on column public.task_groups.intro_md is 'Markdown + LaTeX, character for character. Figures as ![alt](asset:N), where N is a task_group_assets.position of this group (a task''s content_md uses its own task_assets).';

create trigger task_group_assets_updated_at before update on public.task_group_assets for each row execute function private.set_updated_at();

alter table public.task_group_assets enable row level security;

create policy "figures of visible groups are readable" on public.task_group_assets
  for select to anon, authenticated
  using (
    exists (select 1 from public.task_groups g join public.papers p on p.id = g.paper_id where g.id = task_group_assets.group_id and p.status = 'published')
    and exists (select 1 from public.tasks t where t.group_id = task_group_assets.group_id and t.status = 'published')
  );

grant select on table public.task_group_assets to anon, authenticated;
grant select, insert, update, delete on table public.task_group_assets to service_role;

-- ── Storage: one read policy for task and group figures ───────────────────
drop policy "figures of published tasks are readable" on storage.objects;

create policy "figures of visible tasks and groups are readable"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'task-assets'
    and (
      exists (
        select 1
        from public.task_assets a
        join public.tasks t on t.id = a.task_id
        join public.papers p on p.id = t.paper_id
        where a.storage_path = storage.objects.name
          and t.status = 'published'
          and p.status = 'published'
      )
      or exists (
        select 1
        from public.task_group_assets ga
        join public.task_groups g on g.id = ga.group_id
        join public.papers p on p.id = g.paper_id
        where ga.storage_path = storage.objects.name
          and p.status = 'published'
          and exists (select 1 from public.tasks t where t.group_id = g.id and t.status = 'published')
      )
    )
  );
