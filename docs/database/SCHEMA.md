# Examax database — schema

Status: **approved by the user on 2026-11-07**. The decisions are folded in below, and the questions still open are in [section 15](#15-still-open). Migrations follow this document. A change to the schema changes this document first.

Target: a **dev Supabase project** in `eu-west-1`, the same region as production. The production project (`eijggddzbwjtmpifoalj`, "Examax - Main") runs real accounts and isn't touched by this work. Production's `public` schema has no tables today (no `profiles`); only `auth.users`, managed by Supabase Auth, exists there. Nothing here conflicts with production. When these migrations are later applied there, they land on an empty `public` schema, and a separate backfill migration ([section 4](#profiles)) gives existing accounts their rows.

Contents:

1. [Conventions](#1-conventions)
2. [ER diagram](#2-er-diagram)
3. [A. Curriculum and content](#3-a-curriculum-and-content)
4. [B. Learning core](#4-b-learning-core)
5. [Server-side functions](#5-server-side-functions)
6. [Honest attempts: simulations, first attempts, limits](#6-honest-attempts-simulations-first-attempts-limits)
7. [Storage and the figure route](#7-storage-and-the-figure-route)
8. [C. Product features (documented only)](#8-c-product-features-documented-only)
9. [Grading: SQL and the app's `grade()`](#9-grading-sql-and-the-apps-grade)
10. [How the CKE pilot fits](#10-how-the-cke-pilot-fits)
11. [Environments: auth stays on production](#11-environments-auth-stays-on-production)
12. [Tooling, migrations, tests, types](#12-tooling-migrations-tests-types)
13. [Parental consent (not built)](#13-parental-consent-not-built)
14. [Created now vs later](#14-created-now-vs-later)
15. [Still open](#15-still-open)

---

## 1. Conventions

- **Names.** English table and column names, snake_case, plural tables. Content (topic names, task text, alt text) is Polish.
- **Keys.** `id uuid primary key default gen_random_uuid()` on every table. The exceptions are pure join tables (composite primary key) and 1:1 tables (they reuse the parent's id). Reference rows also have a unique, readable `code`, `key` or `slug`, so the import scripts and the app find rows without hard-coded uuids.
- **Timestamps.** `created_at timestamptz not null default now()` and `updated_at timestamptz not null default now()`. One trigger function, `private.set_updated_at()`, keeps `updated_at` current. Insert-only tables (`attempts`, `private.signup_failures`) have `created_at` only.
- **Indexes.** Every foreign key column has an index; Postgres doesn't add these itself. Indexes for RLS predicates and hot queries are listed per table.
- **Enums.** Postgres enum types for small closed sets: `task_type`, `task_status`, `paper_session`, `session_kind`, `session_mode`, `session_status`, `attempt_status`, `plan_tier`.
- **Schemas.** `public` holds the tables and the RPCs the app calls over the Data API. `private` is **not exposed** to the Data API, and stays out of the project's exposed schemas. It holds trigger functions, internal helpers, `signup_failures` and the security definer bodies of the seven RPCs ([section 5](#5-server-side-functions)).
- **Table grants.** Since 2026-10-30 Supabase no longer exposes new `public` tables to the Data API automatically, and default privileges differ per project. So the first migration revokes the defaults:

  ```sql
  alter default privileges in schema public, private revoke all on tables    from anon, authenticated;
  alter default privileges in schema public, private revoke all on sequences from anon, authenticated;
  ```

  Every table then gets only the grants listed for it here. The grants sit in the same migration as its RLS policies.
- **Function privileges.** Postgres grants `EXECUTE` to `PUBLIC` on every new function, and `anon` and `authenticated` inherit from `PUBLIC`. So every migration that adds functions does both of these:

  ```sql
  alter default privileges in schema public, private revoke execute on functions from public;
  revoke execute on function <each new function> from public, anon;
  ```

  `grant execute … to authenticated` is given only to the RPCs the app calls and to their seven bodies in `private` ([section 5](#5-server-side-functions)). `authenticated` gets `usage` on schema `private` for those bodies; every other function and table in `private` has no grant to `anon` or `authenticated`. `anon` and `public` get nothing in `private`. Tests prove `anon` can't call any RPC or any body, and `authenticated` can't call any other `private` function.
- **RLS.** Enabled on every table, with no exceptions. Policies name their role (`to anon`, `to authenticated`) and wrap `(select auth.uid())`, so it's evaluated once per statement. User-table policies also require `(select auth.uid()) is not null`.
- **Security definer.** Only where a function must read locked rows or write rows the student may not. Each such function lives in `private`, has `set search_path = ''`, uses schema-qualified names, checks `(select auth.uid())` in its body, and is granted to `authenticated` only. No security definer function sits in `public`, the exposed API schema (Supabase advisor lint 0029).
- **Error codes.** RPCs refuse with custom SQLSTATEs. PostgREST returns these in the error's `code`, so the app can show the right message:

  | Code | Meaning |
  | --- | --- |
  | `EX401` | not signed in |
  | `EX403` | not the caller's row |
  | `EX404` | unknown or unpublished |
  | `EX409` | the task is in a simulation in progress |
  | `EX410` | the deadline has passed, or the session is finished |
  | `EX413` | input over its size limit |
  | `EX422` | invalid input |
  | `EX429` | rate limit |

- **Size limits.** Both a check constraint and an early check in the RPC enforce these:
  - `attempts.answer`: `pg_column_size(answer) <= 8192`
  - `attempts.answer_raw`: `char_length(answer_raw) <= 5000`
  - `training_sessions.filters`: `pg_column_size(filters) <= 4096`
- **Minors.** Students are often minors. No column exists "just in case". The student's email stays in `auth.users` and isn't copied. We keep first name only: no last name, no age, no birth date, no school, phone or address. Consent is in [section 13](#13-parental-consent-not-built).

---

## 2. ER diagram

Tables marked † are documented only ([section 8](#8-c-product-features-documented-only)). `auth_users` stands for Supabase Auth's `auth.users`.

```mermaid
erDiagram
  exams ||--o{ papers : "examines"
  subjects ||--o{ papers : "of"
  syllabus_versions ||--o{ papers : "follows"
  subjects ||--o{ topics : "has"
  topics ||--o{ topics : "parent of"
  topics ||--o{ topic_exams : "applies to"
  exams ||--o{ topic_exams : "tags"

  papers ||--o{ task_groups : "contains"
  papers ||--o{ tasks : "contains"
  task_groups ||--o{ tasks : "shares intro with"
  tasks ||--|| task_solutions : "locked key"
  tasks ||--o| task_explanations : "locked Examax help"
  tasks ||--o{ task_topics : "tagged"
  topics ||--o{ task_topics : "tags"
  tasks ||--o{ task_assets : "figures"

  auth_users ||--|| profiles : "1:1"
  profiles ||--|| user_plans : "1:1 plan"
  profiles ||--o{ exam_profiles : "prepares for"
  profiles ||--o{ training_sessions : "runs"
  exam_profiles ||--o{ training_sessions : "within"
  papers ||--o{ training_sessions : "sat as simulation"
  training_sessions ||--o{ session_tasks : "ordered tasks"
  tasks ||--o{ session_tasks : "in"
  session_tasks ||--o{ attempts : "answered by"
  profiles ||--o{ attempts : "submits"
  tasks ||--o{ attempts : "of"
  profiles ||--o{ user_topic_mastery : "has"
  topics ||--o{ user_topic_mastery : "measured on"
  profiles ||--o{ ai_usage_daily : "uses"

  training_sessions ||--o| simulation_runs : "† report"
  exams ||--o{ roadmap_nodes : "† roadmap"
  topics ||--o{ roadmap_nodes : "† node of"
  roadmap_nodes ||--o{ user_node_progress : "† progress"
  profiles ||--o{ agents : "† owns"
  agents ||--o{ routines : "† runs"
  profiles ||--o{ conversations : "† has"
  conversations ||--o{ messages : "† holds"
  profiles ||--o{ materials : "† uploads"
  profiles ||--o{ memory_entries : "† remembered"
  profiles ||--o{ plan_change_proposals : "† decides"
```

---

## 3. A. Curriculum and content

### Who reads what

A content row is visible only when **its task and its task's paper are both published**. Every content policy uses this rule, and so does the storage policy.

| Table | anon / authenticated can select | Writes |
| --- | --- | --- |
| exams, subjects, syllabus_versions, topics, topic_exams | every row (reference data) | service role only |
| papers | `status = 'published'` | service role only |
| tasks | `status = 'published'` and its paper published | service role only |
| task_groups | its paper published and at least one of its tasks visible | service role only |
| task_topics, task_assets | its task visible (task and paper published) | service role only |
| task_group_assets | its group visible (paper published and a published task in the group) | service role only |
| task_solutions, task_explanations | **nothing**: no grant and no policy | service role only |

"Service role only" means `anon` and `authenticated` get `select` and nothing else, with no insert, update or delete policies. Only the secret key, used by the import scripts and the review tool on a developer's machine, writes content. The visibility rule is written as inline `exists (…)` subqueries in each policy. A helper function isn't used, because one in `private` would need an `execute` grant to `anon`.

### exams

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| code | text unique not null | `e8`, `mp`, `mr`, `mu`: the app's `ExamTag` |
| name | text not null | "Egzamin ósmoklasisty", "Matura podstawowa", "Matura rozszerzona", "Matura ustna" |
| kind | text not null check in (`e8`, `matura`) | |
| level | text check in (`basic`, `extended`) | null for E8 and the oral matura |
| has_papers | boolean not null | false for `mu`: the oral matura has no written papers |
| sort_order | smallint not null | |

Seed: these four.

### subjects

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| code | text unique not null | `math`, `polish`, `english`: the app's `SubjectId` |
| name | text not null | "Matematyka", "Język polski", "Język angielski" |
| status | text not null check in (`live`, `soon`) | |
| sort_order | smallint not null | |

Seed: the three live subjects only.

### syllabus_versions

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| exam_kind | text not null check in (`e8`, `matura`) | one syllabus covers both matura levels |
| code | text unique not null | `matura-2015`, `matura-2023`, `e8` |
| name | text not null | "Formuła 2015", "Formuła 2023", "Egzamin ósmoklasisty" |
| valid_from_year | smallint not null | |
| valid_to_year | smallint | null while open-ended |

Seed:

- **`matura-2023`:** 2023, open-ended.
- **`e8`:** 2019, open-ended.
- **`matura-2015`:** 2015 to 2029. CKE (cke.gov.pl, "Egzamin maturalny w Formule 2015 › O egzaminie", read 2026-11-07) says formuła 2015 runs "po raz ostatni" in 2027 for most groups. It runs until 2028 for 4-year technikum graduates and until 2029 for branżowa szkoła II stopnia graduates "na podbudowie gimnazjum". So 2023 to 2029 sessions can have formuła 2015 and formuła 2023 papers side by side.

The app loads only the current syllabus. The formuła 2015 row exists so old papers have somewhere to point; no formuła 2015 paper is imported.

### topics

The curriculum tree, seeded from the repo. Chapters and topics come from `components/subjects/data/{math,polish,english}.ts`, and concepts from `lib/dashboard/curriculum.ts` (`CONCEPTS`). No topic is invented. `scripts/db/seed-curriculum.ts` reads these files and writes `supabase/seed.sql`, so the database lists the same tree as `/math`, `/polish` and `/english`, in the same order.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| subject_id | uuid not null → subjects | |
| parent_id | uuid → topics | null for a chapter |
| kind | text not null check in (`chapter`, `topic`, `concept`) | |
| key | text unique not null | the app's id: `math.liczby`, `math.liczby.procenty`, plus `.<concept slug>` for concepts |
| slug | text not null | |
| name | text not null | |
| description | text | |
| sort_order | int not null | |

Indexes: `(subject_id)`, `(parent_id)`, and unique `(parent_id, slug)`. A trigger checks that a chapter has no parent, that a topic's parent is a chapter, and that a concept's parent is a topic.

### topic_exams

| Column | Type | Notes |
| --- | --- | --- |
| topic_id | uuid → topics, on delete cascade | pk part |
| exam_id | uuid → exams | pk part |

Primary key: `(topic_id, exam_id)`. Index: `(exam_id)`. Only `kind = 'topic'` rows are tagged, including the six topics tagged `mu` only.

### papers

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| slug | text unique not null | `matura-2025-05-mat-pp` |
| exam_id | uuid not null → exams | carries the level |
| subject_id | uuid not null → subjects | |
| syllabus_version_id | uuid not null → syllabus_versions | |
| year | smallint not null | |
| session | `paper_session` not null | `main`, `additional`, `resit` |
| held_on | date | the chip's month ("maj") |
| cke_code | text | e.g. "MMAP-P0-100-2505" |
| minutes | smallint not null | |
| formula_sheet | boolean not null | |
| calculator | boolean not null | |
| points_total | smallint not null | |
| pdf_url | text not null | cke.gov.pl |
| marking_url | text | zasady oceniania |
| report_url | text | sprawozdanie |
| status | `task_status` not null default `draft` | |
| published_at | timestamptz | |

- Unique: `(exam_id, subject_id, year, session, syllabus_version_id)`. The level is in the exam, and the syllabus version separates formuła 2015 from formuła 2023 papers of one session.
- Indexes: one per foreign key, plus a partial `(subject_id, year) where status = 'published'`.
- CKE PDFs stay links to cke.gov.pl and are never copied.

### task_groups

A shared introduction, such as "Informacja do zadań 13.1–13.3".

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| paper_id | uuid not null → papers, on delete cascade | |
| label | text not null | as printed: "12" for "Zadanie 12.", "13.1–13.3" for "Informacja do zadań 13.1–13.3" |
| intro_md | text not null | Markdown + LaTeX, character for character; figures as `![alt](asset:N)` from the group's own `task_group_assets` |
| source_regions | jsonb not null | as `tasks.source_regions` |

Unique: `(paper_id, label)`. Index: `(paper_id)`.

**Figure references are scoped to their owner.** `asset:N` in a task's `content_md` or `choices` is that task's `task_assets.position = N`; in a group's `intro_md` it is that group's `task_group_assets.position = N`. The same syntax, and the text's owner decides the table.

### tasks

One original CKE task, unchanged. Public content only.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| paper_id | uuid **not null** → papers | |
| group_id | uuid → task_groups | |
| number | text **not null** | "7", "13.1" |
| type | `task_type` not null | |
| content_md | text not null | Markdown + inline LaTeX; figures as `![alt](asset:1)` |
| choices | jsonb | `[{ "key": "A", "md": "…" }]`, the statements for true/false, the lists for matching |
| answer_spec | jsonb | the answer form **as printed in the PDF**, and nothing more (below) |
| max_points | smallint not null check (> 0) | |
| facility | numeric(4,3) check (between 0 and 1) | CKE's łatwość, from the sprawozdanie |
| difficulty | text **generated always as** (…) stored | `easy` p ≥ 0.70, `medium` 0.50–0.69, `hard` < 0.50, null when facility is null |
| source_page | smallint **not null** check (≥ 1) | the first PDF page |
| source_regions | jsonb **not null** | `[{ "page", "x", "y", "w", "h" }]` in PDF points; non-empty array |
| status | `task_status` not null default `draft` | |
| review_note | text | |
| reviewed_by | text | the reviewer's name |
| reviewed_at | timestamptz | |
| published_at | timestamptz | |

- Unique: `(paper_id, number)`, which is also the import's upsert key. Indexes: `(paper_id)`, `(group_id)`, and a partial `(paper_id) where status = 'published'`.
- Checks: closed types have `choices`, and `source_regions` is a non-empty array.

**`answer_spec` must not leak the answer.** It describes only what the printed answer form shows the student: a box with a printed unit ("… cm"), two labelled boxes when the PDF prints two, the options per gap. If the PDF prints one blank line, `answer_spec` says one free answer, even if the key holds two numbers. The migration carries this rule as a comment on the column, and the review checks it against the crop.

**`task_type`**: `closed_single`, `closed_multi`, `true_false`, `match`, `numeric`, `open_short`, `open_long`. The first five are graded in SQL ([section 9](#9-grading-sql-and-the-apps-grade)); the open types are recorded and marked later. A task that fits none gets a new type with its own grading. The task isn't bent to fit.

*Later:* numeric/interval multi-gap tasks with per-gap points (e.g. 2025 PP zad. 11, 30) are `open_short` until grading supports per-gap partial points. Their `criteria` still carry CKE's one-point-per-gap scheme exactly.

**`task_status`**: `draft` → `needs_changes` ⇄ `draft` → `reviewed` → `published`. For the pilot paper, **the user** does the side-by-side check, marks tasks reviewed and publishes them. Nobody else approves, and no script does.

### task_solutions (locked)

| Column | Type | Notes |
| --- | --- | --- |
| task_id | uuid pk → tasks, on delete cascade | |
| answer | jsonb not null | `{"choice":"B"}`, `{"choices":["A","C"]}`, `{"statements":[true,false]}`, `{"gaps":["A","2"]}`, `{"values":[1.5,-3],"ordered":false}`, `{"model":"…"}` |
| criteria | jsonb | CKE's marking scheme: `[{ "name", "points", "description" }]` |
| official_solution_md | text | CKE's model solution, labelled as CKE's |

RLS is on, with **no grant and no policy** for `anon` or `authenticated`. Only the RPCs in [section 5](#5-server-side-functions) read it, after recording an attempt.

### task_explanations (locked)

Examax's own help, always labelled as Examax's and never as CKE's.

| Column | Type | Notes |
| --- | --- | --- |
| task_id | uuid pk → tasks, on delete cascade | |
| hints | text[] not null check (cardinality = 3) | |
| steps | text[] not null | |
| mistakes | text[] not null default '{}' | |
| explanation_md | text | |
| status | `task_status` not null default `draft` | reviewed with the task |

Locked like `task_solutions`. Hints come out one at a time through `get_hint`; the rest comes with the reveal.

### task_topics

| Column | Type | Notes |
| --- | --- | --- |
| task_id | uuid → tasks, on delete cascade | pk part |
| topic_id | uuid → topics | pk part |
| is_primary | boolean not null default false | |
| tagged_by | text not null check in (`ai`, `human`) | |

Index: `(topic_id)`. A unique partial index on `(task_id) where is_primary` allows one primary topic per task.

### task_assets

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | the figure route's id |
| task_id | uuid not null → tasks, on delete cascade | |
| position | smallint not null | `asset:<position>` in the content |
| storage_path | text unique not null | **content-hashed**: `<paper slug>/<task number>-<position>-<sha256 first 12 hex>.webp` |
| alt | text not null | Polish |
| width, height | smallint not null | |

Unique: `(task_id, position)`. Index: `(task_id)`. Replacing a figure writes a new object under a new hash and updates the row, so a cached copy of the old one can never be served as the new one.

### task_group_assets

The figures of a shared introduction, such as a graph that tasks 12.1–12.3 all refer to. Shared figures are common in CKE papers (maths groups, Polish and English source texts), so a group owns its figures once instead of each task carrying a copy.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | the figure route's id |
| group_id | uuid not null → task_groups, on delete cascade | |
| position | smallint not null | `asset:<position>` in the group's `intro_md` |
| storage_path | text unique not null | **content-hashed**: `<paper slug>/group-<label>-<position>-<sha256 first 12 hex>.webp` |
| alt | text not null | Polish |
| width, height | smallint not null | |

Unique: `(group_id, position)`, which is also the `group_id` index. Readable by `anon` and `authenticated` exactly when the group is: its paper is published and it has a published task (the `task_groups` rule). Service role only for writes.

---

## 4. B. Learning core

Each table here holds one student's data, readable by its owner only (`(select auth.uid()) = user_id`). Rows the server must vouch for are written only by functions: attempts, mastery, usage and the plan.

### profiles

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk → auth.users, on delete cascade | |
| first_name | text check (char_length ≤ 40) | null until onboarding |
| onboarding_state | text not null default `pending` check in (`pending`, `done`, `skipped`) | |
| active_exam_profile_id | uuid → exam_profiles, on delete set null | |

- Grants: `select` to authenticated, plus `update (first_name, onboarding_state, active_exam_profile_id)` as column grants. There's no insert grant (the trigger and `ensure_profile` insert) and no delete grant (deleting the auth user cascades).
- RLS: select and update own row, with `using` and `with check`. `active_exam_profile_id` must point at one of the user's own exam profiles, which a trigger checks.
- Index: `(active_exam_profile_id)`.

**Creating the profile never blocks sign-up.**

1. `private.handle_new_user()` is an `after insert` trigger on `auth.users`: `security definer` with `search_path = ''`. It inserts the `profiles` row and the `user_plans` row, both `on conflict do nothing`, inside a `begin … exception when others` block. A failure is written to `private.signup_failures` (`id`, `user_id`, `error text`, `created_at`, and no other personal data). It then raises a `WARNING`, and the sign-up goes through. It never reads `raw_user_meta_data`, which the user can edit.
2. `public.ensure_profile()` (a security invoker wrapper over the security definer body `private.ensure_profile()`, [section 5](#5-server-side-functions)) is granted to authenticated and works for the caller's own `auth.uid()` only. It does the same two inserts `on conflict do nothing` and returns the profile. The dashboard's server helper (`lib/db/server.ts`) calls it the first time it resolves a signed-in user in a request, so a profile the trigger failed to make is created on first use. The login, callback and auth files aren't changed.
3. **Production backfill:** a separate migration, `…_backfill_profiles.sql`, runs `insert into profiles (id) select id from auth.users on conflict do nothing`, and the same for `user_plans`. It's idempotent and safe to re-run, and a test runs it twice and checks that nothing changes.

### user_plans

| Column | Type | Notes |
| --- | --- | --- |
| user_id | uuid pk → profiles, on delete cascade | |
| plan | `plan_tier` not null default `free` | `free`, `pro`, `max` |
| source | text | what set it: `default`, `stripe` |
| updated_at | timestamptz not null default now() | |

- Grants: `select` to authenticated only. No insert, update or delete for `anon` or `authenticated`.
- RLS: select own row.

**Why this is strict.** The plan is in its own table where students have **no write privilege at all**. This isn't a policy that says no, but a missing grant. RLS policies only narrow what a grant already allows, and grants are easy to widen by accident. If a later migration ran `grant update on profiles to authenticated` to add a new editable field, a `plan` column on `profiles` would become writable with it. On `user_plans` there's nothing to widen: only the service role, which the Stripe webhook uses on the server, can change a plan. Tests check that insert, update and delete by an authenticated user all fail.

### exam_profiles

The app keeps several exam profiles per student, with a switcher.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| user_id | uuid not null → profiles, on delete cascade | |
| exam_kind | text not null check in (`e8`, `matura`, `exploring`) | |
| level | text check in (`basic`, `extended`) | |
| subjects | text[] not null | subject codes |
| exam_date | date not null | |
| pace | smallint not null check in (3, 5, 7) | |
| confidence | smallint not null check (between 0 and 4) | |

Grants: select, insert, update and delete to authenticated. RLS: own rows, with `with check` on insert and update. Index: `(user_id)`.

### training_sessions

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| user_id | uuid not null → profiles, on delete cascade | |
| exam_profile_id | uuid → exam_profiles, on delete set null | |
| kind | `session_kind` not null | `practice`, `diagnostic`, `roadmap`, `simulation` |
| mode | `session_mode` not null | `learning`, `test`, `review`, `exam` (simulation) |
| subject_id | uuid not null → subjects | |
| paper_id | uuid → papers | simulations only |
| filters | jsonb not null default '{}' check (pg_column_size ≤ 4096) | |
| status | `session_status` not null default `in_progress` | `in_progress`, `completed`, `ended` |
| started_at | timestamptz not null default now() | |
| deadline | timestamptz | simulations |
| finished_at | timestamptz | |

- Grants: `select` and `update (filters)` to authenticated. Sessions are created by `start_session` and closed by `finish_session`.
- RLS: select and update own rows.
- Indexes: `(user_id, started_at desc)`, `(exam_profile_id)`, `(subject_id)`, `(paper_id)`, and a partial `(user_id) where kind = 'simulation' and status = 'in_progress'` for the simulation lock ([section 6](#6-honest-attempts-simulations-first-attempts-limits)).

### session_tasks

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| session_id | uuid not null → training_sessions, on delete cascade | |
| task_id | uuid not null → tasks | |
| position | smallint not null | |
| tries | smallint not null default 0 | |
| hints_used | smallint not null default 0 | |
| revealed_at | timestamptz | |
| flagged | boolean not null default false | |

- Unique: `(session_id, position)` and `(session_id, task_id)`. Index: `(task_id)`.
- Grants: `select` and `update (flagged)` to authenticated. RLS: rows of the user's own sessions.

### attempts

Every submitted answer. Insert-only, written by the RPCs.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| user_id | uuid not null → profiles, on delete cascade | |
| task_id | uuid not null → tasks | |
| session_id | uuid not null → training_sessions, on delete cascade | |
| session_task_id | uuid not null → session_tasks, on delete cascade | |
| try_number | smallint not null | |
| answer | jsonb not null check (pg_column_size ≤ 8192) | normalised |
| answer_raw | text check (char_length ≤ 5000) | what the student typed |
| status | `attempt_status` not null | `graded`, `pending`, `superseded`, `awaiting_marking` |
| points | smallint | |
| correct | boolean | |
| is_first | boolean not null default false | the one attempt per student and task that counts for mastery ([section 6](#6-honest-attempts-simulations-first-attempts-limits)) |
| time_ms | int check (≥ 0) | |
| hints_used | smallint not null default 0 | |
| tutor_used | boolean not null default false | |
| marked_by | text check in (`sql`, `ai`, `human`) | |
| created_at | timestamptz not null default now() | |

- Grants: `select` to authenticated, nothing else. RLS: select own rows.
- Indexes:
  - `(user_id, created_at desc)`, for the answer log and the rate limit;
  - `(task_id)`, `(session_id)`, `(session_task_id)`;
  - a **unique partial `(user_id, task_id) where is_first`**.

### user_topic_mastery: a table updated by a function

| Column | Type | Notes |
| --- | --- | --- |
| user_id | uuid → profiles, on delete cascade | pk part |
| topic_id | uuid → topics | pk part |
| answered | int not null default 0 | |
| correct | int not null default 0 | |
| recent | boolean[] not null default '{}' | last ten results, newest last |
| wrong_streak | smallint not null default 0 | |
| score | smallint not null default 0 check (between 0 and 100) | the engine's `progress` |
| last_practiced_at | timestamptz | |

- Grants: `select` to authenticated. RLS: own rows. Index: `(topic_id)`.
- **Why a table rather than a view:**
  - **Reads are hot.** Home, the roadmap, Postępy and the recommendations read every topic on every load, while writes are one per counted attempt.
  - **The status rule needs a window.** It uses the last ten answers and 10+ answered, which the table keeps ready.
  - **It stays exact.** It's updated in the same transaction as the attempt it counts, so it can't drift.
  - **It can be rebuilt.** `private.rebuild_mastery(user_id)` recomputes it from attempts.
- Only attempts with `is_first` count. The four statuses stay derived in the app, because they also read the student's roadmap choices.
- The SQL formula is a port of `statsFor` in `lib/dashboard/engine.ts`, and a shared fixture tests both.

### ai_usage_daily

| Column | Type | Notes |
| --- | --- | --- |
| user_id | uuid → profiles, on delete cascade | pk part |
| day | date | pk part; the day in Europe/Warsaw |
| questions_used | smallint not null default 0 | |

Grants: `select` to authenticated only. RLS: own rows. The count goes up only through `consume_ai_question()`, which reads the limit from `user_plans`.

### private.signup_failures

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| user_id | uuid | no FK, so logging can't fail |
| error | text not null | |
| created_at | timestamptz not null default now() | |

It's in `private`, has no grant to `anon` or `authenticated`, and has RLS on with no policies. It's read by the developer with the secret key.

---

## 5. Server-side functions

Each **RPC** comes in two parts with the same name and signature:

- **The body** is in `private`: `security definer`, `search_path = ''`, schema-qualified names. It starts by checking `(select auth.uid()) is not null` (`EX401`) and does every other check itself.
- **The wrapper** is in `public`: `security invoker`, `search_path = ''`, one `select` that passes its arguments to the body. It's what the app calls over the Data API.

Both have `execute` revoked from `public` and `anon` and granted to `authenticated` only, and `authenticated` has `usage` on schema `private` for the bodies. The split exists because Supabase's advisor (lint 0029) flags any security definer function that signed-in users can call on the exposed API; the bodies keep their rights, but outside the exposed schema.

| RPC | Does |
| --- | --- |
| `ensure_profile()` | creates the caller's missing profile and plan rows; returns the profile |
| `start_session(kind, mode, subject, filters, task_ids[], paper_id)` | checks every task is visible and none is locked by a simulation in progress; creates the session and its tasks. For a simulation, the tasks are the paper's published tasks and `deadline` is now plus `papers.minutes`. |
| `submit_attempt(session_task_id, answer, answer_raw, time_ms)` | the only way to answer (below) |
| `finish_session(session_id)` | hands in a session. Grades every `pending` attempt, sets `is_first`, updates mastery, closes the session, and returns every result with its solution. **Allowed after the deadline.** |
| `get_hint(session_task_id, n)` | hint *n*, only after hints 1..n-1, only before the task is answered, never in `test` or `exam` mode; records `hints_used` |
| `add_session_task(session_id, after_position)` | "Daj inny przykład": a visible sibling on the same concept, then the same topic, not already in the session and not simulation-locked |
| `consume_ai_question()` | atomically adds one to today's count if it's under the plan's limit; returns what's left, or `EX429` |

The **internal helpers** are in `private`, with no grant to `anon` or `authenticated`: `set_updated_at`, `handle_new_user`, `grade_closed`, `assign_first_attempt`, `apply_attempt_to_mastery`, `rebuild_mastery`, `task_locked_by_simulation`, `check_rate_limit`.

**`submit_attempt`, in order:**

1. It checks that the session task is the caller's (`EX403`), the session is `in_progress` (`EX410`), and that for a simulation `now() < deadline` (`EX410`).
2. It refuses a task that's in another session's simulation in progress (`EX409`), and refuses when the rate limit is reached (`EX429`).
3. It checks the input sizes (`EX413`) and the answer's shape for the task type (`EX422`).
4. It inserts the attempt **before** anything is read from `task_solutions`.
5. It then depends on the session's mode:
   - **`learning`:** a closed or numeric answer is graded now. A wrong first try returns `{ correct: false, retry: true }` and nothing more. On a right answer or the second try, it sets `revealed_at` and returns the result with the key, criteria, CKE solution and Examax's steps. Try 1 is the attempt that can be `is_first`.
   - **`test` and `exam`:** the attempt is stored as `pending`, and a new answer to the same task marks the previous one `superseded`. It returns `{ saved: true }`. Nothing is graded or revealed until `finish_session`.
   - **`open_short` and `open_long`:** stored as `awaiting_marking`. The solution and criteria come back once the answer is final (learning: at once; test and exam: at hand-in). The points come when marking runs.
6. It updates mastery in the same transaction for whatever it graded and marked `is_first`.

---

## 6. Honest attempts: simulations, first attempts, limits

**A simulation locks its paper's tasks.** While a student has a simulation that is `in_progress` with `now() < deadline`, `start_session`, `add_session_task`, `get_hint` and `submit_attempt` refuse those tasks in any of that student's other sessions (`EX409`). A practice tab can't be used to look up an answer during a sitting. Once the deadline passes, the sitting can only be handed in, so the lock ends with the deadline even if `finish_session` hasn't run. `finish_session` is always allowed, before or after the deadline. `submit_attempt` after the deadline is refused (`EX410`). Tests cover both.

**Only the first attempt per task counts.** Mastery and readiness count one attempt per student and task:

- **Learning mode:** try 1.
- **Test and exam:** the handed-in answer, assigned in `finish_session`.

The rule, stated exactly: `is_first` goes to the **first attempt to become final for that (user, task)**. In learning mode that's try 1 when it's graded. In test or exam mode it's the non-superseded answer at hand-in. Open answers become final when submitted in learning mode, or at hand-in otherwise, and count when marked. Whichever happens first wins.

`private.assign_first_attempt()` sets the flag under the unique partial index on `(user_id, task_id) where is_first`, so two sessions finishing at once can't both claim it: the loser's `unique_violation` is caught and its flag stays false. Retries and later repeats are still stored in `attempts`, but they never change mastery. When `getQuestion()` is moved onto the database, the app's readiness score uses the same rule, so the two agree. Tests cover try 2, a repeat in a later session, and two sessions finishing together.

**Rate limit.** `submit_attempt` allows at most **30 submissions per user per rolling minute**. It counts `attempts where user_id = … and created_at > now() - interval '1 minute'` on the `(user_id, created_at desc)` index, and refuses with `EX429` beyond that. A test submits 31.

---

## 7. Storage and the figure route

| Bucket | Public flag | Holds | Read | Write |
| --- | --- | --- | --- | --- |
| `task-assets` | **private** | WebP figures cropped from the PDFs, lossless, at ≥ 3× display width | `anon` and `authenticated` select on `storage.objects` where `bucket_id = 'task-assets'` and either a `task_assets` row with that `storage_path` belongs to a task **and** paper that are both published, or a `task_group_assets` row with that `storage_path` belongs to a visible group (one policy, both owners) | service role only |
| `user-uploads` | private | the student's own files | own folder: `(storage.foldername(name))[1] = (select auth.uid())::text` | the same check on insert, update and delete; update also needs select, so upsert works |

A "public" bucket serves every object at its public URL without any policy, which would show draft figures. So `task-assets` is private.

**Figures reach the page through a same-origin route, and the CSP is unchanged.** It's built with the CKE pilot and documented now:

- **Path:** `GET /api/figures/<asset id>`.
- **Input:** the id must be a uuid (strict regex), or the response is a 404. No path or name ever comes from the client; the route looks the storage path up itself.
- **Access:** the route uses the publishable key, so `anon` RLS applies. The row must be readable, which means its task and paper are both published, and the download goes through the storage policy above. RLS checks it twice.
- **Success:** the WebP bytes, with `Content-Type: image/webp`, `Cache-Control: public, max-age=3600, s-maxage=86400` and `X-Content-Type-Options: nosniff`.
- **Unknown or unpublished:** `404` with `Cache-Control: no-store`.
- **Freshness:** storage paths are content-hashed, so a replaced figure has a new path and a new response, and a stale cache can't serve it.

CKE PDFs aren't stored; they stay links to cke.gov.pl.

---

## 8. C. Product features (documented only)

None of these are created in this round. Each comes with the feature that uses it, under the same conventions: owner `user_id`, own-rows RLS with `(select auth.uid())`, an FK index on every reference, explicit grants.

- **roadmap_nodes:** `exam_id`, `topic_id`, `parent_id`, `sort_order`, `kind`.
- **user_node_progress:** `user_id`, `exam_profile_id`, `node_id`, `percent`, `familiar`, `lesson_done`, `removed`, `added`, `priority`. These are the app's `TopicPrefs`.
- **simulation_runs:** 1:1 with a simulation session: `score`, `max_points`, `passed`, `report jsonb`, `notes jsonb`.
- **agents:** `user_id`, `name`, `face_shape`, `face_color`, `purpose`, `tone`, `permissions text[]` from `explain_steps`, `check_solutions`, `create_trainings`, `pick_cke_tasks`, `keep_repetitions`, `change_roadmap`.
- **routines:** `agent_id`, `user_id`, `type`, `schedule`, `subject_id`, `minutes`, `enabled`, `next_run_at`, `last_run_at`.
- **conversations**, **messages:** assistant messages are written by the server only.
- **materials:** files in `user-uploads`.
- **memory_entries:** `category`, `text`, `source`, `key`, `deleted_at` (soft delete, for "Przywróć usunięte").
- **plan_change_proposals:** `action jsonb`, `status` (pending, accepted, rejected), `decided_at`, so "changes need consent" is a real record.
- **Billing:** out of scope; `user_plans` is the only plan record.

---

## 9. Grading: SQL and the app's `grade()`

`grade()` in `lib/dashboard/bank/index.ts` is lenient about input: it reads "1,5", "−3", "3/4" and "12 cm" (`parseNumber`), and compares text loosely. Postgres doesn't get a second copy of that parser.

1. **One parser, in TypeScript.** The app turns what the student typed into the normalised `answer` jsonb before calling `submit_attempt`, for example `{"values":[1.5]}`. The parser moves from `bank/index.ts` into a shared module used by the client and the server action. The raw text goes along as `answer_raw`.
2. **SQL only compares.** `private.grade_closed` compares letters and booleans exactly, numbers with `grade()`'s tolerance (`|a − b| < 1e-6 + |b|·1e-4`), and unordered lists as multisets. A crafted `answer` gains nothing: the comparison is against the locked key, on the server.
3. **Tests keep them in step.** A shared fixture file of cases is run against the TypeScript normaliser and, through pgTAP, against `grade_closed`.
4. **Open answers are recorded, not guessed.** They're stored as `awaiting_marking` with `points` null. A server-side marker (the AI against CKE's `criteria`, through the service role) writes the points with `marked_by = 'ai'`, then updates mastery. The app's keyword stems are a preview placeholder and don't go into the database.

---

## 10. How the CKE pilot fits

| Pilot need | Where it lives |
| --- | --- |
| PDF page and crop regions, tasks spanning pages | `tasks.source_page`, `tasks.source_regions`, `task_groups.source_regions` |
| Side-by-side review | `tasks.status`. The import writes `draft`. The user reviews and sets `needs_changes` (with a note) or `reviewed`, then publishes. |
| Facility → difficulty | `tasks.facility`, and the generated `tasks.difficulty`. No figure from CKE means null; no AI guesses. |
| Shared intro | `task_groups` + `tasks.group_id` |
| Source chip "Matura 2025 · maj · poziom podstawowy · zad. 7" → `pdf_url#page=N` | Derived from existing columns: exam and level (`exams`), year (`papers`), month (`papers.held_on`), number (`tasks.number`), link (`papers.pdf_url` + `tasks.source_page`). E8: "Egzamin ósmoklasisty 2025 · maj · zad. 7". |
| No key, hints or solution before submitting | `task_solutions` and `task_explanations` are locked; `get_hint` and `submit_attempt` are the only readers |
| Figures | `task_assets`, the private bucket, and the figure route in [section 7](#7-storage-and-the-figure-route) |

**The review and publish tool never ships in the production build.** The decision:

- **Location.** A dev-only route whose page files use a `.dev.tsx` extension, for example `app/dashboard/review/page.dev.tsx`.
- **Config.** `next.config.ts` adds `dev.tsx` and `dev.ts` to `pageExtensions` **only when `NODE_ENV === "development"`**. A production build doesn't recognise those files as routes, so the route doesn't exist there. This is a `next.config.ts` change outside the CSP and headers, and it's made only after the director's OK.
- **Server module.** The tool's server module (`lib/cke/review.server.ts`, `import "server-only"`) uses the secret key and throws unless `NODE_ENV === "development"`. Nothing a student uses imports it.
- **Proof.** After `pnpm build`, grep `.next/` for the review route and the module name, and show that both are absent.
- **Fallback, if the `pageExtensions` change isn't wanted:** a local-only script (`pnpm cke:review`) that renders the side-by-side pages as static HTML on the developer's machine.

The tool is built with the CKE pilot, not in this round.

---

## 11. Environments: auth stays on production

**The auth flow's environment is off limits, like its code.** Nothing in this work changes which Supabase project the login, sign-up, callback and account pages talk to. Localhost, Vercel Preview and Production all stay on the **production** project for auth, through the unchanged `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `SUPABASE_SECRET_KEY`.

| Environment | Auth (login, sign-up, callback, account) | The dev project `examax-dev` |
| --- | --- | --- |
| localhost (`next dev`) | production, unchanged | not reached by the app |
| Vercel Preview | production, unchanged | not reached |
| Vercel Production | production, unchanged | not reached |
| developer tooling | — | the `supabase-dev` MCP server (scoped to `nslmrkruladzrcdwjvyp`): migrations, pgTAP tests, advisors, type generation; and the local Docker stack (`supabase start`) |

Rules:

- **No Supabase variable goes into `.env.local`, `.env.development.local` or Vercel** for the dev project. On 2026-11-07, pointing localhost at `examax-dev` through `.env.development.local` broke Google and Microsoft sign-in on localhost, because the dev project has no OAuth providers. That change was reverted. The Vercel Preview plan (pointing previews at the dev project) is cancelled until the user decides again.
- **The dev project is reached only through tooling:** the scoped MCP server and the local stack. If server-only app code ever needs it, it reads **separate variable names** (for example `EXAMAX_DEV_SUPABASE_URL`), never the `NEXT_PUBLIC_SUPABASE_*` names the auth flow uses. That needs a plan approved first.
- **Student data and auth must live in one project.** RLS reads `auth.uid()` from the project's own JWT, so a session signed in on production can't act on the dev project's tables. The app's student-facing database calls (`lib/db/`) can only work against the project that signed the student in. In practice that's production, once these migrations are applied there. Until then, the dev project is for proving the schema with tests, not for signing in through the app.
- **`supabase/config.toml`'s `[auth]` settings** (site URL and redirect URLs `localhost:3000`) configure only the local Docker stack's Auth. The app never reads them.

---

## 12. Tooling, migrations, tests, types

- **Skills:** `.claude/skills/supabase` and `supabase-postgres-best-practices`, already installed.
- **CLI:** `supabase` as a devDependency pinned to an exact version. `supabase init` creates `supabase/config.toml` and leaves `supabase/templates/` alone. CLI v3 targets the local stack by default and asks before changing a hosted project.
- **Migrations** in `supabase/migrations/`, named by `supabase migration new`:
  1. `conventions`: the `private` schema, revoked default table, sequence and function privileges, `set_updated_at`, enums.
  2. `content`: section A, with grants and RLS.
  3. `learning_core`: section B, the sign-up trigger, `signup_failures`, `ensure_profile`.
  4. `storage`: the buckets and `storage.objects` policies.
  5. `functions`: sections 5 and 6.
  6. `backfill_profiles`: idempotent; for production later.
  7. `rpc_wrappers`: moves the seven RPC bodies to `private` and puts security invoker wrappers in `public` ([section 5](#5-server-side-functions)).
  8. `task_group_assets`: figures owned by a shared introduction, and the `task-assets` read policy for both owners ([section 3](#3-a-curriculum-and-content)).

  The files are named after the version the dev project records when a migration is applied, so the repo and the database share one history.
- **Seed:** `supabase/seed.sql`, generated by `scripts/db/seed-curriculum.ts`. Reference data only, no CKE tasks.
- **Known gap:** the seed generator imports `lib/dashboard/curriculum`, which isn't in git until the dashboard is committed at launch, so a clean checkout fails `tsc` on `scripts/db/seed-curriculum.mts` until then.
- **Applying:** first to the **local stack** (`supabase start`, Docker), then to the hosted dev project once it exists, through an MCP server scoped to it. Before any hosted write, `get_project` confirms the ref and name, and that it isn't `eijggddzbwjtmpifoalj`. The repo's `.mcp.json` `supabase` server is production-scoped and is never used.
- **Advisors:** `supabase db advisors` locally, then `get_advisors` (security and performance) on the hosted dev project. Every finding is fixed in a new migration.
- **Tests:** pgTAP files in `supabase/tests/database/`, each in a rolled-back transaction, run with `supabase test db`. They prove that:
  - `anon` reads a published task but not its solution, and not a task of an unpublished paper;
  - `anon` can't call any RPC;
  - a user can't read another user's attempts, sessions or mastery;
  - `submit_attempt` records the attempt before returning the solution;
  - learning mode reveals nothing on a wrong first try;
  - a simulation locks its paper's tasks elsewhere, `submit_attempt` after the deadline fails, and `finish_session` after the deadline works;
  - only the first attempt per task counts for mastery;
  - the 31st submission in a minute fails;
  - an authenticated user can't insert, update or delete `user_plans`;
  - a failing profile insert doesn't block a new `auth.users` row and is logged;
  - the backfill run twice changes nothing;
  - the size limits hold;
  - `consume_ai_question` stops at the plan's limit.
- **Types:** `lib/supabase/database.types.ts`, the only new file in `lib/supabase/`. Generated from the local stack first, and regenerated from the hosted dev project once it exists.
- **Typed helpers:** new files `lib/db/browser.ts`, `lib/db/server.ts` and `lib/db/action.ts`. They use the current `@supabase/ssr` pattern (cookies `getAll`/`setAll`, plus the cache headers `setAll` passes), authorise with `getClaims()`, and import `supabaseEnv()` and `sessionCookieOptions` without editing them. `lib/db/server.ts` calls `ensure_profile()` once per request when it first resolves a signed-in user. The auth clients in `lib/supabase/` stay untyped and untouched. The `getQuestion()` call sites aren't refactored.
- **Commits:** on `feature/supabase-foundation`, one per step, staging only that step's files by path. The branch isn't pushed or merged until the user says so.

---

## 13. Parental consent (not built)

**NOT BUILT. Pending the user's legal check.** No age column is added now.

In Poland the age of digital consent under the GDPR is **16**, and E8 students are often 14–15. If Examax relies on consent to process a younger student's data, a parent or guardian has to give it. A possible design:

- **Age band, not a birth date.** At sign-up the student declares "mam 16 lat lub więcej" or "mam mniej niż 16 lat". It's stored as `age_band text check in ('16_plus', 'under_16')`, with no birth date.
- **Parent contact.** For `under_16`, one parent email, stored only to ask for consent and deleted once consent is given or refused. Whether it's kept after consent, for withdrawal notices, is part of the legal check.
- **`consent_records` table:**
  - `user_id`;
  - `kind` (`parental`, `terms`, `privacy`);
  - `method` (email link, signed form, school agreement under Enterprise);
  - `version` of the text consented to;
  - `consented_at`, `withdrawn_at`.

  Insert-only for the server. The student can read it but not write it.
- **Blocked until consent:** anything that stores learning data or uses AI. That means attempts, the tutor, memory and uploads. The student sees a waiting screen with "Wyślij ponownie".
- **Withdrawal** sets `withdrawn_at` and deletes the account's learning data: attempts, sessions, mastery, uploads and memory. Under a school agreement it follows that agreement. What has to be kept, and for how long (for example invoices), is part of the legal check.
- **Schools:** under Enterprise, the school's data-processing agreement may be the legal basis instead of parental consent. To be confirmed in the same check.

---

## 14. Created now vs later

| Now | Documented only | Not in scope |
| --- | --- | --- |
| exams (4), subjects (3), syllabus_versions, topics, topic_exams | section C tables | CKE task import (the pilot, rewritten on this schema) |
| papers, task_groups, tasks, task_solutions, task_explanations, task_topics, task_assets | the figure route and review tool (built with the pilot) | parental consent (section 13) |
| profiles, user_plans, exam_profiles, training_sessions, session_tasks, attempts, user_topic_mastery, ai_usage_daily, private.signup_failures | app access to the dev project (cancelled, see §11) | billing, UI, `getQuestion()` refactor, production |
| the RPCs and helpers, both buckets, the curriculum seed, pgTAP tests, the backfill migration, `database.types.ts`, typed helpers | | |

---

## 15. Still open

1. **Hosted dev project.** It isn't created yet: Supabase refused a third free project on the account (limit 2 active free projects). The user decides how to free a slot or pay. Until then, work runs on the local stack only.
2. **Formuła 2015's last year.** CKE's page gives 2027 for most groups, 2028 for 4-year technikum graduates and 2029 for branżowa szkoła II stopnia graduates. The page also has a sentence ("Od 2028 r. wszystkie ww. grupy…") that reads as if it ends in 2027. The seed uses 2029, the latest year CKE names. Please confirm.
3. **Parental consent** (section 13): the legal check.
4. **The review tool's `next.config.ts` change** (`pageExtensions` in development only): it waits for the director's OK, and the local script is the fallback.
