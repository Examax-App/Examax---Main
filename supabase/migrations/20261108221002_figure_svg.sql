-- Figures may also be the app's redrawn SVGs: the CKE geometry, values and labels
-- unchanged, in the app's style. They are static (the import rejects scripts,
-- foreignObject, external references and event attributes) and are served from
-- the same-origin figure route with a locked-down per-response CSP.

update storage.buckets
set allowed_mime_types = array['image/webp', 'image/svg+xml']
where id = 'task-assets';

-- Content-hashed: <paper slug>/<task number>-<position>-<12 hex of sha256>.(webp|svg)
alter table public.task_assets
  drop constraint task_assets_storage_path_check,
  add constraint task_assets_storage_path_check check (storage_path ~ '^[a-z0-9-]+/[0-9.]+-[0-9]+-[0-9a-f]{12}\.(webp|svg)$');

-- Content-hashed: <paper slug>/group-<label>-<position>-<12 hex of sha256>.(webp|svg)
alter table public.task_group_assets
  drop constraint task_group_assets_storage_path_check,
  add constraint task_group_assets_storage_path_check check (storage_path ~ '^[a-z0-9-]+/group-[0-9.]+-[0-9]+-[0-9a-f]{12}\.(webp|svg)$');
