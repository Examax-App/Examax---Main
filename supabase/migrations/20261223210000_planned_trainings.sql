-- "Zaplanuj" (SCHEDULE, 23 Dec 2026): a saved training with a day and an hour, and "Powtarzaj". Two nullable columns, no new
-- table: a planned training is the student's own saved one, so it is on every device, under the same cap (50) and the same
-- row security. Nothing starts by itself and nothing counts: only start_session does either. Taking it off the plan sets
-- both to null; the training stays saved.
--
-- planned_at never moves by itself: a repeating one's next time is worked out from it (lib/planned.ts), at the same hour in
-- Warsaw across clock changes.

alter table public.practice_templates
  add column planned_at timestamptz,
  add column planned_repeat text,
  add constraint practice_templates_planned_repeat_check
    check (planned_repeat is null or (planned_at is not null and planned_repeat in ('daily', 'weekdays', 'weekly')));
comment on column public.practice_templates.planned_at is 'When the student means to do it (Zaplanuj), or first does when it repeats; null = not planned.';
comment on column public.practice_templates.planned_repeat is 'Powtarzaj: daily, weekdays or weekly from planned_at on; null = once.';

-- The reminder's read (lib/notify, service role): every planned training.
create index practice_templates_planned_idx on public.practice_templates (planned_at) where planned_at is not null;

-- Planning is Pro. Only a new time or a new repeat is checked: a plan made before Pro ended stays, and either part can be
-- taken away. A time may be up to a day old, so a change made offline still lands, and at most a year ahead.
create function private.check_planned()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_time boolean := new.planned_at is not null and (tg_op = 'INSERT' or new.planned_at is distinct from old.planned_at);
  new_repeat boolean := new.planned_repeat is not null and (tg_op = 'INSERT' or new.planned_repeat is distinct from old.planned_repeat);
begin
  if not new_time and not new_repeat then return new; end if;
  -- Someone else's row is left to RLS (42501), so this never answers about another student's plan.
  if (select auth.uid()) is not null and new.user_id <> (select auth.uid()) then return new; end if;
  if private.user_plan(new.user_id) = 'free' then perform private.fail('EX403', 'planning_not_in_plan'); end if;
  if new_time and new.planned_at not between now() - interval '1 day' and now() + interval '1 year' then perform private.fail('EX422', 'invalid_planned_at'); end if;
  return new;
end;
$$;
revoke all on function private.check_planned() from public, anon, authenticated;

create trigger practice_templates_planned before insert or update of planned_at, planned_repeat on public.practice_templates
  for each row execute function private.check_planned();

grant update (planned_at, planned_repeat) on public.practice_templates to authenticated;
