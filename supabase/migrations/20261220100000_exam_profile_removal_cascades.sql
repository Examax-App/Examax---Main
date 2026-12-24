-- CHATS part 2: removing an exam profile removes its conversations and saved trainings, as its dialog says. Before, the
-- link was only emptied, so they stayed without a profile. training_sessions keeps "set null" on purpose: the day's and
-- the month's limits are counted from its rows, and removing a profile must never give a limit back.
alter table public.ai_chats
  drop constraint ai_chats_exam_profile_id_user_id_fkey,
  add constraint ai_chats_exam_profile_id_user_id_fkey
    foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade;

alter table public.practice_templates
  drop constraint practice_templates_exam_profile_id_user_id_fkey,
  add constraint practice_templates_exam_profile_id_user_id_fkey
    foreign key (exam_profile_id, user_id) references public.exam_profiles (id, user_id) on delete cascade;
