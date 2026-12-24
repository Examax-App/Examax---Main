-- E2 slice 1 (round 2026-11-21b, director 22 Nov): user_settings' defaults match the dashboard's approved defaults.
-- Auto practice on and reminders at 18:00; e-mail reminders stay opt-in (false). Existing rows keep their values.
alter table public.user_settings
  alter column ai_auto_practice set default true,
  alter column reminders_time set default '18:00';
