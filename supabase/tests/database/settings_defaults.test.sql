begin;
select plan(3);

select col_default_is('public', 'user_settings', 'ai_auto_practice', 'true', 'auto practice is on by default');
select col_default_is('public', 'user_settings', 'reminders_time', '18:00'::time, 'reminders default to 18:00');
select col_default_is('public', 'user_settings', 'reminders_email', 'false', 'e-mail reminders stay opt-in');

select * from finish();
rollback;
