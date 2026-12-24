# Examax database — schema

Status: approved on 2026-11-07 and built. The decisions are folded in below, and the questions still open are in [section 15](#15-still-open). Migrations follow this document. A change to the schema changes this document first.

Development runs on its own Supabase project (examax-dev); production is a separate one with the same schema. Every change is a migration in `supabase/migrations`, tried on development first.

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
- **Minors.** Students are often minors. No column exists "just in case". The student's email stays in `auth.users` and isn't copied. We keep the first name, plus an optional last name the student may add (the user, 9 Dec 2026: never required, never asked for in the onboarding, used only for simulation certificates, which aren't built yet). Still no age, no birth date, no school, phone or address. Consent is in [section 13](#13-parental-consent-not-built).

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

**The bank is locked against scraping** (2026-11-14). Nobody reads tasks directly: a task's content reaches a student only through `get_session_tasks`, for a task in one of their own sessions, and its key, help and transcript only through the reveal ([section 5](#5-server-side-functions)). A task a student may be given is one that is published **and** whose paper is published.

| Table | Who can select | Writes |
| --- | --- | --- |
| exams, subjects, syllabus_versions, topics, topic_exams, requirements | anon and authenticated, every row (reference data) | service role only |
| papers, paper_documents | authenticated, published papers only | service role only |
| tasks, task_groups, task_topics, task_assets, task_group_assets | **nobody** directly: no grant, no policy; out through the session RPCs | service role only |
| task_solutions, task_explanations, task_requirements, task_group_transcripts | **nobody**: no grant and no policy; out through the RPCs, after an attempt | service role only |

Only the secret key, used by the import scripts and the review tool on a developer's machine, writes content. CKE's content (tasks, groups, assets, transcripts, solutions, requirements) and Examax's own help (`task_explanations`) never share a table.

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
| source_kind | text not null default `exam` | `exam`, `probny`, `diagnostyczny`, `pokazowy`, `informator`, `zbior` |
| held_on | date | the sitting, as printed; null for material never sat |
| cke_code | text | e.g. "MMAP-P0-100-2505"; both symbols for a paper in two parts |
| minutes | smallint | |
| formula_sheet | boolean not null | |
| calculator | boolean not null | |
| points_total | smallint | |
| status | `task_status` not null default `draft` | |
| published_at | timestamptz | |

- **A real exam is complete:** a check requires `minutes`, `held_on` and `points_total` when `source_kind = 'exam'`. Informatory and zbiory have none of them.
- **Only a whole `exam` paper can be a simulation** (`start_session` refuses another kind with `EX422`, and an exam paper with a task still in review with `EX409 paper_incomplete`: a sitting is all of the paper's points in its real time). Any published paper can be practised from the paper. The attribution follows the kind: "Arkusz CKE", "Arkusz próbny CKE", "Arkusz diagnostyczny CKE", "Arkusz pokazowy CKE", "Informator CKE", "Zbiór zadań CKE", always with the symbol or year.
- Unique: a partial `(exam_id, subject_id, year, session, syllabus_version_id) where source_kind = 'exam'` — one real sitting per session; other material may repeat (two diagnostic sittings in 2022). The level is in the exam, and the syllabus version separates formuła 2015 from formuła 2023 papers.
- Indexes: one per foreign key, plus a partial `(subject_id, year) where status = 'published'`.
- Documents are in `paper_documents` (the old `pdf_url`, `marking_url` and `report_url` columns moved there). CKE PDFs stay links to cke.gov.pl and are never copied.
- Grants: `select` to authenticated only; RLS: published papers.

### paper_documents

A paper's documents on cke.gov.pl. One paper can have several: Matura polski PP has Arkusz 1 and Arkusz 2, each with its zasady; English has a transkrypcja and recordings. A zasady or sprawozdanie CKE shares between papers is the same URL on each.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| paper_id | uuid not null → papers, on delete cascade | |
| kind | text not null | `arkusz`, `zasady`, `sprawozdanie`, `wzory`, `transkrypcja`, `audio` |
| part | smallint check (≥ 1) | 1, 2 for a paper in parts; null otherwise |
| url | text not null check (`^https://cke\.gov\.pl/`) | |
| cke_code | text | the part's symbol |
| sort_order | smallint not null default 1 | |

Unique: `(paper_id, kind, part, url)` with nulls not distinct, which is also the `paper_id` index. A task's `source_regions` entries name their document (`"doc": "arkusz-1"`), so a task needs no part column. Grants: `select` to authenticated; RLS: its paper is published. The import writes it from `scripts/cke/catalog.ts`.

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
| facility | numeric(4,3) check (between 0 and 1) | CKE's łatwość, from the sprawozdanie; stored, sets nothing |
| difficulty | text **not null** default `medium`, check (`easy`, `medium`, `hard`) | effort, not łatwość (below); set by the trigger `tasks_set_difficulty` |
| source_page | smallint **not null** check (≥ 1) | the first PDF page |
| source_regions | jsonb **not null** | `[{ "page", "x", "y", "w", "h" }]` in PDF points; non-empty array |
| status | `task_status` not null default `draft` | |
| review_note | text | |
| reviewed_by | text | the reviewer's name, or `auto-check` for an automated approval; a human review is never overwritten |
| reviewed_at | timestamptz | |
| published_at | timestamptz | |
| checks | jsonb (object) | results of `pnpm cke:verify`, including the sprawozdanie page the facility came from |
| audit_reason | text | non-null puts the task on the user's audit list |
| duplicate_of | uuid → tasks, on delete set null, check (≠ id) | the canonical copy of a task CKE printed again |
| search_tsv | tsvector **generated always as** `to_tsvector('simple', private.immutable_unaccent(content_md))` stored | for `search_tasks` |

- Unique: `(paper_id, number)`, which is also the import's upsert key and the `paper_id` index. Indexes: `(group_id)`, `(duplicate_of)`, a partial `(paper_id) where status = 'published'`, and a GIN index on `search_tsv`.
- **Duplicates.** Every paper keeps its full task list, so a paper always opens complete. A task CKE reused points at its canonical copy (the earliest exam paper, else the earliest by date). Picking, search and "Daj inny przykład" use canonical tasks only (`duplicate_of is null`); a first attempt on any copy counts for the canonical task; the reveal lists the other sources ("Także: Informator CKE 2024, zad. 12"). A match needs the same normalised content and choices **and** the same key; a mismatch is not a duplicate.
- `private.immutable_unaccent(text)` wraps `unaccent` with its dictionary named, so it is immutable and may sit in a generated column.
- Checks: closed types have `choices`, and `source_regions` is a non-empty array.
- **Difficulty is effort** (migrations `20261115093024_effort_and_repeats`, `20261115093318_difficulty_basis_rule`). `easy`: almost no counting or calculating (a fact, reading a figure or table, one mental step, finding information in a text, a closed reading or listening item). `medium`: real effort (a written calculation or several steps, numeric, maths open tasks of 1–2 points, a short own explanation or interpretation, a transformation, a gap fill). `hard`: long text-based zadania (word problems to model, proofs, any maths open task of 3+ points, essays and notes, comparing texts for 2+ points, written texts). `private.default_difficulty(type, max_points, subject, content_md)` is the deterministic default, from the type, points, subject and stem markers ("Wykaż", "Udowodnij", calculation markup such as `\sqrt` or `^`, explanation verbs in Polish, the stem's length without its bold command). The trigger (`private.set_task_difficulty`, security definer since `20261115102529_difficulty_trigger_definer`, so the import's service_role can write tasks; no grant to any client role) sets the default on every insert and update unless `checks.difficulty_basis` holds the transcriber's one-line reason, in which case the written level stays; removing the reason brings the default back. The column default only lets an insert leave the level out.

**`answer_spec` must not leak the answer.** It describes only what the printed answer form shows the student: a box with a printed unit ("… cm"), two labelled boxes when the PDF prints two, the options per gap. If the PDF prints one blank line, `answer_spec` says one free answer, even if the key holds two numbers. The migration carries this rule as a comment on the column, and the review checks it against the crop.

**`task_type`**: `closed_single`, `closed_multi`, `true_false`, `match`, `numeric`, `open_short`, `open_long`. The first five are graded in SQL ([section 9](#9-grading-sql-and-the-apps-grade)); the open types are recorded and marked later. A task that fits none gets a new type with its own grading. The task isn't bent to fit.

*Later:* numeric/interval multi-gap tasks with per-gap points (e.g. 2025 PP zad. 11, 30) are `open_short` until grading supports per-gap partial points. Their `criteria` still carry CKE's one-point-per-gap scheme exactly.

**`task_status`**: `draft` → `needs_changes` ⇄ `draft` → `reviewed` → `published`. For the pilot paper, **the user** did the side-by-side check. From B3 on, `pnpm cke:verify` checks every task automatically: a task that passes becomes `published` with `reviewed_by = 'auto-check'`; anything that fails or is uncertain stays `draft` with an `audit_reason`, and only that short list goes to the user. A review the user made is never overwritten.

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
| mistakes | text[] not null default '{}' | open tasks: shown as "Częsty błąd" |
| option_mistakes | jsonb (object) not null default `{}` | closed tasks: one line per wrong option, `{"B": "…"}`; only the chosen option's line is shown (2026-11-26) |
| explanation_md | text | |
| why_md | text | why the answer is right |
| next_time_md | text check (≤ 200 chars) | one line for next time |
| tutor_notes | jsonb (object) | `{key_idea, prerequisites: [topic keys], ask_first: [questions]}`, so the AI tutor guides from these and doesn't improvise |
| written_by | text not null default `examax` | |
| status | `task_status` not null default `draft` | reviewed with the task |

Locked like `task_solutions`. Hints come out one at a time through `get_hint`; the steps, mistakes, option_mistakes, why and next-time lines come with the reveal. `tutor_notes` never goes to the student; it is for the tutor's server route.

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
| kind | text not null default `figure` | `figure` or `audio` |
| storage_path | text unique not null | **content-hashed**: `<paper slug>/<task number>-<position>-<sha256 first 12 hex>.(webp\|svg\|mp3)`; `.mp3` exactly when `kind = 'audio'` |
| alt | text not null | Polish |
| width, height | smallint | required for a figure; null for audio |

Unique: `(task_id, position)`. Index: `(task_id)`. Figures are in the `task-assets` bucket, recordings in `task-audio`. Replacing a figure writes a new object under a new hash and updates the row, so a cached copy of the old one can never be served as the new one.

### task_group_assets

The figures of a shared introduction, such as a graph that tasks 12.1–12.3 all refer to. Shared figures are common in CKE papers (maths groups, Polish and English source texts), so a group owns its figures once instead of each task carrying a copy.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | the figure route's id |
| group_id | uuid not null → task_groups, on delete cascade | |
| position | smallint not null | `asset:<position>` in the group's `intro_md` |
| kind | text not null default `figure` | `figure` or `audio` (a listening group's recording) |
| storage_path | text unique not null | **content-hashed**: `<paper slug>/group-<label>-<position>-<sha256 first 12 hex>.(webp\|svg\|mp3)` |
| alt | text not null | Polish |
| width, height | smallint | required for a figure; null for audio |

Unique: `(group_id, position)`, which is also the `group_id` index. Out only through `get_session_tasks`, with its group. Service role only for writes.

### task_group_transcripts (locked)

CKE's transkrypcja nagrań for a listening group. It can't sit on `task_groups`, whose intro is served before answering.

| Column | Type | Notes |
| --- | --- | --- |
| group_id | uuid pk → task_groups, on delete cascade | |
| transcript_md | text not null | verbatim |

No grant and no policy. Revealed with the results only (`transcript_md` in the reveal).

### requirements

CKE's wymagania egzaminacyjne, verbatim from the zasady oceniania: the general requirement ("I.") and the specific ones under it ("I.2)"). Reference data, not our topic tree.

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| syllabus_version_id | uuid not null → syllabus_versions | |
| subject_id | uuid not null → subjects | |
| parent_id | uuid → requirements | the general requirement; null for one |
| code | text not null | as printed |
| description | text not null | verbatim |
| sort_order | int not null default 0 | |

Unique: `(syllabus_version_id, subject_id, code)`, also the syllabus index. Indexes: `(subject_id)`, `(parent_id)`. Readable by everyone, like topics.

### task_requirements (locked)

| Column | Type | Notes |
| --- | --- | --- |
| task_id | uuid → tasks, on delete cascade | pk part |
| requirement_id | uuid → requirements | pk part |

Index: `(requirement_id)`. No grant; out through `get_session_tasks` (`requirements`).

---

## 4. B. Learning core

Each table here holds one student's data, readable by its owner only (`(select auth.uid()) = user_id`). Rows the server must vouch for are written only by functions: attempts, mastery, usage and the plan.

### profiles

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk → auth.users, on delete cascade | |
| first_name | text check (char_length ≤ 40) | null until onboarding |
| last_name | text, check `char_length(btrim(last_name)) ≤ 60` | Optional (E9b, 9 Dec 2026, `20261209120000_profiles_last_name`): only if the student adds it in Settings › Ogólne; an emptied field is stored as null. Used only for simulation certificates (§1 "Minors"). |
| onboarding_state | text not null default `pending` check in (`pending`, `done`, `skipped`) | |
| active_exam_profile_id | uuid → exam_profiles, on delete set null | |
| onboarding_draft | jsonb, check: an object of at most 4 KB (`pg_column_size ≤ 4096`) | E4 account state 3 (2 Dec 2026): `{ step, answers }` of an onboarding left mid-way, so it resumes there. No name or e-mail in it. Cleared by a `before update` trigger whenever `onboarding_state` isn't `pending`. The app validates it strictly (known step names and answer keys) and the finish write validates every answer again. |

- Grants: `select` to authenticated, plus `update (first_name, last_name, onboarding_state, active_exam_profile_id, avatar_path, onboarding_draft)` as column grants (`avatar_path` from 20261121185328, `onboarding_draft` from 20261202100000, `last_name` from 20261209120000). There's no insert grant (the trigger and `ensure_profile` insert) and no delete grant (deleting the auth user cascades).
- RLS: select and update own row, with `using` and `with check`. `active_exam_profile_id` must point at one of the user's own exam profiles, which a trigger checks.
- Index: `(active_exam_profile_id)`.
- Trigger `profiles_clear_onboarding_draft` (`before update`, `private.clear_onboarding_draft()`, `search_path = ''`): sets `onboarding_draft` to null when `onboarding_state` isn't `pending`, so a finished or skipped onboarding never keeps one, whatever the update set.

**Creating the profile never blocks sign-up.**

1. `private.handle_new_user()` is an `after insert` trigger on `auth.users`: `security definer` with `search_path = ''`. It inserts the `profiles` row and the `user_plans` row, both `on conflict do nothing`, inside a `begin … exception when others` block. A failure is written to `private.signup_failures` (`id`, `user_id`, `error text`, `created_at`, and no other personal data). It then raises a `WARNING`, and the sign-up goes through. It never reads `raw_user_meta_data`, which the user can edit.
2. `public.ensure_profile()` (a security invoker wrapper over the security definer body `private.ensure_profile()`, [section 5](#5-server-side-functions)) is granted to authenticated and works for the caller's own `auth.uid()` only. It does the same two inserts `on conflict do nothing` and returns the profile. The dashboard's server helper (`lib/db/server.ts`) calls it the first time it resolves a signed-in user in a request, so a profile the trigger failed to make is created on first use. The login, callback and auth files aren't changed.
3. **Production backfill:** a separate migration, `…_backfill_profiles.sql`, runs `insert into profiles (id) select id from auth.users on conflict do nothing`, and the same for `user_plans`. It's idempotent and safe to re-run, and a test runs it twice and checks that nothing changes.

### user_plans

| Column | Type | Notes |
| --- | --- | --- |
| user_id | uuid pk → profiles, on delete cascade | |
| plan | `plan_tier` not null default `free` | `free`, `pro`, `max` |
| source | text | what set it: `default`, `stripe`, `dev` (the dev panel's plan switch, development only; refused on an account with a billing subscription). A billing subscription wins over a row that disagrees: `/me` corrects it (PAY4) |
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
| profile_removed_at | timestamptz | set by a trigger when the exam profile is deleted (20 Dec); read only for the student |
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
| added | boolean not null default false | Set by `add_session_task` ("Daj inny przykład"): always counts toward questions per day, in a review too ([section 6](#6-honest-attempts-simulations-first-attempts-limits)). |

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
- **The deliberate exception (decided 21 Nov, director, P3).** Per-user figures are derived, never stored, with this one exception: a maintained aggregate, written only by `apply_attempt_to_mastery` and rebuildable at any time. `pick_tasks` ranks the weakest topics from it on every start, so recomputing it from `attempts` each time would cost more than it saves. A rebuild sets `examax.rebuilding_mastery`, so it writes no activity lines (§4b).
- The SQL formula is a port of `statsFor` in `lib/dashboard/engine.ts`, and a shared fixture tests both.

### ai_usage_daily

| Column | Type | Notes |
| --- | --- | --- |
| user_id | uuid → profiles, on delete cascade | pk part |
| day | date | pk part; the day in Europe/Warsaw |
| sessions_used | smallint not null default 0 | study sessions with Korepetytor AI (renamed from `questions_used`, 2026-11-21) |
| tokens_used | integer not null default 0 | the tutor route's real token usage that day; summed for the monthly budget and, across students, the global daily ceiling ([§4c](#4c-ai-plan-settings-2026-11-29)) |
| stops_undone | smallint not null default 0 | messages the student stopped before the first word and got back, at most ten a day (S3) |

Grants: `select` to authenticated only. RLS: own rows. `sessions_used` goes up only through `consume_ai_session()` ([§4a](#4a-user-data-2026-11-21)).

### saved_tasks

| Column | Type | Notes |
| --- | --- | --- |
| user_id | uuid → profiles, on delete cascade | pk part |
| task_id | uuid → tasks, on delete cascade | pk part |
| note | text check (≤ 500 chars) | |
| created_at, updated_at | timestamptz | |

- Grants: `select`, `insert`, `delete` and `update (note)` to authenticated.
- RLS: own rows. Insert only for a task the student had in one of their sessions (checked in the policy).
- Indexes: `(user_id, created_at desc)`, `(task_id)`.

### private.rate_events

`user_id`, `action`, `created_at` (the minute it stands for), `hits`: one row per student, action and minute, unique on the three (since `action_limits`, SEC2; before it, one row per call). Written only by `private.check_action_rate`. No grant; RLS on with no policy. A minute's first call prunes the student's rows of that action older than an hour.

### private.signup_failures

| Column | Type | Notes |
| --- | --- | --- |
| id | uuid pk | |
| user_id | uuid | no FK, so logging can't fail |
| error | text not null | |
| created_at | timestamptz not null default now() | |

It's in `private`, has no grant to `anon` or `authenticated`, and has RLS on with no policies. It's read by the developer with the secret key.


---

## 4a. User data (2026-11-21)

Migration `20261121005829_user_data`, from `docs/backend/proposed-tables.sql` (§1, §4, §6, §7, §8, §10, §11) plus billing. Every table: RLS on, own rows with `(select auth.uid())`, no `anon` grant, an index on every FK; writes that enforce a cap go through definer bodies in `private`. Tests: `supabase/tests/database/user_data.test.sql`.

**The numbers** live in one server copy of `PLAN_LIMITS`, `private.ai_limits(plan)` (memory items: Max only since E1, §4b). **Since 29 Nov the session, message, context and token numbers come from `private.plan_settings` ([§4c](#4c-ai-plan-settings-2026-11-29)); this table is kept as history:**

| Plan | Sessions / day | Sessions / week | Context budget | Chats kept | Memory items | Custom tutors | Tokens / day |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Free | 3 | — | 1 600 | 20 | 0 | 1 | 20 000 |
| Pro | 10 | 40 | 8 000 | 200 | 0 | 5 | 150 000 |
| Max | 30 | 120 | 24 000 | 1 000 | 200 | 20 | 500 000 |

| Table | What | Student can | Written by |
| --- | --- | --- | --- |
| `user_settings` | every Settings field, 1:1 with profiles; `notifications` jsonb ≤ 4 KB | select, update (columns) | a trigger on `profiles` insert (`private.create_user_settings`, never blocks; failures go to `signup_failures`); existing profiles backfilled |
| `practice_templates` | saved trainings; gone with their exam profile (on delete cascade, 20 Dec) | select, insert, update (title, mode, filters, exam profile, subject, runs, planned_at, planned_repeat), delete | the student; ≤ 50 each (`EX422 template_limit`, trigger). "Zaplanuj": `planned_at` and `planned_repeat` (daily, weekdays, weekly) are Pro and Max for a new value (`EX403 planning_not_in_plan`), at most a year ahead (`EX422 invalid_planned_at`); clearing them is open to every plan |
| `training_shares` | a shared training behind `/t/<code>` (`20261223230000_training_shares`): `code` (13 random symbols, 65 bits), `owner_id`, `settings` jsonb ≤ 4 KB, `used_at`. Settings only: no name, answers or tasks. Gone with the account; unused codes stop opening after 30 days | nothing | the app's server only, through the three functions below (§4c); once used, a code's settings never change |
| `tutor_agents` | custom tutors; `permissions` ⊂ explain, check, test, pick, plan, review | select, update, delete | `create_tutor_agent()` only |
| `ai_chats` | one study session each, gone with its exam profile (on delete cascade, 20 Dec); `title`, `exam_profile_id` and `context_session_task_id` are set by the tutor route at creation: `context_budget` (the plan's, set on insert), `context_used`, ≤ 200 messages (counted on insert since E1), `purpose` ('builder' or null, E1), `summary` (the running summary of the turns older than the plan's history window, ≤ 1 200 chars) and `summary_upto` (how many first messages it covers) (E6) | select, update (title), delete | the server (service role, B3; `summary` only the server) |
| `ai_messages` | `content` ≤ 8 000 chars, `tokens_est` (real usage for a reply), `attachments` (references with labels, never content) | select, update (feedback, reported) | the server, `action_state` included (19 Dec) |
| `tutor_memory` | Pamięć AI: `text` ≤ 280 chars, `section`; since E6 `source` ('user' the student's own, 'auto' Examax's note after trainings, 'tutor' the tutor's `save_memory`) and `key` (≤ 120 chars; unique per student for 'auto') | select, delete | `put_memory()` (the app's sync, E6), `add_memory()` (student), `private.save_memory()` (server, the tutor's tool); Max only (Free 0, Pro 0, Max 200) |
| `activity_events` | the activity log | select | RPCs, triggers, service role; kept 180 days |
| `billing_customers` | `user_id` pk → auth.users, `stripe_customer_id` unique | select | service role (webhook) |
| `subscriptions` | Stripe subscription id pk, status, price, plan (pro/max), period, `current_period_end`, `cancel_at_period_end`, `next_plan` + `next_period` (a change Stripe has scheduled for the period's end; null otherwise) | select | service role (webhook) |
| `stripe_events` | Stripe event id pk, type, received_at: webhook idempotency | nothing | service role |

**Caps on the AI's storage**, enforced in triggers:

- **Chats kept per student.** Inserting a chat past the plan's number deletes the oldest, with its messages (`private.ai_chat_insert`).
- **Messages.** A message to a chat that isn't the same student's is `EX403`. Past 200 messages it is `EX422 chat_full`. The message whose tokens reach `context_budget` closes the session (`session_closed_at`), and later ones are `EX410 session_closed` (`private.ai_message_insert`).
- **Memory** is capped per plan, as above; the student lists and deletes their own items.

**Pruning.** `activity_events` older than 180 days are deleted on each insert for that student (`private.prune_activity_events`). pg_cron is available on dev but not enabled, so it isn't used.

**What changed from the proposal:**

- `user_settings`: `notifications` is capped at 4 KB, up from 2 KB. There is no student insert; a trigger creates the row.
- `practice_templates`: the 50 cap was added. The `training_sessions.template_id` link came with `user_backend`; the planned trainings' reminder reads it to skip one already started that day.
- `tutor_agents`: inserted through `create_tutor_agent()` with the plan's cap.
- `ai_chats`:
  - `context_budget` is not null, filled from the plan.
  - `message_count` was added.
  - The index is `(user_id, created_at)`, which is what the keep-N trigger reads.
  - The student can't insert.
- `ai_messages`: `content` is capped at 8 000 characters, down from 20 000.
- `ai_usage_weekly`: `created_at` and `updated_at` were added. `ai_usage_daily` gains `tokens_used`.
- `tutor_memory`:
  - `text` is capped at 280 characters, down from 500.
  - Hard delete replaces `deleted_at`.
  - Inserts go through `add_memory` / `save_memory` with the cap.
- `activity_events`: `routine_run` was dropped from `kind`, since routines aren't built.
- Not created here: `user_topic_prefs` and the `training_sessions` / `session_tasks` columns (§2, §3), and simulation notes and marks (all added in §4b, E1); routines, share codes, scratchpad pages and oral prompts.
- Removed: `consume_ai_question()` and `private.ai_daily_limit()`.
- `lib/supabase/database.types.ts` is shared with auth and isn't regenerated. The new tables' types are in `lib/dashboard/data/db.types.ts`.

---

## 4b. The per-user backend's gaps (E1, 2026-11-21)

Migration `20261121185328_user_backend` , from the E0 inventory (DATA-CONTRACT §9.1.1) and the director's decisions of 21 Nov (production-rollout.md lists them; the user can still reverse any before Main). Tests: `supabase/tests/database/e1.test.sql`.

**Decided 21 Nov (director):** Pamięć AI is Max only (Free 0, Pro 0, Max 200; the tutor's `save_memory` tool only on Max). P1 (changed in E6, 13 Dec, §4c): automatic notes are stored too, as `tutor_memory` rows with `source = 'auto'`, one per `key`; `user_settings.memory_dismissed` keeps the removed ones from coming back. P2: `ai_usage_weekly` dropped. P3: `user_topic_mastery` is the one maintained aggregate (§4). P4: pen marks in `session_tasks.marks`. P5: `ai_chats.message_count` dropped. P6: `user_settings.notifications_seen_at`. P7: `saved_tasks` parked as it is. P8: `training_sessions.title` only for a custom name. P9: the AI assist flags live in `training_sessions.filters`.

| Change | What | Student can | Written by |
| --- | --- | --- | --- |
| `profiles.avatar_path` | `<user id>/<file>`, only in one's own folder | update | the student |
| storage bucket `avatars` | private, 1 MB, png/jpeg/webp; a folder per user id | select in their own folder | the photo route with the service role, after it has checked the session, the size and the image's first bytes (SEC2); a new photo removes every other file in the folder |
| `exam_profiles.extended_subject` | math / polish / english, only on a Matura extended profile (D2) | insert, update | the student |
| `user_settings.memory_dismissed`, `notifications_seen_at` | ≤ 100 auto-memory keys; one "seen up to" time | update | the student |
| `user_topic_prefs` | per exam profile and topic: `familiar`, `lesson_done`, `removed`, `added`, `priority` (0–999) | select | `set_topic_prefs()` only |
| `training_sessions.title`, `origin`, `reason`, `current_position`, `elapsed_ms`, `template_id` | the practice's own fields; `origin` ∈ the app's eight; `template_id` only one's own template (composite FK, set null on delete) | update (these columns) | the student |
| `session_tasks.draft_text`, `marks` | an open answer's draft (≤ 20 000 chars); a sitting's pen strokes (jsonb ≤ 64 KB) | update (these columns) | the student |
| `simulation_notes` | notes on a task of one's own sitting, ≤ 2 000 chars, ≤ 20 per task | select, insert (own sitting only), delete | the student |
| `attempts.marked_by` | gains `'self'` | — | `self_mark()` |
| `ai_chats.purpose` | `'builder'` for the Nowy trening chat | — | the server |
| removed | `ai_usage_weekly`, `ai_chats.message_count`, `tutor_memory.source` / `key` and their index (`source` / `key` came back in E6, §4c) | | |

**Activity writers** (definer triggers and RPCs; titles worded as `lib/dashboard/store.ts` words them):

- `training_sessions` insert, not a sitting: "Rozpoczęto trening: …", the custom title or the derived one ("Matematyka · wszystkie tematy" / one topic / "3 tematy", `private.session_title`).
- `training_sessions` status in_progress → completed / ended: "Ukończono trening: …", or "Ukończono / Przerwano symulację: <paper name>" (`private.paper_name`, as `paperName`), with "points/max pkt · %" (`private.session_score`, the graded points of each task's latest answer).
- `user_topic_mastery` answered / correct: "<topic>: <before> → <after>" when the status changes (`private.topic_status`, a port of `judge()` with "znam" from the active profile's prefs). Not during `rebuild_mastery`.
- `user_plans.plan`: "Plan: Pro". `profiles.onboarding_state` → done: "Utworzono plan nauki". An exam profile after the first: "Dodano profil egzaminu". `set_topic_prefs`: one `roadmap_change` line.

**Settings defaults aligned with the app (22 Nov, `20261122093530_settings_defaults`, director):** `ai_auto_practice` defaults to true and `reminders_time` to 18:00, as the dashboard's own defaults. `reminders_email` stays false (opt-in; students are often minors), and the app's default follows it. Existing rows are not backfilled.

**The newest two simulations (25 Nov, `20261125120000_newest_simulations`, the user's call):** per exam code (`e8`, `mp`, `mr`) and subject, only the two newest complete main-session exam papers (by `held_on`, then year, then slug) are simulations; a June or resit paper never counts (`20261125140000_simulations_main_session`). `private.simulation_paper_ids()` holds the rule; `list_papers` and `start_session` both read it, so a newer import replaces the oldest by itself. **Per level (26 Nov, `20261126120000_simulations_per_level`, the user):** `e8` and `mp` keep two, `mr` only the newest one (15 in all). Older papers stay published: listed, practised whole or task by task, and their past sittings keep their reports.

## 4c. AI plan settings (2026-11-29)

Migration `20261129120000_ai_plan_settings`, round E2 (the user's numbers, 29 Nov: estimates, tuned after a week of real use). Tests: `supabase/tests/database/ai_plan_settings.test.sql`.

**One place for the AI numbers.** Two server-only tables in `private`, with RLS on, no policies, and no grant to `anon` or `authenticated`. Changing a number is one SQL `update`, with no deploy; the tutor route reads them again within a minute.

| `private.plan_settings` (one row per plan) | Free | Pro | Max |
| --- | --- | --- | --- |
| `sessions_daily`: study sessions a Europe/Warsaw day | 3 | 15 | 40 |
| `messages_per_session`: the student's messages in one session | 6 | 10 | 12 |
| `monthly_tokens`: real tokens a Europe/Warsaw calendar month, a hard stop | 1 000 000 | 3 500 000 | 7 000 000 |

| `private.ai_settings` (one row) | Value |
| --- | --- |
| `global_daily_tokens`: every student together, a Warsaw day | 2 000 000 |
| `free_daily_share`: Free is refused once everyone's day reaches this share of it (S3) | 0.60 |
| `message_tokens`: the largest student message's estimate (2 000 chars ÷ 4) | 500 |

**Permissions (19 Dec, `20261219120000_ai_permissions`):** `user_settings.ai_permissions` holds the choices the student asked to remember, per kind (`training`, `roadmap`, `memory` → `allow` or `deny`; nothing means ask). `ai_auto_practice` is retired. A request is settled once, by the server only: the student no longer updates `ai_messages.action_state`. A session's last reply keeps it open while its request waits for an answer.

**Per call (E6, 13 Dec, `20261213120000_ai_plan_limits`, on examax-dev as `20261213095027`):** four more `plan_settings` columns, the user's starting values. `ai_settings.reply_tokens` was dropped: one reply's ceiling is per plan.

| `private.plan_settings`, per call | Free | Pro | Max |
| --- | --- | --- | --- |
| `reply_tokens`: one reply's ceiling (`maxOutputTokens`; raised 19 Dec, `20261219130000_ai_reply_tokens`) | 1 000 | 1 500 | 1 800 |
| `input_tokens_per_message`: the input one call may carry (instructions, context, history; characters ÷ 3) | 3 000 | 6 000 | 12 000 |
| `history_messages`: the newest messages sent word for word; older ones are in `ai_chats.summary` | 4 | 8 | 12 |
| `tool_steps`: tool steps before the last step, which always answers in text | 2 | 3 | 3 |

- **One model for every plan:** nothing here picks a model; the plan sets only these numbers.
- **The context budget is derived, not set:** `messages_per_session × (message_tokens + reply_tokens)`, that is 9 000 / 20 000 / 27 600. A message is estimated at ≤ 500 and a reply's real tokens are ≤ the plan's `reply_tokens`, so the budget can never close a session before its message cap. It stays only as a safety net. A paper attachment still gets half of it (`lib/ai/context.server.ts`).
- **Replaced:** the weekly session caps (Pro 40, Max 120) and the per-student daily token caps (20k / 150k / 500k) are gone. The monthly budget is the stop. `AI_GLOBAL_DAILY_TOKENS` (env) is replaced by `global_daily_tokens`.
- **Usage** is the real token counts (`add_ai_tokens`, §5) in `ai_usage_daily.tokens_used`. The month is their sum from the 1st (`private.ai_month_tokens`); no aggregate table, since a student has at most 31 rows a month on the `(user_id, day)` primary key.
- **The running summary (E6):** after a reply, once a message has left the plan's history window, one small call (≤ 150 tokens out, the same model, zero data retention) folds those turns into `ai_chats.summary`; its tokens count toward the month.
- **`private.ai_chat_tokens` (E6):** real tokens per conversation (`tokens_in`, `tokens_out`, `tokens_summary`), one row per chat, cascade on the chat's delete; RLS on, no grant to `anon` or `authenticated`. Ids and counts only, for the dev panel's week of real use (no reader in the app yet). Test mode writes no row.
- `private.ai_limits(plan)` now reads `plan_settings` and returns `sessions_daily`, `messages_per_session`, `monthly_tokens`, `context_budget`, `chats_kept`, `memory_items` and `tutor_agents`. `memory_items` and `tutor_agents` keep their numbers from §4a.
- `chats_kept` is 1,000 on every plan since 20 Dec (`20261220110000_removed_profile_sessions`), only against abuse.
- `training_sessions.profile_removed_at` (the same migration): set by a trigger when the exam profile is deleted. Results leave those sessions out; the limits still count them. Simulations carry `exam_profile_id` since then too.

| Function | Who | What |
| --- | --- | --- |
| `consume_ai_session()` | the student | One study session: `EX429 ai_daily_limit` (resets at Warsaw midnight) or `EX429 ai_monthly_limit` (resets on the 1st, 00:00 Warsaw), with `{"resets_at"}` in DETAIL. The month is spent once `month_tokens + reply_tokens > monthly_tokens`. Returns `{left, by: "day"}`. |
| `ai_message_insert` (trigger) | — | As before, plus: a student message past the plan's `messages_per_session` is refused with `EX410 message_limit`; the reply to the last allowed one closes the session. A step of a course the student allowed in that conversation, and its reply, pass both checks (`private.is_course_step`, 20 Dec, `course_steps_after_close`): the session stays closed and the tokens count. Never in a conversation the guard closed. |
| `public.ai_settings()` | service role only | Every plan's row plus the global row, as JSON, for `lib/ai/limits.ts` (cached for 60 s). |
| `public.ai_tokens_now(p_user)` | service role only | `{month, all_today}`: the student's tokens this month and everyone's today, read before each model call. |
| `public.undo_ai_turn(chat, message = null, stopped = false)` | service role only | Returns whether it was taken back: with `stopped` (the student's "Zatrzymaj") only ten times a Warsaw day, then the message stays and counts; a failure on our side always (S3). A question that got no answer costs nothing (AI1): the message goes, and with it the conversation and its study session when it was the only one. A session closed before that question was asked stays closed (20 Dec). |
| `public.save_training_share(user, settings, code = null)` | service role only | The code of the open builder's share: the row `code` names is updated while nobody has used it, otherwise a new one is made. `EX422 invalid_settings`, `EX429 rate_limited` past 200 new codes a day. Deletes up to 100 unused codes older than 30 days. The settings must have gone through the app's reader first. |
| `public.use_training_share(user, code)` | service role only | The owner copied or downloaded it: it no longer follows the form. |
| `public.open_training_share(code)` | service role only | The settings, or null for an unknown or expired code; marks it used. |
| `public.settle_ai_action(user, chat, message, item, state)` | service role only | **On examax-dev, not called by the app yet** (19 Dec, `settle_ai_action`; for AI-core item 5). Settles one of the tutor's requests once: `{state, first}`. Reads the new `{ v: 2, items }` action and the old single one (item `a0`). Refuses with `EX422 invalid_state` and `EX404 ask_not_found` (raised directly, since the service role can't run `private.fail`; fixed 20 Dec, `settle_ai_action_refusals`). |
| `public.add_chat_tokens(user, chat, in, out, summary)` | service role only | One call's real tokens (E6): into the student's month and the daily ceiling (`add_ai_tokens`), and into the chat's `ai_chat_tokens` row. A chat deleted while its answer was being written has no row, and its tokens still count (20 Dec, `add_chat_tokens_user`). The route passes the student from the verified session; a chat of someone else's is `EX404 chat_not_found`. |
| `public.ai_chat_tokens_week()` | service role only | The last 7 days' conversations with their token split (≤ 200, ids and counts only), for the dev panel. |
| `public.put_memory(id, section, text, source, key?, exam_profile?)` | the student | One Pamięć AI item from the app's sync (`memory.put`, E6): a known id is rewritten in place, a new one is added within the plan's cap (Free and Pro `EX403 memory_not_in_plan`, Max 200 `EX429 memory_full`). `source` 'user' or 'auto' only (`EX422 invalid_source`); another student's id is `EX403 not_your_memory`; an 'auto' item under a key already kept replaces it. |
| `public.my_ai_usage()` | the student | Only what the app shows: each plan's `sessions_daily` and `messages_per_session`, sessions used today, `month_percent` (0–100), `month_exhausted`, `renews_on`. Never a token count. |

## 4d. Notifications (2026-11-29)

Migration `20261129160000_notifications`, round E3: notifications that really send, by Web Push from Next.js itself (`web-push`, VAPID keys from env) and e-mail through Resend. Tests: `supabase/tests/database/notifications.test.sql`.

| Table | What | Student can | Written by |
| --- | --- | --- | --- |
| `push_subscriptions` | One browser's Web Push subscription: `endpoint` (unique; only the browsers' own push services, whole host compared: `push_subscriptions_endpoint_host`, the same rule as `lib/notify/pushHosts.ts`, SEC2), `p256dh`, `auth`, `user_agent`, `created_at`. At most 10 per student. | select, insert, delete (own rows) | the subscribe route as the student. A dead endpoint (the push service answers 404/410) is deleted by the sender. |
| `notifications` | Every notice, sent or shown: `category` (practice, progress, reminders, features, announcements, activity), `slot`, `title` ≤ 120, `body` ≤ 300, `href` (`/dashboard…`), `email_at`, `push_at`, `read_at`, `cleared_at`, and what the sender still owes: `email_waiting`, `push_waiting`, `email_tries`, `push_tries` (20261223120000_notify_waiting). Unique `(user_id, category, slot)`. | select; update (`read_at`, `cleared_at`) | the server (service role) through `private.claim_notification`, and a trigger on `activity_events` |

- **One send per user, category and slot.** `claim_notification(user, category, slot, title, body, href)` inserts the row or returns null if it exists. The sender claims first and only then sends, so a tick that runs twice sends once. Slots: `reminders:YYYY-MM-DD`, `practice:<session id>`, `progress:<ISO week>`, `features:<id>`, `announcements:<id>`.
- **The Home widget's inbox** is this table: rows not cleared, newest first, reminders left out. `activity_events` of kind `topic_status` or `memory` become `activity` rows through a definer trigger, so the widget's read and cleared state lives on the server.
- **Who gets what** comes from `user_settings.notifications` (per category, `{email, push}`; a missing key keeps the screen's default, `NOTIFY_DEFAULTS` in `lib/notify/categories.ts`: Postępy and Nowe funkcje by e-mail, the rest off) and, for reminders, `reminders_days` and `reminders_time` (Europe/Warsaw). A reminder is skipped if the student already answered a task that day. Weekly progress is Max only. Push payloads carry a title, one short line and a URL: never an e-mail address or a name.
- **Waiting and retries** (20261223120000_notify_waiting): a claimed notice whose e-mail hasn't had its turn, or whose send failed for a moment (an e-mail's 429, 5xx or timeout; a push's 429 or 5xx only), is marked waiting and goes in a later run inside its own hours, at most three more tries. A run takes it with one conditional update, so two runs never both send it; the row's id is Resend's `Idempotency-Key`.
- **Ceilings and turns:** at most `NOTIFY_DAILY_EMAIL_LIMIT` (80) e-mails a Warsaw day and `NOTIFY_MONTHLY_EMAIL_LIMIT` (2,400) a month (`lib/notify/limits.ts`). When they don't reach everyone, who waited longest since their last notice e-mail goes first (`notify_last_emails(users[])`, service role only) and the e-mails are spread over the runs left in the students' hours. Push isn't limited by them.
- Rows older than 180 days are deleted by the sender's tick.
- **The tick in batches** (20261201120000_notify_batches): who is due comes from the settings alone; then, in batches (the API answers at most 1,000 rows), the slots already sent, `notify_studied(users[], since)` (who answered a task today), `notify_weeks(users[], since, until)` (each Max student's answered/correct), and the due students' push subscriptions. A read that fails ends the run; the next one carries on. The functions are service role only. Test accounts on a reserved domain (`.test`, `.example`, …) get no e-mail.

## 4e. Accounts on localhost (2026-12-01, development only)

A Main account signed in on localhost maps to an examax-dev auth user with the **same id**, created on its first dashboard visit, with no password (the server's session comes from a magic link verified on the server). No table holds the mapping: RLS keys every row to `auth.uid()`, so two accounts never reach each other's rows or photos (`supabase/tests/database/e4_accounts.test.sql`). Details: docs/private/environments.md.

## 5. Server-side functions

Each **RPC** comes in two parts with the same name and signature:

- **The body** is in `private`: `security definer`, `search_path = ''`, schema-qualified names. It starts by checking `(select auth.uid()) is not null` (`EX401`) and does every other check itself.
- **The wrapper** is in `public`: `security invoker`, `search_path = ''`, one `select` that passes its arguments to the body. It's what the app calls over the Data API.

Both have `execute` revoked from `public` and `anon` and granted to `authenticated` only, and `authenticated` has `usage` on schema `private` for the bodies. The split exists because Supabase's advisor (lint 0029) flags any security definer function that signed-in users can call on the exposed API; the bodies keep their rights, but outside the exposed schema.

| RPC | Does |
| --- | --- |
| `ensure_profile()` | creates the caller's missing profile and plan rows; returns the profile |
| `start_session(kind, mode, subject, filters, task_ids[], paper_id)` | creates the session and its tasks. With `task_ids` (at most 60): checks every task is visible and none is locked by a simulation in progress. Without: **picks** from `filters` (below). For a simulation (an `exam` paper only, every task published, else `EX409 paper_incomplete`; one of the newest such papers for its exam code and subject (two for e8 and mp, one for mr), else `EX409 paper_not_simulation`; a sitting already under way is never refused, as it doesn't start again), the tasks are the paper's tasks and `deadline` is now plus `papers.minutes`. A practice with `paper_id` ("Arkusz jako trening", any kind of paper, never mode `exam`) takes the paper's published tasks in its order, with no deadline. 20 starts a minute and 200 a day (`EX429`). Two more filter keys, neither kept (20261223150000_be1_gaps): `ai` (made by Korepetytor AI: marked `origin = 'ai'` for good, refused past the plan's month with `EX429 ai_training_limit`) and `start_id` (the session's id, chosen by the app: the same start sent again returns the first one). |
| `list_papers(exam?, subject?)` | the published papers with at least one published task, newest first: their fields, `task_count` and `points` (published tasks), `simulation` (one of the newest complete main-session `exam` papers for its exam code and subject, two for e8/mp and one for mr, `private.simulation_paper_ids()`, 20261125120000_newest_simulations) and `complete` (every task published). An older complete paper is listed and practised, never sat as a simulation; nothing is deleted. `exam` is a kind (`e8`, `matura`: every level) or a code (`mp`, `mr`). Signed-in only. |
| `get_session_tasks(session_id)` | the caller's own session's **delivered** tasks in order (`EX403` otherwise). It delivers them itself only where they don't count toward the day, a sitting or a review in progress; a counting session's tasks are delivered one at a time by `get_session_task` (SEC2). Each with: content, choices, answer form, points, number, difficulty, topic keys, CKE requirements, source, the group's intro with its figures and recording, asset ids. **Never** a key, criteria, solution, Examax help or transcript. |
| `search_tasks(q, subject?, exam?, limit ≤ 20)` | full-text over published, canonical tasks (accents ignored); returns id, number, source, a short snippet, the primary topic and difficulty. Never an answer. 30 a minute (`EX429`). |
| `submit_attempt(session_task_id, answer, answer_raw, time_ms)` | the only way to answer (below). A task that was never delivered is refused, as is its hint in `get_hint`: `EX409 not_delivered` (SEC2) |
| `finish_session(session_id)` | hands in a session. Grades every `pending` attempt, sets `is_first`, updates mastery, closes the session, and returns every result with its solution. **Allowed after the deadline.** |
| `get_hint(session_task_id, n)` | hint *n*, only after hints 1..n-1, only before the task is answered, never in `test` or `exam` mode; records `hints_used` |
| `add_session_task(session_id, after_position)` | "Daj inny przykład": a visible sibling on the same concept, then the same topic, not already in the session and not simulation-locked |
| `consume_ai_session()` | one study session: one at a time per student (an advisory lock), today's row (Europe/Warsaw). Refuses with `EX429 ai_daily_limit` or, once the month's token budget is spent, `EX429 ai_monthly_limit`, with `{"resets_at"}` in DETAIL; else counts one. Returns `{left, by: "day"}`. No weekly cap since 29 Nov ([§4c](#4c-ai-plan-settings-2026-11-29)). Replaced `consume_ai_question()` (2026-11-21). |
| `create_tutor_agent(name, face, color?, purpose?, permissions[]?, tone?, id?)` | a custom tutor within the plan's cap (Free 1, Pro 5, Max 20; `EX429 agent_limit`); `id` keeps the app's own id (20261121193029_client_ids) |
| `add_memory(section, text, exam_profile?, id?)` | one memory item of the student's own within the plan's cap (Free and Pro 0 `EX403 memory_not_in_plan`; Max 200 `EX429 memory_full`) |
| `put_memory(id, section, text, source, key?, exam_profile?)` | the app's memory sync (E6): insert or rewrite by the item's own id, same caps; see [§4c](#4c-ai-plan-settings-2026-11-29) |
| `simulation_usage()` | `{used, limit, per, resets_at}`: sittings opened (a simulation session exists only once the seal is broken) against the plan's "Arkusze": Free 1 in total, Pro 4 a Warsaw month (`resets_at` the next month), Max unlimited (`limit` null). `start_session(kind 'simulation')` past it is `EX429 simulation_limit` with `{"resets_at"}` in DETAIL (a before-insert trigger, one start at a time per student). |
| `practice_usage()` | `{quizzes, questions, per_quiz, quizzes_daily, questions_daily, resets_at, plan, ai_trainings, ai_trainings_monthly}`: today's practice as the limit check counts it (`private.practice_today`, Europe/Warsaw), with the caller's plan limits (`private.plan_limits`) and the next Warsaw midnight. The last two: this Warsaw month's trainings made by Korepetytor AI and the plan's number (Free 0, Pro 20, Max null: no limit), over all of the student's exam profiles. The sidebar's "Zadania dziś" and the builder's limit line. Counts only, the caller's own; signed-in only (20261125180000_practice_usage). |
| `self_mark(attempt, points)` | the student's own open answer, `awaiting_marking`, after its solution was shown (`revealed_at`): points clamped to 0..max, `correct` = full marks, `marked_by = 'self'`, then counted on its topics. Marked again, the last mark wins and the topics are counted again (`private.recount_topics`, 20261223150000_be1_gaps); `EX403 not_your_attempt` / `not_revealed`; `EX422 not_an_open_task`. |
| `my_activity(exam_profile, kinds[]?, search?, limit?, offset?)` | Ostatnia praca: the student's own `activity_events` of a profile, newest first, a page at a time, with its search (20261223150000_be1_gaps). |
| `my_diagnostics()` | the student's completed diagnostic sessions as `(exam_profile_id, subject)` pairs, distinct; owner only (`auth.uid()`), no content. The diagnostic itself: `start_session` with `filters.diagnostic = true` (test mode, `topic_keys` required) picks through `private.pick_diagnostic` (one official, `source_kind = 'exam'`, easy or medium task per topic in the order given; closed types before open ones; never shown → shown → attempted; one per group) and stores `origin = 'diagnostic'`. (20261214120000_diagnostic) |
| `my_history(limit 1–200 = 100, before timestamptz = null)` | the student's sessions newest first, one page at a time (H1: `before` is the last session's `started_at` of the page before), for a browser with empty storage or another device: each session's fields (title, origin, reason, template) and its tasks' own state (latest attempt, draft, marks, flag, hints, notes; the solution only for a delivered task once revealed or after the session ended), plus the content of each delivered task once (`tasks` by id). A task never delivered stays an id and a position, with `max_points` once its session is over. The app reads the four below instead since LOAD; this one stays until nothing uses it. Owner only; records nothing (no delivery, no attempt, no limit). (20261121192337_my_history, 20261212153526_my_history_delivered, 20261214180000_history_paging) |
| `history_page(limit 1–50 = 20, before timestamptz = null, sessions uuid[] = null)` | LOAD: the same sessions and tasks as `my_history`, a page at a time, **without solutions and without the typed answer's structured copy**; `correct` and `points` are null until the task is revealed or the session over. `sessions` (up to 50 ids) reads those instead; another student's is left out. (20261221160000_reads_in_parts) |
| `running_sitting()` | LOAD: the student's sitting still open, whole, in the same shape; no session when there is none. (20261221160000_reads_in_parts) |
| `session_solutions(session)` | LOAD: one session's solutions by task id, only tasks delivered and revealed or in a session that is over. Someone else's, a removed profile's or an unknown id: `EX404 unknown_session`. 60 a minute (`check_action_rate`, action `solutions`). (20261221160000_reads_in_parts) |
| `my_answers()` | LOAD: every answer the student has given, for the numbers, as one packed value (so the API's 1,000-row limit never cuts it): lists of topics, tasks, sessions and answers pointing into each other by position. Nothing from a sitting or a test still running, nor from a task not revealed; removed profiles are out. 1,000 answers: 86 KB (30 KB on the wire); 10,000: 489 KB (121 KB). Columns in the migration's comment and `MeAnswers` (lib/dashboard/data/me.ts). (20261221160000_reads_in_parts) |
| `set_topic_prefs(exam_profile, topic_keys[], change)` | one roadmap edit on the student's own exam profile (`familiar`, `unfamiliar`, `lesson_done`, `remove`, `restore`, `add`, `prioritize` in the given order, `reset`), ≤ 100 topics, 60 a minute, logged as one `roadmap_change` line worded as the app words it. |
| `topic_task_counts(exam, subject, difficulty?)` | `[{topic_key, published}]`: published canonical tasks per topic, counting tasks tagged with its concepts, at `difficulty` (null or `mixed`: every level; 20261125160000_counts_by_difficulty). `exam` is a kind or a code. Counts only, never a task. Signed-in only. |
| `topic_task_total(exams[], subject, topic_keys[]?, difficulty?, papers[]?, years[]?, new_only?, types[]?)` | one number: what `start_session` can deliver for these filters. Published canonical tasks of a subject in the given exam codes or kinds, at `difficulty` (null or `mixed`: every level), within the topics (matched as picking matches them: the key or anything under it); for the whole subject, a reading group counts once, as picking takes one task per group without topics or papers (20261125160000_counts_by_difficulty). Paper slugs, years, "Tylko nowe" and the kinds narrow it as they narrow the pick (20261223200000_builder_filters). The builder's "Dostępne: N". Counts only, never a task. Signed-in only (20261121174834_topic_task_total). |
| `topic_task_kinds(exams[], subject, topic_keys[]?, difficulty?, papers[]?, years[]?, new_only?)` | the same count as `topic_task_total`, split by the app's four kinds as JSON `{choice, text, numeric, open}` (choice ← closed_single, closed_multi, true_false, match; text ← open_short; numeric ← numeric; open ← open_long). The builder's "Zadania" chips show it; a kind with 0 is greyed. A text with tasks of two kinds counts in both, so the kinds can add up to more than the total. Signed-in only (20261129140000_task_kind_counts, round E5). |

The **internal helpers** are in `private`, with no grant to `anon` or `authenticated`: `set_updated_at`, `handle_new_user`, `grade_closed`, `assign_first_attempt`, `apply_attempt_to_mastery`, `rebuild_mastery`, `task_locked_by_simulation`, `check_rate_limit`, `check_action_rate`, `plan_limits`, `user_plan`, `warsaw_day_start`, `warsaw_next_midnight`, `session_counts`, `is_verified_mistake`, `fail_limit`, `check_practice_limits`, `immutable_unaccent`, `default_difficulty`, `set_task_difficulty`, `pick_tasks`, `pick_split`, `order_tasks`, `answered_tasks`, `valid_practice_settings`, `ai_trainings_this_month`, `recount_topics`, and since E1 `simulation_limits`, `warsaw_month_start`, `topics_count`, `simulation_usage_of`, `check_simulation_limit`, `check_note_cap`, `session_title`, `paper_name`, `session_score`, `topic_status` and the `log_*` triggers. One exception, granted to `authenticated` because the storage policy calls it: `private.can_read_task_file(object_name)` ([section 7](#7-storage-and-the-figure-route)).

**Picking (`start_session` without task ids).** `filters`: `{exams[] ≤ 5 (or one `exam`), topic_keys[] ≤ 50, types[], difficulty: easy|medium|hard|mixed, count 1–60 (default 10), exclude_ids[] ≤ 200}`; anything else is `EX422`.

Without chosen topics, at most `ceil(count * 0.3)` tasks of a training have the same main topic, the weakest still first; more only when nothing else is left (`20261224100000_topic_spread`, on examax-dev 24 Dec 2026 as `20261224010104`). Chosen topics and shares are unchanged. `supabase/tests/database/topic_spread.test.sql` has NOT been run: it needs Docker.

The builder's settings (20261223200000_builder_filters) are optional keys of the same `filters`, and stay with the session:

| Key | Values | Plan |
| --- | --- | --- |
| `papers` | ≤ 20 paper slugs of the subject; one that isn't there matches nothing | Pro |
| `years` | ≤ 12 exam years | Pro |
| `shares` | per cent per topic, in `topic_keys`' order, 100 together | Pro |
| `split_order` | `mixed` (topics in turns) or `sequence`; with `shares` only | Pro |
| `order` | `random` or `paper` (by the task's number, the newer paper first); without it, from the easiest | every |
| `solved` | `new_only`: tasks the student has answered are left out; without it they only come last | every |
| `settings` | what the screen follows, checked and never used for the pick: `formulas`, `points`, `explain`, `hints`, `similar`, `chat` | every |

On Free, `papers`, `years` or `shares` is `EX403 filters_not_in_plan`. Each topic's part of the count is rounded by the largest remainder; what a topic can't fill goes to the others, the biggest share first (`private.pick_split`). A chosen `order` keeps the tasks of one text together, a text going by its first number (`private.order_tasks`); the default order may split them.

One query ranks, in order:

1. it must match the filters, be published on a published paper, canonical (`duplicate_of is null`), and not locked by the student's simulation in progress;
2. repeats last: never shown, then shown in the last 30 days but not attempted, then attempted (on any copy; details below);
3. when no topic was chosen, the student's weakest topics first (`user_topic_mastery.score`);
4. difficulty: a requested level picks only that level; `mixed` (or none) spreads across the levels;
5. newer papers first;
6. a random tie-break.

Repeats come before the weakest topics: tasks never shown come first, then those shown in the last 30 days but not attempted (oldest showing first), then those attempted (oldest attempt first); a showing older than 30 days counts as never shown. Then `private.pick_tasks` walks the ranked list: at most ceil(count/3) tasks from one paper while other papers have candidates (the rest wait and fill in if the others run out), and no two tasks from one group unless topics or papers were asked for. The session is returned in sheet order: easy → medium → hard, then by task number, then the newer paper. Fewer matches than asked is a shorter session; none is `EX404 no_tasks`.

On 3,600 synthetic tasks the query runs in about 6 ms on the existing indexes (`explain analyze`, 2026-11-14); no index was added for it.

**`submit_attempt`, in order:**

1. It checks that the session task is the caller's (`EX403`), the session is `in_progress` (`EX410`), and that for a simulation `now() < deadline` (`EX410`).
2. It refuses a task that's in another session's simulation in progress (`EX409`), and refuses when the rate limit is reached (`EX429`).
3. It checks the input sizes (`EX413`) and the answer's shape for the task type (`EX422`).
4. It inserts the attempt **before** anything is read from `task_solutions`.
5. It then depends on the session's mode:
   - **`learning`:** **one try** (the user, 2026-11-13). A closed or numeric answer is graded now, `revealed_at` is set, and the result comes back with the reveal: CKE's key, criteria and solution, Examax's steps, mistakes, why and next-time lines (labelled `written_by: examax`), the listening transcript, and `also`, the other papers that printed the task. A second answer to the same task is `EX410`.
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

**Rate limits**, each refused with `EX429` and each tested:

- `submit_attempt`: **30 a minute**, counted on `attempts` (`(user_id, created_at desc)` index).
- `start_session`: **20 a minute and 200 a day**, counted on `training_sessions` (`(user_id, started_at desc)` index).
- Starts, added tasks and opened tasks of one student are counted one at a time: `private.check_action_rate` takes `pg_advisory_xact_lock('practice:' || user)` first (2026-12-21).
- Another student's session or task answers as one that doesn't exist: `EX404 unknown_session` / `unknown_session_task` (2026-12-21).
- `search_tasks`: **30 a minute**, counted on `private.rate_events`.
- **Everything else a student can write** (SEC2, `action_limits`), per student and minute on `private.rate_events`: `get_session_task` 120; `get_session_tasks`, `get_hint`, `finish_session` and `create_tutor_agent` 60; `add_session_task` 30; `self_mark`, `add_memory` and `put_memory` 600. A direct write to a table counts per statement and table (`check_write_rate`, before the statement): `exam_profiles` 60, `push_subscriptions` 30, the other twelve 600. What the server or a function writes for a student isn't counted.
  - **Why 600:** what the app keeps while offline is sent at once, up to 500 changes (`lib/dashboard/sync.ts`), and a change refused inside a batch is dropped for good. The limit has to stand above a full queue.
  - A refused call undoes its own count, so a student at the limit stays at it until the minute ends. A function that only reads can't count, and isn't limited here.
- **Rows with a cap** (SEC2, `security_gaps`): 10 exam profiles (`EX422 exam_profile_limit`), 5,000 activity events (the newest stay), 7 reminder days, 6 tutor permissions; "Utworzono plan nauki" is logged once.
- **Practice limits per plan** (2026-11-20, replacing the flat 300 new tasks a day). `private.plan_limits(plan_tier)` returns `(per_quiz, quizzes_daily, questions_daily, ai_trainings_monthly)`; the plan is the student's `user_plans.plan`, `free` when there is no row (`private.user_plan`):

  | Plan | Questions per quiz | Quizzes per day | Questions per day |
  | --- | --- | --- | --- |
  | Free | 20 | 15 | 100 |
  | Pro | 40 | 30 | 300 |
  | Max | 60 | 50 | 600 |

  The day is Europe/Warsaw (`private.warsaw_day_start()`, `private.warsaw_next_midnight()`). A session **counts** when its kind is practice, diagnostic or roadmap and its mode is neither `exam` nor `review` (`private.session_counts`); simulations never count. Review mode starts only with `task_ids` that are each a **verified mistake** (`private.is_verified_mistake`: the student's latest graded attempt on that canonical task is wrong), so a review session is always a verified review and never counts; anything else in review mode is `EX422 not_a_review_task`.

  - `start_session`: more questions than `per_quiz` (a count or `task_ids`) is `EX422 quiz_too_long`; a whole paper as a training (`paper_id`, no simulation) skips only this check. Quizzes started today in counting sessions plus this one over `quizzes_daily` is `EX429 daily_quiz_limit`; questions served today in counting sessions (repeats included) plus the new ones over `questions_daily` is `EX429 daily_question_limit`.
  - `add_session_task` ("Daj inny przykład") checks one more question against `questions_daily` the same way, in any session but a simulation (a review included), and marks its row `added`.
  - **Questions today** = every row of today's counting sessions, plus every row with `added = true` added today in any non-exam session. Quizzes today counts counting sessions only, so a review is never a quiz.
  - **Delivered only** (2026-11-21, `20261121113832_delivered_tasks`). A question counts once it has been delivered: `session_tasks.delivered_at`, set by `get_session_tasks` the first time it returns the row (later fetches change nothing; the RPC is now volatile, its payload is `private.session_tasks_payload`). `private.practice_today(user)` gives the day's delivered quizzes and questions; a quiz counts once any of its rows is delivered. A failed fetch costs nothing. In the limit check, a start still waiting for its fetch (under 10 minutes old) holds its place, so starts can't be stacked unfetched; a counting session left undelivered for 10 minutes is deleted on the student's next start (`check_practice_limits`, now volatile). The app's mirror (`lib/dashboard/limits.ts`) already counts this way: a practice exists only after its tasks arrived. Tests: `delivered.test.sql`.
  - Both `EX429`s carry `{"resets_at": "<next Warsaw midnight, ISO>"}` as the error's DETAIL (`private.fail_limit`), which PostgREST returns as `details`.
  - Unchanged: 20 starts a minute and 200 a day, 30 answers a minute, the 60-id ceiling.

**Duplicates under load.** `assign_first_attempt` takes `pg_advisory_xact_lock(hashtext(user || ':' || canonical task))`, so two copies of one task answered at the same moment in two sessions can't both become the first attempt.

---

## 7. Storage and the figure route

| Bucket | Public flag | Holds | Read | Write |
| --- | --- | --- | --- | --- |
| `task-assets` | **private** | figures: static SVG redrawn in the app's style from the PDF's own geometry (values and labels unchanged), or WebP cropped from the PDF, lossless, at ≥ 3× display width | `authenticated` only, through `private.can_read_task_file(name)`: the object is a figure of a task (or the task's group) that is published **and** sits in one of the caller's own sessions | service role only |
| `task-audio` | **private** | English listening recordings (`audio/mpeg`), the standard recording only | the same rule | service role only |
| `user-uploads` | private | the student's own files | own folder: `(storage.foldername(name))[1] = (select auth.uid())::text` | none for students since SEC2 (no screen uses it yet): a future upload goes through a route of the app, with the service role |

A "public" bucket serves every object at its public URL without any policy, which would show draft figures. So both content buckets are private, and `anon` reads nothing.

**Files reach the page through short-lived signed URLs, minted with the student's own JWT.**

- `private.can_read_task_file(object_name)` is `security definer` with `search_path = ''`, granted to `authenticated` only. It is true when the object is a `task_assets` or `task_group_assets` path of a published task on a published paper that is in one of the caller's own `session_tasks`. Tested: own session yes, someone else's no, anon no, a task never served no.
- The app gets asset ids from `get_session_tasks`, and the server (with the student's session, never the secret key) signs a URL for 60–300 seconds. The storage policy is checked when the URL is signed.
- SVGs are shown through `<img>`, which runs no scripts; storage paths are content-hashed, so a replaced file has a new path.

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
- **Billing:** `billing_customers`, `subscriptions` and `stripe_events` are created ([§4a](#4a-user-data-2026-11-21)); `user_plans` stays the plan the RPCs read, set by the webhook.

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
| Facility and difficulty | `tasks.facility` is CKE's łatwość, stored (null without a CKE figure; no AI guesses). `tasks.difficulty` is effort: the default from `private.default_difficulty`, or the transcriber's level with its reason in `checks.difficulty_basis`. |
| Shared intro | `task_groups` + `tasks.group_id` |
| Source chip "Arkusz CKE · MMAP-P0-100-2505 · zad. 7" → the arkusz `#page=N` | Derived: the kind (`papers.source_kind`), symbol (`papers.cke_code`), year and month (`papers`), number (`tasks.number`), link (the task's `paper_documents` arkusz + `tasks.source_page`). |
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
  9. `figure_svg`: `task-assets` also takes `image/svg+xml`, and both figure tables' storage paths may end in `.svg`.
  10. `bank_content` (2026-11-14): `papers.source_kind`, `paper_documents` (replacing the three URL columns), the locked bank, task `checks` / `audit_reason` / `duplicate_of` / `search_tsv`, asset `kind` and the `task-audio` bucket, `requirements`, `task_requirements`, `task_group_transcripts`, `saved_tasks`, Examax's new help columns, and the session-scoped file policy.
  11. `bank_functions` (2026-11-14): `get_session_tasks`, `search_tasks`, picking in `start_session`, rate limits (`private.rate_events`), one try in `submit_attempt`, duplicates in `assign_first_attempt` and `add_session_task`, and the wider reveal.
  12. `bank_limits` (2026-11-14): at most 60 task ids per start, 300 new tasks served a day, and the advisory lock in `assign_first_attempt`.
  13. `effort_and_repeats` (2026-11-15): `tasks.difficulty` by effort with its default rule, and picking with fewer repeats.
  14. `difficulty_basis_rule` (2026-11-15): the default applies unless `checks.difficulty_basis` gives the transcriber's level.
  15. `difficulty_trigger_definer` (2026-11-15): the difficulty trigger runs as security definer, so the import's service role can write tasks.
  16. `papers_from_bank` (2026-11-15): `list_papers`, and `start_session` taking `paper_id` for a practice from the paper.
  17. `simulation_whole_paper` (2026-11-15): a simulation refuses an exam paper with a task in review (`EX409 paper_incomplete`).
  18. `exam_codes` (2026-11-15): picking from several exam codes (`exams`: a matura extended student also sits PP), and `list_papers` taking an exam code (`mp`) as well as a kind. Adds a `pick_tasks` overload taking `text[]`; the one-code version is no longer called and waits for a confirmed drop.
  19. `pick_groups_null` (2026-11-15): one task per group no longer drops grouped tasks once an ungrouped one was picked (`= any` over an array holding NULL).
  20. `practice_limits` (2026-11-20): per-plan questions per quiz, quizzes a day and questions a day (Warsaw day) in `start_session` and `add_session_task`, replacing the flat 300 new tasks a day (`check_daily_tasks` dropped); review mode only with verified mistakes; `session_tasks.added`.
  21. `newest_simulations` (2026-11-25): only the two newest complete exam papers per exam code and subject are simulations (`private.simulation_paper_ids()`, read by `list_papers` and `start_session`, `EX409 paper_not_simulation`). Nothing deleted.
  22. `simulations_main_session` (2026-11-25): only main-session papers count among the newest two.
  23. `counts_by_difficulty` (2026-11-25): `topic_task_total` and `topic_task_counts` take `p_difficulty`; the whole-subject total counts a reading group once. The builder's count equals what a practice holds.
  24. `practice_usage` (2026-11-25): `practice_usage()`, today's practice count with the plan's limits, so "Zadania dziś" reads the server's count.
  25. `option_mistakes` (2026-11-26): `task_explanations.option_mistakes` (one line per wrong option of a closed task), carried by the reveal; the sheet shows only the chosen option's line.
  26. `simulations_per_level` (2026-11-26): `mr` keeps only its newest complete main-session paper per subject as a simulation (`e8`, `mp` two).

  The files are named after the version the dev project records when a migration is applied, so the repo and the database share one history.
- **Seed:** `supabase/seed.sql`, generated by `scripts/db/seed-curriculum.ts`. Reference data only, no CKE tasks.
- **Known gap:** the seed generator imports `lib/dashboard/curriculum`, which isn't in git until the dashboard is committed at launch, so a clean checkout fails `tsc` on `scripts/db/seed-curriculum.mts` until then.
- **Applying:** first to the **local stack** (`supabase start`, Docker), then to the hosted dev project once it exists, through an MCP server scoped to it. Before any hosted write, `get_project` confirms the ref and name, and that it isn't `eijggddzbwjtmpifoalj`. The repo's `.mcp.json` `supabase` server is production-scoped and is never used.
- **Advisors:** `supabase db advisors` locally, then `get_advisors` (security and performance) on the hosted dev project. Every finding is fixed in a new migration.
- **Tests:** pgTAP files in `supabase/tests/database/`, each in a rolled-back transaction, run with `supabase test db`. They prove that:
  - `anon` reads nothing from the bank (tasks, groups, tags, figures, papers, documents, files) and can't call any RPC; it still reads the curriculum and the requirements;
  - `anon` can't call any RPC;
  - a user can't read another user's attempts, sessions or mastery;
  - `submit_attempt` records the attempt before returning the solution;
  - learning mode is one try: the first answer, right or wrong, reveals, and a second is refused;
  - no pre-answer RPC (`get_session_tasks`, `search_tasks`) returns a key, criteria, solution, hint, step, mistake, explanation or transcript;
  - picking keeps to canonical, published tasks, ranks never shown → shown in 30 days but not attempted → attempted, keeps to ceil(count/3) per paper while others have candidates and one task per group unless topics are asked for, returns the session in sheet order, and returns fewer tasks rather than an error when the bank is short (`effort.test.sql`);
  - difficulty is effort: the default per type, points, subject and stem, an override kept only with its reason, never null, and facility sets nothing;
  - a copy of a task already had doesn't count again, and the reveal lists the other sources;
  - only `exam` papers can be a simulation;
  - files are readable only for tasks in the caller's own sessions;
  - a task can be saved only after it was served; one student can't read another's sessions or saved tasks;
  - `start_session` (20/min, 200/day) and `search_tasks` (30/min) limits hold;
  - a simulation locks its paper's tasks elsewhere, `submit_attempt` after the deadline fails, and `finish_session` after the deadline works;
  - only the first attempt per task counts for mastery;
  - the 31st submission in a minute fails;
  - `bank.test.sql` holds the bank's tests; `foundation.test.sql` the rest (163 in all on 2026-11-14);
  - an authenticated user can't insert, update or delete `user_plans`;
  - a failing profile insert doesn't block a new `auth.users` row and is logged;
  - the backfill run twice changes nothing;
  - the size limits hold;
  - `consume_ai_session` stops at the plan's daily session limit and at the monthly token budget.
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
