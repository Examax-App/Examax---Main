-- Conventions for every later migration (docs/database/SCHEMA.md §1):
-- the private schema, no privileges by default, the updated_at trigger and
-- the enum types.

-- ── The private schema ────────────────────────────────────────────────────
-- Not exposed to the Data API. Trigger functions, internal helpers and
-- private.signup_failures live here; anon and authenticated get nothing.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ── Nothing is granted by default ─────────────────────────────────────────
-- Supabase's default privileges differ per project, and Postgres grants
-- EXECUTE on every new function to PUBLIC (which anon and authenticated
-- inherit). Revoke both, so each table and function gets only the grants its
-- own migration states.
alter default privileges in schema public, private revoke all on tables from anon, authenticated;
alter default privileges in schema public, private revoke all on sequences from anon, authenticated;
alter default privileges in schema public, private revoke execute on functions from public;
alter default privileges in schema public, private revoke execute on functions from anon, authenticated;

-- ── updated_at ────────────────────────────────────────────────────────────
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.set_updated_at() from public, anon, authenticated;

-- ── Enums ─────────────────────────────────────────────────────────────────
-- How a task is answered. The first five are graded in SQL
-- (private.grade_closed); the open types are recorded and marked later.
create type public.task_type as enum ('closed_single', 'closed_multi', 'true_false', 'match', 'numeric', 'open_short', 'open_long');

-- A paper's, task's or explanation's place in the review flow:
-- draft → needs_changes ⇄ draft → reviewed → published.
create type public.task_status as enum ('draft', 'needs_changes', 'reviewed', 'published');

-- CKE's sessions: termin główny, dodatkowy, poprawkowy.
create type public.paper_session as enum ('main', 'additional', 'resit');

create type public.session_kind as enum ('practice', 'diagnostic', 'roadmap', 'simulation');

-- learning: one retry, then the reveal. test: graded at hand-in. review: as
-- learning. exam: a simulation sitting, graded at hand-in.
create type public.session_mode as enum ('learning', 'test', 'review', 'exam');

create type public.session_status as enum ('in_progress', 'completed', 'ended');

-- graded: marked in SQL. pending: test/exam, waiting for hand-in.
-- superseded: replaced by a later answer before hand-in.
-- awaiting_marking: an open answer, marked later on the server.
create type public.attempt_status as enum ('graded', 'pending', 'superseded', 'awaiting_marking');

create type public.plan_tier as enum ('free', 'pro', 'max');
