-- S1 (12 Dec 2026): saved trainings live on the server. The /me write (`template.put`) updates an existing row's
-- subject and run count as well, so a subject changed in the builder and "Uruchom" counts reach the server. The
-- server keeps the higher run count (me.server.ts); RLS (owner only) and the runs >= 0 check are unchanged.
grant update (subject_id, runs) on public.practice_templates to authenticated;
