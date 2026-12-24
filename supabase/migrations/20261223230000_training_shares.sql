-- SHARE-LINK (23 Dec 2026): a short address for a training's settings, examax.app/t/<code>.
-- Only the app's server reads or writes it (service_role), after the settings went through the app's own reader
-- (lib/dashboard/engine.ts, setup.ts): a student calling the Data API reaches neither the table nor the functions.

create table public.training_shares (
  -- 13 of 32 symbols (no 0, 1, l, o): 65 random bits.
  code text primary key check (code ~ '^[2-9a-km-np-z]{13}$'),
  owner_id uuid not null references auth.users (id) on delete cascade,
  settings jsonb not null check (jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 4096),
  created_at timestamptz not null default now(),
  used_at timestamptz
);
comment on table public.training_shares is 'Shared trainings: settings only, never a name, an answer or a task. used_at: the code was opened, copied or downloaded; from then on its settings never change.';
create index training_shares_owner_idx on public.training_shares (owner_id, created_at desc);
create index training_shares_unused_idx on public.training_shares (created_at) where used_at is null;

alter table public.training_shares enable row level security;
revoke all on table public.training_shares from public, anon, authenticated;

create function private.share_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('23456789abcdefghijkmnpqrstuvwxyz', (get_byte(b.bytes, i) & 31) + 1, 1), '' order by i)
  from (select extensions.gen_random_bytes(13) as bytes) b, generate_series(0, 12) i;
$$;

-- One open builder, one row: `p_code` is the code it has. The row follows the form until the code is used; after that,
-- or when the code isn't this student's, a new one is made.
create function private.save_training_share(p_user uuid, p_settings jsonb, p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved text;
begin
  if p_user is null then perform private.fail('EX401', 'not_signed_in'); end if;
  if p_settings is null or jsonb_typeof(p_settings) <> 'object' or octet_length(p_settings::text) > 4096 then
    perform private.fail('EX422', 'invalid_settings');
  end if;
  perform pg_advisory_xact_lock(hashtext('training_shares:' || p_user::text));

  if p_code is not null then
    update public.training_shares t set settings = p_settings
    where t.code = p_code and t.owner_id = p_user and t.used_at is null
    returning t.code into saved;
    if saved is not null then return saved; end if;
  end if;

  if (select count(*) from public.training_shares t where t.owner_id = p_user and t.created_at > now() - interval '1 day') >= 200 then
    perform private.fail('EX429', 'rate_limited');
  end if;
  -- Codes nobody used, thirty days on: a few at a time, whoever made them.
  delete from public.training_shares t where t.code in (
    select u.code from public.training_shares u
    where u.used_at is null and u.created_at < now() - interval '30 days'
    order by u.created_at limit 100 for update skip locked);

  insert into public.training_shares (code, owner_id, settings) values (private.share_code(), p_user, p_settings)
  returning code into saved;
  return saved;
end;
$$;

-- Copied or downloaded by its owner.
create function private.use_training_share(p_user uuid, p_code text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with used as (
    update public.training_shares t set used_at = coalesce(t.used_at, now())
    where t.code = p_code and t.owner_id = p_user
    returning 1)
  select exists (select 1 from used);
$$;

-- Opened by anyone who has the code: the settings, or null for a code that doesn't exist or has run out.
create function private.open_training_share(p_code text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  update public.training_shares t set used_at = coalesce(t.used_at, now())
  where t.code = p_code and (t.used_at is not null or t.created_at >= now() - interval '30 days')
  returning t.settings;
$$;

create function public.save_training_share(p_user uuid, p_settings jsonb, p_code text default null)
returns text language sql security invoker set search_path = ''
as $$ select private.save_training_share(p_user, p_settings, p_code) $$;
create function public.use_training_share(p_user uuid, p_code text)
returns boolean language sql security invoker set search_path = ''
as $$ select private.use_training_share(p_user, p_code) $$;
create function public.open_training_share(p_code text)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.open_training_share(p_code) $$;

revoke execute on function
  private.share_code(),
  private.save_training_share(uuid, jsonb, text), private.use_training_share(uuid, text), private.open_training_share(text),
  public.save_training_share(uuid, jsonb, text), public.use_training_share(uuid, text), public.open_training_share(text)
from public, anon, authenticated;
grant execute on function
  private.save_training_share(uuid, jsonb, text), private.use_training_share(uuid, text), private.open_training_share(text),
  public.save_training_share(uuid, jsonb, text), public.use_training_share(uuid, text), public.open_training_share(text)
to service_role;
