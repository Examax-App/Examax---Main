-- Storage (docs/database/SCHEMA.md §7).
--
-- task-assets: WebP figures cropped from the CKE PDFs. PRIVATE, because a
-- public bucket serves every object without checking any policy, drafts
-- included. A figure is readable only when its task and paper are published;
-- the page gets it through the same-origin figure route, never a public URL.
--
-- user-uploads: private, a folder per user id; each student reaches only
-- their own folder. CKE PDFs are not stored at all: they stay links.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('task-assets', 'task-assets', false, 2097152, array['image/webp']),
  ('user-uploads', 'user-uploads', false, 10485760, array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- ── task-assets ───────────────────────────────────────────────────────────
-- Read: the object is a figure of a task that is published, on a paper that
-- is published. Writes: none here — only the service role (import scripts).
create policy "figures of published tasks are readable"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'task-assets'
    and exists (
      select 1
      from public.task_assets a
      join public.tasks t on t.id = a.task_id
      join public.papers p on p.id = t.paper_id
      where a.storage_path = storage.objects.name
        and t.status = 'published'
        and p.status = 'published'
    )
  );

-- ── user-uploads ──────────────────────────────────────────────────────────
-- The first folder of the object's name is the owner's user id. Upsert needs
-- insert, select and update, so all four are given.
create policy "own uploads are readable"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'user-uploads'
    and (select auth.uid()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "own uploads can be added"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'user-uploads'
    and (select auth.uid()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "own uploads can be replaced"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'user-uploads'
    and (select auth.uid()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'user-uploads'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "own uploads can be removed"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'user-uploads'
    and (select auth.uid()) is not null
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
