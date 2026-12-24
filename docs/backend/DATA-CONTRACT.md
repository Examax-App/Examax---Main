# Backend data contract

How the dashboard talks to its data, what the backend must serve, and how to switch from the local preview to it. For agents working on the backend or on any view that reads content.

Read with [`docs/database/SCHEMA.md`](../database/SCHEMA.md) (the approved Postgres model) and [`proposed-tables.sql`](proposed-tables.sql) (the tables still missing, a proposal only).

Status, 2026-12-24: the dashboard runs on Supabase in development (examax-dev) and in a production build with the dashboard switched on. §5 says where each piece lives.

---

## 1. The files

| File | What it is |
| --- | --- |
| `lib/dashboard/data/contract.ts` | The wire types (DTOs, requests, results, `ApiError`), each field named with its column. |
| `lib/dashboard/data/source.ts` | The `DataSource` interface, `localSource` (the sample bank), `apiSource` (fetch to the app's routes) and `DATA_SOURCE`, the one constant that picks between them. |
| `lib/dashboard/data/map.ts` | Pure mappings from today's content to the DTOs, and the input checks the endpoints run. Server-safe. |
| `lib/dashboard/data/useData.ts` | `useData(fn, deps, cacheKey?)` → `{ status, data, retry }`, for the views. |
| `lib/dashboard/data/http.ts` | The dev routes' shared edges: 404 in production, 16 KB body cap, `ApiError` responses. |
| `app/api/dashboard/{questions,attempts,hints,topics}/route.ts` | Dev-only endpoints that prove the wire format from the sample bank. They answer 404 in a production build. |
| `components/dashboard/DashboardSkeleton.tsx` | `QuestionSkeleton`, `TopicRowsSkeleton`, `PaperCardsSkeleton`, `DataErrorLine`. |
| `lib/dashboard/oral.ts` | The Matura ustna prompts, moved out of `OralDrill` so the source can serve them. |

## 2. What the client must never receive

Before an answer is final, no response carries a task's:

- `task_solutions.answer`, `criteria`, `official_solution_md`;
- `task_explanations.hints`, `steps`, `mistakes`, `explanation_md`, `why_md`, `next_time_md`, `tutor_notes` (the last never, at any time);
- `task_group_transcripts.transcript_md` (a listening text).

The bank is locked (SCHEMA.md §3): no table read reaches a task. A task goes out only as `TaskDTO`, from `get_session_tasks` for the student's own session: content, choices and the printed answer form only (`answer_spec`, which itself must not leak the answer). The solution comes back only from:

- `submitAttempt`: learning mode, on the first (and only) answer.
- `getHint`: one hint at a time.
- `finishSession`: test and exam mode, at hand-in.

A pgTAP test checks that no pre-answer RPC (`get_session_tasks`, `search_tasks`) returns any of these keys or their text. The dev routes keep the rule, and `curl` checks of every route confirm it.

Also never on the wire: another student's rows; any profile data in a share link or code lookup (settings only); the plan as something the client can write.

---

## 3. Every dashboard placeholder → where it goes

| Placeholder (today) | Local file | Target table / RPC | DTO · `DataSource` method |
| --- | --- | --- | --- |
| Questions (training, review, AI quizzes) | `lib/dashboard/bank/*` (`getQuestion`, `pickQuestions` in `engine.ts`) | `tasks`, `task_groups`, `task_assets`, `task_topics`; `start_session` | `TaskDTO` · `getQuestions`, `getTasks` |
| Answer, grading, reveal | `bank/index.ts` `grade`, `assess`; `store.answerPractice` | `submit_attempt` → `attempts`, `task_solutions`, `task_explanations` | `AttemptRequest` → `AttemptResult` · `submitAttempt` |
| Hints | `Question.hints`; `store.revealHint` | `get_hint` → `session_tasks.hints_used` | `HintResult` · `getHint` |
| Hand-in, report | `store.completePractice`, `engine.scoreAnswers` | `finish_session` | `FinishResult` · `finishSession` |
| "Daj inny przykład" | `bank.similarQuestion`, `store.addSimilarQuestion` | `add_session_task` | `TaskDTO` (backend need: add to `DataSource`) |
| Listening tasks (Rozumienie ze słuchu) | `QuestionBody.listening` (script read by the browser) | `tasks` + an audio asset (backend need) | `TaskDTO.listening` |
| Matura ustna prompts | `lib/dashboard/oral.ts` | `oral_prompts` (proposed §14), `oral-audio` bucket later | `OralPromptDTO` · `getOralPrompts` |
| Topics, chapters, concepts | `lib/dashboard/curriculum.ts` (`CHAPTERS`, `TOPICS`) | `topics`, `topic_exams` | `TopicDTO` · `getTopics` |
| Roadmap (status, progress, marks) | `engine.topicStatsMap`, `state.topicPrefs` | `user_topic_mastery` + `user_topic_prefs` (proposed §2) | `RoadmapDTO` · `getRoadmap` |
| Papers, simulations list | `lib/dashboard/papers.ts` (sample papers, only without the bank); bank papers registered by `registerBankPapers` | `list_papers` | `PaperDTO` · `getPapers` |
| A simulation sitting | `store.startSimulation`, `SimulationAttempt` | `start_session(kind => 'simulation')`, the paper lock, `finish_session`, `simulation_runs` (§8) | `POST /papers/:slug/start` (`as: "simulation"`) / `submitAttempt` / `POST /sessions/:id/finish` |
| Library trainings ("Rozpocznij trening") | `lib/dashboard/library.ts`, `catalog.ts` | Stays in code (editorial), or a `library_trainings` table later | `TrainingSpec` → `getQuestions` |
| Lessons | `lib/dashboard/lessons.ts` | Content table later (not in scope) | — |
| Share codes | `engine.findTrainingByCode` (this browser only) | `training_share_codes` + `get_shared_training` (proposed §5) | `SharedTrainingDTO` · `findTrainingByCode` |
| Share links (`?t=`) | `engine.encodeSharedTraining` / `decodeSharedTraining` | None: the link carries the settings, checked field by field | — |
| Short share links (`/t/<code>`) | built (SHARE-LINK, 24 Dec 2026): `app/t`, `api/dashboard/shares`, `api/dashboard/shares/used`, `lib/dashboard/data/shares.server.ts` | `training_shares`, `save_training_share` / `use_training_share` / `open_training_share`, called by the app's server only | the same settings as `?t=`, read by `decodeSharedTraining`'s rules on write and on read |
| Korepetytor limits and usage | `lib/dashboard/plans.ts` `PLAN_LIMITS`, `state.usage` | `ai_usage_daily`, `ai_usage_weekly` (proposed §8), `consume_ai_session` (backend need) | — |
| Progress, mastery | `engine.ts` (`statsFor`, `topicStatsMap`) | `user_topic_mastery` (updated by the RPCs) | `RoadmapDTO` |

---

## 4. Field mapping: app ⇄ column

**Task** (`Question` in `lib/dashboard/bank/types.ts` → `TaskDTO`):

| App field | Column | Notes |
| --- | --- | --- |
| `id` | `tasks.id` | A sample id ("m-vertex", "m-vertex~3") until the bank is in Postgres. |
| `prompt` + `data[]` | `tasks.content_md` | Data lines become paragraphs. |
| `choices[]` | `tasks.choices` → `[{ key: "A", md }]` | |
| `kind` | `tasks.type` | `choice` → `closed_single`, `numeric` → `numeric`, `text` → `open_short`, `open` → `open_long`. |
| `unit` | `tasks.answer_spec.unit` | |
| `points` | `tasks.max_points` | |
| `difficulty` | `tasks.difficulty` | Effort, not CKE's łatwość: `easy`, `medium`, `hard`, never null (SCHEMA.md §3). "advanced" is the sample bank's own; the route sends it as `hard`. |
| `topicId` | `task_topics` → `topics.key` | `TaskDTO.topicKeys`, primary first. |
| `source` (cke) | `papers.slug` + `tasks.source_page` | `TaskDTO.source`. |
| `listening` | Audio asset (backend need) | `TaskDTO.listening`. |
| `graph` (a function) | `task_assets`: figure | A function can't be sent; CKE figures are images/SVG. |
| `answer` | `task_solutions.answer` | **Only via RPC.** `{choice}`, `{values, ordered}`, `{accepted}` (text), `{model}` (open). |
| `criteria[]` | `task_solutions.criteria` | **Only via RPC.** `miss` → `description`. |
| `hints[3]` | `task_explanations.hints` | **Only via `get_hint`.** |
| `solution[]` | `task_explanations.steps` | **Only via RPC.** |
| `mistakes[]` | `task_explanations.mistakes` | **Only via RPC.** |
| `why`, `nextTime`, `example`, `ai` | `task_explanations` (backend need: columns) | Examax's own help, revealed with the result. |

**Topic** (`CurriculumTopic` → `TopicDTO`): `id` ← `topics.key`, `chapterId` ← parent's `key`, `name` ← `topics.name`, `description` ← `topics.description`, `exams` ← `topic_exams` → `exams.code`, `concepts` ← child `topics` (kind = concept), `order` ← `sort_order`.

**Paper** (`Paper` → `PaperDTO`): `id` ← `papers.slug`, `exam`/`level` ← `exams`, `subject` ← `subjects.code`, `session` "Maj 2025" ← `papers.year` + `papers.session` + `held_on`, `minutes`, `formulaSheet`, `calculator` ← same-named columns, `source` = `cke` when `cke_code` is set.

---

## 5. Where each piece lives (BE1, 2026-12-18)

Every field of `DashboardState` (`lib/dashboard/types.ts`) and every `examax:*` browser key, checked against the code and examax-dev on 18 Dec 2026. "Op" is an operation of `POST /api/dashboard/me` (`MeOp`, `lib/dashboard/data/me.ts`), sent through the outbox in `lib/dashboard/sync.ts`.

- **Server**: the server holds it, and a new browser gets it.
- **Derived**: worked out from other server rows, never stored on its own.
- **Local on purpose**: stays in this browser, with the reason.
- **Gap**: made by the student or counted for them, and a new browser doesn't get it. The number points to the list below.

### The store

| Field | Where it lives | State |
| --- | --- | --- |
| `version`, `createdAt` | this browser's copy only | Local on purpose: describes the copy, not the student |
| `profile.firstName`, `.lastName` | `profiles.first_name`, `.last_name`; op `profile` | Server |
| `profile.email` | Supabase Auth, read from the session | Server |
| `profile.avatar` | `avatars` bucket + `profiles.avatar_path`; `/me/avatar` | Server |
| `profile.age` | this browser | Local on purpose: no age or birth date is stored (SCHEMA.md §1, "Minors") |
| `profile.source`, `.status` | `user_settings.discovery_source`, `.learner_status`; op `settings` | Server |
| `onboarding` | `profiles.onboarding_state`; op `profile`. Left midway: `profiles.onboarding_draft`; op `onboardingDraft` | Server |
| `tour`, `passkeyPrompt`, `aiIntro` | `user_settings.tour_state`, `.passkey_prompt_state`, `.ai_intro_state`; op `settings` | Server. No `ui_flags` column is needed |
| `plan`, `planKnown`, `planReadFailed` | `user_plans`, with a billing subscription winning (PAY4); read only. The two flags describe the last read | Server |
| `ai` | `my_ai_usage()`; read only | Server |
| `usage` | `ai_usage_daily`, written by `consume_ai_session` | Server, through `my_ai_usage()` (gap 3, fixed) |
| `profiles[]` | `exam_profiles`; ops `examProfile.put`, `.delete` | Server |
| `activeProfileId` | `profiles.active_exam_profile_id`; op `profile` | Server |
| `topicPrefs` | `user_topic_prefs`; op `prefs` (`set_topic_prefs`) | Server |
| `diagnosticsDone` | `my_diagnostics()` | Derived |
| `practices[]`: tasks, answers, points, times per answer, hints used, dates | `training_sessions`, `session_tasks`, `attempts`; `start_session`, `submit_attempt`, `get_hint`, `finish_session`. Back through `/me?parts=history`, 20 at a time; the numbers from `/me?parts=answers` | Server |
| `practices[].title`, `.origin`, `.reason`, `.templateId` | `training_sessions`; op `session.meta`, once, at the start | Server |
| `practices[].current` | the first task without an answer (`lib/dashboard/history.ts`) | Derived |
| `practices[].elapsedMs` | `training_sessions.elapsed_ms`; op `session.meta` | Server (gap 5, fixed) |
| `practices[].drafts` | `session_tasks.draft_text`; op `task.patch` | Server (gap 5, fixed) |
| `practices[].setup` | `training_sessions.filters` | Server: the builder's settings, sent with the start and never changed after (`lib/dashboard/setup.ts`) |
| `practices[].changes` | compared with mastery when the practice ends | Derived, shown once; not rebuilt on a new browser |
| Self-marked points (practices and simulations) | `attempts.points`, `marked_by`; op `selfMark` | Server. How the points were split between an answer's parts (`selfParts`) stays in this browser until after the launch |
| `templates[]` | `practice_templates`; ops `template.put`, `.plan` (Zaplanuj, on its own), `.delete` | Server, with the builder's settings in `filters.setup` |
| `simulations[]`: paper, deadline, status, answers, times | `training_sessions` (kind `simulation`) and its rows; a running one through `restoreRunningSitting` | Server |
| `simulations[].flagged` | `session_tasks.flagged`; op `task.patch` | Server (gap 4, fixed) |
| `simulations[].notes` | `simulation_notes`; ops `note.add`, `.delete` | Server (gap 4, fixed) |
| `simulations[].marks` | `session_tasks.marks` (at most 64 KB) | **Gap 4**: still to come, thinned and packed (`lib/dashboard/ink.ts`) |
| `simulations[].sealed` | this browser | Local on purpose: a sealed paper isn't started, so there is nothing to lose |
| `chats[]` and messages | `ai_chats`, `ai_messages`, written by the tutor route only; ops `chat.rename`, `message.update` (rating, report), `chat.delete`, `chats.clear`. Back through `/me?parts=chats`, 100 at a time, and `/me?parts=chat&id=` | Server. A conversation the local tutor answered (no AI key) has no row: local on purpose |
| `agents[]` | `tutor_agents`; ops `agent.create`, `.update`, `.delete` | Server (gap 6, fixed) |
| `routines[]` | nowhere | Local on purpose: "Wkrótce", nothing can be created |
| `memory[]` | `tutor_memory`; ops `memory.put`, `.delete`, `.clear` (Max only) | Server (gap 1, fixed) |
| `memoryDismissed[]` | `user_settings.memory_dismissed`; op `settings` | Server |
| `activity[]` | `activity_events`, written by triggers | Server, through `/me?parts=activity` (`my_activity`; gap 8, fixed) |
| `settings` (all of it, with `notifications`) | `user_settings`; op `settings` | Server |
| `security.*` | Supabase Auth. The fields in the store are preview data | Server (Auth). No app table |
| `pendingUpgrade` | this browser | Local on purpose: the onboarding's pick, read once. Only checkout changes a plan |

### Browser keys

| Key (`examax:` …) | What it holds | State |
| --- | --- | --- |
| `dashboard:v1[:<user>]`, `dashboard:owner` | the store's copy and whose it is | Local on purpose: a cache of the rows above |
| `dashboard:outbox:<user>`, `dashboard:pending-settings:<user>` | changes not yet sent | Local on purpose: emptied when they are |
| `dashboard:sync`, `dashboard:signed-out`, `dashboard:hops` (tab) | sync switch, sign-out signal, redirect loop guard | Local on purpose: about this browser |
| `dashboard:reports` | "Zgłoś" reports: a problem, a task, a tutor's answer | **Gap 9**: the student's words reach nobody |
| `dashboard:scratch:<session>` | Brudnopis pages | **Gap 10**: the student's work |
| `dashboard:essay-draft` | an unfinished essay | **Gap 10** |
| `dashboard:training-draft` | the training builder's unsaved choices | Local on purpose: not saved until the student saves or starts |
| `dashboard:diagnostic-banner` | the closed diagnostic banner | Local on purpose: a closed banner, shown again at worst |
| `dashboard:notifications-read`, `-cleared` | read marks for the local list | Local on purpose: used only without the server. Otherwise `notifications` through `/api/notify/inbox` |
| `dashboard:pending-share` (tab) | a share link opened before the onboarding | Local on purpose: one tab, used once |
| `onboarding-profile` (tab) | age and photo while Checkout is open | Local on purpose: removed on return; age is never stored |
| `stripe-synced`, `plan-change-processing` (tab), `checkout-opened` | the return from Stripe | Local on purpose: the plan itself is the server's |
| `ai-groups`, `zoom:*` (tab), `flash` (tab), `push:posted` (tab) | folded groups, paper zoom, a one-time notice, this device's push registration | Local on purpose: this screen or device |
| `cke:v1`, `cke:slots:v1`, `bank-papers:v1` | task and paper content | Local on purpose: a cache, filled again from the bank |
| `dev:*` | the dev panel | Development only |

Cookies: `examax-theme` (the panel's theme before the first paint; the setting itself is in `user_settings`) and `examax-entry-failed` (10 s, the loop guard). `examax-dev-*` and `examax-ai-test` are development only.

### The gaps, smallest first

Found by reading the code. Gaps 1, 3, 4 (flags and notes), 5, 6 and 8 were closed on 23 Dec 2026 (BE1-gaps, `20261223150000_be1_gaps`); the text below is how each one was. Proof: `tests/be1-gaps.spec.ts`, and `tests/be1-fresh-device.spec.ts` for the conversations.

1. **Memory never comes back (Max).** `/me?parts=core` skips `tutor_memory`, and the memory slice applies that empty list. So a note the tutor saved, or one made on another device, never appears in Pamięć AI. The browser also never learns that its own notes were saved: it sends them again on every load, which would bring back a note removed on another device. Fix: read `tutor_memory` with the core (at most 200 short rows). Until then "Wyczyść pamięć" stays enabled at "0 wpisów": the server may hold notes this browser doesn't show.
2. **Deleting chats: fixed 20 Dec 2026 (CHATS part 1).** "Wyczyść historię" (`chats.clear`, no profile id) deletes every chat of the student, whatever its exam profile. "Usuń rozmowę" sends `chat.delete` with the server's id (`Chat.remoteId`, kept from the `x-chat-id` header before the first word). The server goes first; this browser's copy goes only once it confirms. Writing in a chat deleted elsewhere gets `EX404 chat_not_found`, and the chat leaves that browser. Proof: `tests/e9b-privacy-clear.spec.ts`.
3. **Today's AI sessions are counted in the browser.** A new browser shows the full allowance and the server then refuses. Fix: take `usage` from `my_ai_usage()`, which the core already reads.
4. **Simulation flags, notes and pen marks.** Fix: send `task.patch`, `note.add` and `note.delete`; take flags and marks into `restoreRunningSitting`, and marks into the history. The marks need a size check before sending, since a request body is capped at 16 KB and the column at 64 KB.
5. **Open-answer drafts and the practice clock.** Fix: send `task.patch` and `session.meta` when typing pauses and when the practice is left.
6. **Custom tutors.** They never reach the server, so the AI route doesn't find them and answers as Korepetytor AI, without the student's purpose, tone and permissions. Fix: a slice like the saved trainings'.
7. **Chats on every device: fixed 20 Dec 2026 (CHATS part 2).** The server writes every message: `message.add` and `chat.put` are gone (`message.add` did store a forged tutor's reply), and a student has no insert on `ai_chats` or `ai_messages`.
   - **Saved at creation:** the title (the first message, 60 characters), the exam profile, the tutor and the task it is about, each only when it is the student's own; the purpose; and attachments with their message, as references with labels.
   - **Read back** (`lib/dashboard/chats.ts`): the newest 100 without messages after the core read, the next page at the list's end, one conversation's messages when it is opened. No live stream across devices.
   - **The server wins:** a conversation missing from a page that covers its creation date leaves the browser; an older one stays until its page is read.
   - **No profile:** conversations from before 20 Dec have none. They show in every profile; no backfill.
   - **Still only in the browser that saw them:** the follow-up chips, the steps, that a memory note was allowed but didn't fit, and "Zamknięta" after "Nowa rozmowa". The search covers the conversations opened in this browser.
   - **Removing an exam profile** goes to the server first and takes its conversations and saved trainings with it (on delete cascade). `training_sessions` stay, because the limits are counted from them, marked `profile_removed_at`: `my_history`, the mistakes, the weekly e-mail and the tutor's context leave them out. Rows from before 20 Dec aren't marked. BE2 erases them once their month is over.
   - Proof: `tests/be1-fresh-device.spec.ts`.
8. **Activity (Ostatnie).** Fix: read the newest page of `activity_events` there instead of the browser's list.
9. **Reports.** Where they go is the user's open decision. The contact form already has a "Zgłoszenie" route to `REPORT_INBOX`.
10. **Brudnopis and the essay draft.** The only gaps that need a new table (`scratchpad_pages`, `proposed-tables.sql` §12). Proposal: after the launch, unless the user wants them sooner.

**How many chats are kept (decided 20 Dec 2026).** 1,000 on every plan (`private.ai_limits`), only against abuse; a trigger on `ai_chats` deletes the oldest past it. No plan promises a number, and a downgrade deletes nothing.

**Message size on examax-dev (18 Dec):** 61 messages in 11 chats, 153 bytes of text on average (students 25, tutor 286; 95 % under 800) and about 270 bytes a row. Mostly test replies, so real ones will be longer; the column takes at most 8,000 characters.

---

## 6. Endpoints

Base: `/api/dashboard`. Development only; a production build answers `404` before reading anything. JSON in, JSON out, `Cache-Control: no-store`. Bodies over 16 KB → `EX413`.

### Development: the dashboard on examax-dev (B4, 2026-11-15)

- **Switch.** `DATA_SOURCE` (`lib/dashboard/data/source.ts`) is `"api"` only when `NODE_ENV === "development"`; production reads the local source. `apiSource` calls the routes for sessions (questions, tasks, attempts, hints, finish) and keeps topics, papers, oral prompts, roadmap and share codes on the local source until they have routes.
- **Every entry point starts through the bank (2026-11-15).** With the bank on (`BANK_ON` in `source.ts`), `useStartPractice` sends every start to `start_session`: a set of CKE tasks (a review of missed tasks, a practice run again through `useRestartPractice`) as `taskIds`, exactly those tasks in that order; a set from the sample bank (the diagnostic, an old local review, a library entry) as the bank's own pick for the same settings (the diagnostic at every level). A paper as a training ("Arkusz jako trening") starts through `POST /papers/:slug/start` with `as: "training"`. "Daj inny przykład" on a CKE task calls `POST /api/dashboard/sessions/[id]/similar` (`{ sessionTaskId }` → `{ task: TaskDTO | null }`, `add_session_task`), never the sample bank.
- **Routes answer only while the dashboard is on** (`lib/dashboard/enabled.ts`). Without the dev test student they serve the sample bank instead (the only case it is used).
- **Identity.** The RPCs need `auth.uid()`, so the routes call them as one test student on examax-dev, `dev-student@examax.test` (`pnpm cke:dev-student`; `--remove` deletes it). Its credentials live only in `.env.cke.local`, which Next.js never loads, read by `scripts/cke/env.ts`. `lib/dashboard/data/devBank.server.ts` signs in with no session persistence, no refresh and no cookie adapter: no `sb-*` cookie is read or set on the app's origin, and no response carries `Set-Cookie`. The student's token is held in server memory and renewed a minute before it expires.
- **Files.** The CSP allows images and media from the app's origin and production only, so `GET /files/[id]` streams a task's figure or recording same-origin: the path is looked up for the asset id, a 60-second URL is signed with the student's own JWT (the storage policy refuses files outside the student's sessions, `404`), and the bytes pass through, with `Range` for the audio. `TaskDTO.assets[].url`, `group.assets[].url` and `listening.audioUrl` point there.
- **IDs.** A practice keeps its own id; `lib/dashboard/bank/cke.ts` maps each task to the bank's session and session task and turns each `TaskDTO` into the app's `Question` (closed_single → choice; closed_multi → choice with several rows; true_false and match → a choice per part, `"P;F;P"` / `"E;D;C;F;A"`; numeric → numeric; open → open). The reveal fills the key, CKE's criteria and solution, and Examax's steps after the answer.
- **Open answers (decision a).** A CKE open answer is recorded as `{text}` and stays pending: no verdict, no "Ocena" card, no keyword grading; it counts as answered but not scored and doesn't touch mastery.
- **The reveal (2026-11-15).** After an answer the card reads: the result and points, "Poprawna odpowiedź" (closed: the letter and the option's text), then CKE's own sections where CKE gives more than a letter (zasady and criteria, the official solution or, for an open task, the model answer from `answer.model`, the transcript), then Examax's steps. A section with nothing in it is never drawn, and "Zobacz rozwiązanie" shows only when there is something behind it.
- **Official CKE only (2026-11-15).** With the dev bank on, a session holds CKE tasks only: fewer matches than asked is a shorter session, and a refusal reaches the builder's toast: `EX404 no_tasks` says "Nie ma jeszcze zadań dla tych ustawień.", anything else (`EX429`, a failure) "Nie udało się wczytać zadań. Spróbuj ponownie." Sample-bank tasks are never mixed in, and "Daj inny przykład" offers no sample sibling for a CKE task.
- **Proof.** No pre-answer response contains `answer`, `criteria`, `solution`, `hints`, `steps`, `mistakes`, `transcript_md` or `model` (68 tasks, three subjects). `pnpm build` then `grep -rlE "EXAMAX_DEV_|dev-student|examax\.test|devBank|nslmrkruladzrcdwjvyp|\.env\.cke\.local" .next --exclude-dir=dev --exclude-dir=cache` prints nothing (docs/private/production-rollout.md).

### `POST /questions` — start a session (`start_session`)

```json
{ "subject": "math", "exam": "matura", "level": "basic", "topicKeys": [], "difficulty": "mixed", "count": 10, "mode": "learning" }
```

Checks: `subject` ∈ math/polish/english, `exam` ∈ e8/matura, `level` ∈ basic/extended, `topicKeys` ≤ 50, `kinds` ⊆ `task_type`, `count` 1–60 (`PRACTICE_MAX`), `mode` ∈ learning/test/review/exam, `excludeIds` ≤ 200.

The builder's settings are optional: `papers`, `years`, `split`, `order`, `onlyNew` and `settings`. One reader checks them here, in a share link, in a saved training and in a session read back (`lib/dashboard/setup.ts`); a value it doesn't know is `EX422`. The app leaves the Pro ones out on Free, and `start_session` refuses them (`EX403 filters_not_in_plan`). `GET /topics/total` takes the same `types`, `papers`, `years` and `new=1`, so "Dostępne" is what a start delivers.

The route calls `start_session` without task ids and `p_filters = {exams, topic_keys, types, difficulty, count, exclude_ids}`: `exams` is `["e8"]` for E8, `["mp"]` for the matura basic level, and `["mp", "mr"]` for the extended level (formuła 2023: every maturzysta also sits the PP paper) or a matura student with no level yet. The database picks (SCHEMA.md §5): canonical published tasks only; never shown first, then shown in the last 30 days but not attempted, then attempted; their weakest topics first when no topic is chosen; a requested difficulty picks only that level, `mixed` spreads across the levels; newer papers; random. At most ceil(count/3) tasks come from one paper while other papers have candidates, and one task per group unless topics were asked for. The session comes back in sheet order: easy → medium → hard, then by task number. Fewer matches than asked is a shorter session; none is `EX404 no_tasks`. Then `get_session_tasks(sessionId)` returns the tasks. Limits: 20 starts a minute, 200 a day, at most 60 task ids per start (`EX422`), and the **practice limits per plan** (2026-11-20, SCHEMA.md §6, replacing the flat 300 new tasks a day):

| Plan | Questions per quiz | Quizzes per day | Questions per day |
| --- | --- | --- | --- |
| Free | 20 | 15 | 100 |
| Pro | 40 | 30 | 300 |
| Max | 60 | 50 | 600 |

More than the plan's per-quiz length (a count or task ids) is `EX422 quiz_too_long`; a whole paper as a training is exempt. Over the day's quizzes or questions (Europe/Warsaw) is `EX429 daily_quiz_limit` / `daily_question_limit`, with `resetsAt` (the next Warsaw midnight, ISO) on the error. Review mode is a review of verified mistakes only: `task_ids` that are each one of the student's wrong answers, otherwise `EX422 not_a_review_task`; it never counts. The route sends a "Powtórka" by topics (`mode: "review"` without task ids) as `learning`, so it counts like any practice. Simulations never count. "Daj inny przykład" (`add_session_task`) counts one more question in any session but a simulation, a review included, and is refused the same way. The app mirrors the same counts on the student's own practices (`lib/dashboard/limits.ts`), and every refusal shows one calm line: "Na dziś to wszystko. Limit wraca o 00:00." with a "Powtórz błędy" link, or "W planie {Plan} trening ma do {n} zadań." (`components/dashboard/PracticeLimit.tsx`).

```json
{
  "sessionId": "d4848c49-b45c-4e5d-83d3-73be52a23cd7",
  "tasks": [
    {
      "id": "m-percent-points",
      "sessionTaskId": "d4848c49-…:m-percent-points",
      "number": "1",
      "type": "closed_single",
      "contentMd": "Oprocentowanie lokaty wzrosło z 4% do 5%. O ile procent wzrosło oprocentowanie?",
      "choices": [{ "key": "A", "md": "5%" }, { "key": "B", "md": "25%" }, { "key": "C", "md": "1%" }, { "key": "D", "md": "20%" }],
      "answerSpec": null,
      "maxPoints": 1,
      "difficulty": "medium",
      "topicKeys": ["math.liczby.procenty"],
      "source": null,
      "group": null,
      "assets": []
    }
  ]
}
```

From the database, `get_session_tasks` returns per task (snake_case; the route maps it to `TaskDTO`): `session_task_id`, `position`, `revealed`, `id`, `number`, `type`, `content_md`, `choices`, `answer_spec`, `max_points`, `difficulty` (`easy` | `medium` | `hard`, effort), `topic_keys` (primary first), `requirements` (`[{code, description}]`, CKE's wymagania), `source` (`{paper_slug, source_kind, cke_code, year, page}`), `group` (`{label, intro_md, assets}`), `assets` (`[{id, position, kind: "figure" | "audio", alt, width, height}]`).

- **Source line** (`source_kind` → label): `exam` "Arkusz CKE", `probny` "Arkusz próbny CKE", `diagnostyczny` "Arkusz diagnostyczny CKE", `pokazowy` "Arkusz pokazowy CKE", `informator` "Informator CKE", `zbior` "Zbiór zadań CKE", then the symbol or year and "zad. N".
- **Files** (figures and recordings): the route signs a URL for 60–300 seconds with the student's own session (never the secret key). Storage allows it only for a task in one of the student's own sessions. `TaskDTO.listening.audioUrl` is such a URL; the transcript is never in `TaskDTO` before the result.


- **History in any browser (H1, 15 Dec 2026).** `GET /me?parts=history[&before=<started_at>]` → `{ sessions: MeSession[], tasks: { [taskId]: TaskDTO without sessionTaskId }, next: string | null }` from `history_page(20, before)` (SCHEMA.md §5). The app reads the first page after the core snapshot (a second request, so the first paint never waits) and the next one when Ostatnia praca reaches its end; `next` is null on the last page. Each session becomes a practice or a handed-in sitting (`lib/dashboard/history.ts`): its id is the server session's, a practice already here with that bank session is merged (its own fields win), sample-bank and never-sent practices stay as they are. A restored practice keeps each task's `sessionTaskId` (`sessionTasks`), so a self-mark reaches that session's row even when a newer session holds the same task. Delivered tasks carry content; a task never delivered is a slot (no content, no solution), shown as "bez odpowiedzi". Reading records nothing. A new bank practice sends `session.meta` (title, origin, reason, template) once, so it restores under its own name; one without a title gets the builder's own name for its subject and topics.
- **Reads in parts (LOAD, 21 Dec 2026).** No screen reads the whole history any more.
  - **Numbers:** `GET /me?parts=answers` → `{ userId, answers: MeAnswers }`, once a page load beside the core. `lib/dashboard/answers.ts` unpacks and keeps it (per account, for offline); `answerLog` and `sessionLog` (engine) are the only places the numbers are counted from: the server's answers plus what this browser did after that read, matched by bank session and task. A session without an exam profile counts for the student's first one.
  - **Solutions:** `GET /sessions/{id}/solutions` → `{ solutions: { [taskId]: RevealDTO } }`, asked once when a report, a review or a practice taken up again opens and this browser lacks them (`lib/dashboard/solutions.ts`). Kept for offline; never opened and offline: one line.
  - **One session:** `GET /me?parts=history&ids=<id,…>` (up to 20) for a report opened by its address or the tasks behind a list of answers. `GET /me?parts=sitting`: the sitting still open.
  - **Kept by the browser:** a task's picture or recording (`/files/{id}`) for a day, privately and tied to the session cookie; everything else is `no-store`.
  - `GET /me` without parts (sessions with solutions, up to 100) is read by tests only.
- **Diagnostic and exam profile (5b, 14 Dec 2026).** `QuestionsRequest` also takes `diagnostic?: true` and `examProfileId?: string`. Every start sends the active exam profile; the route maps it to the server's id (`serverId`) and passes `p_exam_profile_id` (a profile not on the server yet, `EX403`, starts without it). `diagnostic: true` (test mode, `topicKeys` = the subject's roadmap in its order, 1–50) sets `filters.diagnostic`: `start_session` then picks with `private.pick_diagnostic` (one official easy or medium task per topic, a closed one where the topic has one, the repeats rule, at most `count`) and stores the session with `origin = 'diagnostic'`. `/me` (core) returns `diagnostics: [{ profileId, subject }]` from `my_diagnostics()`, the completed diagnostic sessions; the app adds them to `diagnosticsDone` and shows the next subject's diagnostic on Start until each subject has one.

### `POST /attempts` — `submit_attempt`

```json
{ "sessionTaskId": "s1:m-geo-n", "answer": { "values": [54], "ordered": false }, "answerRaw": "54", "timeMs": 30000 }
```

Checks: the answer is an object ≤ 8 KB (`EX413`), `answerRaw` ≤ 5000 characters (`EX413`), `timeMs` ≥ 0.

```json
{ "status": "graded", "correct": true, "points": 1, "maxPoints": 1,
  "reveal": { "answer": { "values": [54], "ordered": false }, "criteria": null, "officialSolutionMd": null,
              "steps": ["(3)³ = 27.", "a₄ = 2 · 27 = 54."], "mistakes": ["Podnoszenie do potęgi n zamiast n − 1.", "…"], "explanationMd": null,
              "whyMd": "…", "nextTimeMd": "…", "writtenBy": "examax", "transcriptMd": null,
              "also": [{ "paperSlug": "matura-informator-2024-mat-pp", "sourceKind": "informator", "ckeCode": null, "year": 2024, "number": "12" }] } }
```

Learning mode is **one try**: the first answer, right or wrong, is final and reveals. A second answer to the task is `EX410`. There is no `retry` field any more. `whyMd`, `nextTimeMd` and the steps are Examax's (`writtenBy: "examax"`); `answer`, `criteria` and `officialSolutionMd` are CKE's. `also` lists the other papers where CKE printed the same task ("Także: Informator CKE 2024, zad. 12").

Test and exam mode return `{ "status": "saved" }`. Open answers return `{ "status": "awaiting_marking", "reveal": … }`. The dev route has no sessions and grades as learning; `submit_attempt` reads the session's own mode.

### `POST /hints` — `get_hint`

```json
{ "sessionTaskId": "s1:m-geo-n", "n": 1 }
```

```json
{ "n": 1, "text": "Każdy kolejny wyraz powstaje przez pomnożenie poprzedniego przez q." }
```

### `GET /topics?subject=english&exam=e8&level=basic`

Returns `TopicDTO[]`: each chapter, then its topics, within the exam.

```json
[
  { "key": "english.czasy", "kind": "chapter", "subject": "english", "parentKey": null, "name": "Czasy", "description": null, "sortOrder": 0, "exams": [], "concepts": [] },
  { "key": "english.czasy.present-simple-i-continuous", "kind": "topic", "subject": "english", "parentKey": "english.czasy", "name": "Present Simple i Continuous", "description": "Czynności stałe i dziejące się teraz — forma, użycie i określenia czasu.", "sortOrder": 1, "exams": ["e8", "mp"], "concepts": ["Czynności stałe", "Czynności teraz"] }
]
```

### `GET /papers?exam=&subject=` — the papers (`list_papers`)

`PaperDTO[]`, newest first: the published papers with at least one published task. `exam` is `e8`, `matura` (PP and PR: the extended level) or `mp` (PP only: the basic level; the client sends it from `getPapers({ exam: "matura", level: "basic" })`), `subject` `math`, `polish` or `english` (anything else `EX422`). `taskCount` and `pointsTotal` count the published tasks; `simulation` is true only for an exam paper with every task published, so a paper with a task on the audit list is training-only and never offered as a simulation. While the bank is on the sample papers never show; the route serves them only while the dev test student isn't set up. The client registers each CKE paper (`registerBankPapers`, kept in the browser) so a sitting or its report opens before the list loads.

### `POST /papers/:slug/start` — a paper started (`start_session` with `paper_id`)

Request `{ as: "simulation" | "training" }`, response `QuestionsResponse`. The slug is looked up in `list_papers`, so only a paper the student can see starts.

- **`simulation`**: `start_session(kind => 'simulation', mode => 'exam')`, called when the student breaks the seal ("Rozpocznij egzamin"), so the official time starts on both sides together; the client keeps a deadline taken as the request left, never later than the database's. A paper that isn't a whole exam paper is `EX409 paper_incomplete`. Answers are saved with `submit_attempt` (pending, ungraded; the last one counts) shortly after the student stops changing them; after the deadline the database takes nothing more (`EX410`). Handing in (or the time running out, also while no page was open) saves the last answers, calls `POST /sessions/:id/finish`, and grades the sitting here against the revealed keys; an open answer waits for marking and stays out of the score. No hints and no tutor in a sitting.
- **`training`**: `start_session(kind => 'practice', mode => 'test', paper_id)`: the paper's published tasks in its order, no clock; then a practice like any other.

### `POST /tutor` — Korepetytor AI (B3, 2026-11-21; development only)

`app/api/dashboard/tutor/route.dev.ts`, through the AI SDK and the Vercel AI Gateway (`lib/ai/gateway.server.ts`): `AI_GATEWAY_API_KEY` and `AI_MODEL` ("provider/model"), both server-only. **Without them** every call answers `503 {"code":"EX503","message":"ai_unavailable"}` and the app keeps the local tutor (`lib/dashboard/tutor.ts`) without any change for the student; the app probes once (`{ "probe": true }` → 204 or 503, `lib/dashboard/ai/remote.ts`).

- **Request** (same origin, ≤ 16 KB, rate-limited per IP and per student): `{ "chatId": uuid | null, "message": string ≤ 2 000 }` and nothing else (extra keys are `EX422`). The server loads the history (the plan's newest `history_messages` word for word within its `input_tokens_per_message`, older turns as `ai_chats.summary`; SCHEMA §4c), the plan, the limits, the agent and the student's data itself; the client never sends a system prompt, a plan, limits or anyone's id.
- **A new chat** (`chatId: null`) opens a study session: `consume_ai_session()` (`EX429 ai_daily_limit` or `ai_monthly_limit`, with `resetsAt`). Before each call: the plan's messages per session (`EX410 message_limit`), the global daily ceiling (`EX429 ai_token_limit`), the month's token budget (`EX429 ai_monthly_limit`, `resetsAt` the 1st, 00:00 Warsaw) and the session's context budget (`EX410 context_full`); a closed session is `EX410 session_closed`. The numbers live in `private.plan_settings` (SCHEMA.md §4c, 29 Nov). The /me snapshot carries `ai` (`my_ai_usage()`: each plan's sessions and messages, the month as a percentage, never tokens); `GET /me?parts=ai` reads only `{ plan, ai }`.
- **Reply**: NDJSON, `{"t":"text","v":…}` lines, then `{"t":"done","chatId","proposal"?}` (or `{"t":"error"}`). The student's message and the reply are stored in `ai_chats` / `ai_messages` (the reply's `tokens_est` is the provider's real output usage; input + output go to `ai_usage_daily.tokens_used`). Logs carry ids and token counts only.
- **Since 20 Dec 2026**: the done line carries `asks: [{ item, kind, state, proposal? | text? }]` (up to three, one of each kind) and `suggestions`; a tool starting sends `{"t":"tool","name"}`. The click sends `{ chatId, consent: { id, item, allow, remember } }`; the tutor goes on after the last answer. `{ chatId, step: { id, n } }` opens a step of an allowed course: written once, then the same words with no model call (`whole: true`); a stopped one is written again. Steps open in a session that has ended, never past the month's tokens or in a chat the guard closed. `{ chatId, stop: true }` ends the reply being written.
- **During a practice exam** (AI2-LAST, 23 Dec 2026): while the student has a sitting in progress whose deadline hasn't passed, a message, a course's step not written yet and the builder's chat answer `409 {"code":"EX409","message":"simulation_running"}`, before a conversation is opened, so nothing is counted. A click in the pane is settled with no reply after it. The self-harm line still answers. The app shows "Trwa symulacja. Korepetytor wróci, gdy oddasz arkusz." and puts the question back.
- **`propose_simulation`** (AI2-LAST): an ask of kind `simulation`, `proposal: { slug, title, subject, minutes, points }`, picked by the server from `list_papers` for the student's exam, level and subjects, never past `simulation_usage`. Asked every time: `remember` is ignored. The click reads both again, and the settled line carries `simulation`: the slug whose start dialog the app opens, or null with one line of why not. Nothing is started.
- **Tools** (`lib/ai/tools.server.ts`; an agent's permissions decide which are offered): `get_student_summary` (read-only: exam, level, date, plan, the 5 weakest topics over 30 days by accuracy over ≥ 3 answers, mistakes to review, what's left today; first name only), `propose_training` (zod-checked against `topic_task_counts` > 0 and the plan's per-quiz length; a **proposal** only, shown as the proposal card, started by the student's click through `start_session`), `save_memory` (Max only, cap 200), `get_task_help` (a task of the student's own session that is already answered: the key never before the answer), `request_history` (the history only with consent), `propose_roadmap_change` (E6: one change, checked against the curriculum, shown as the "Tak, zmień" confirm card on the done line's `roadmap`; nothing changes until the student says yes; a tutor without the "plan" permission gets a refusal and no card). One model for every plan, zero data retention on every call (`lib/ai/gateway.server.ts`); each call carries the plan's reply cap and tool steps. The instructions live on the server (`lib/ai/prompt.ts`): guide, don't solve; the answer only on the 4th direct request; CKE subjects only; Polish.
- **Scope now**: every conversation goes through the route when the key is set: Korepetytor AI, custom tutors (`agentId`), the builder's chat (`purpose: "builder"`) and a task's chat (its task as `attachment`). "Wyjaśnij z AI" shows the stored Examax explanation (no model call, no session charge) with "Zapytaj Korepetytora" into the task's chat.
- **Test mode is the default in development** (22 Dec 2026). The dev panel's "Prawdziwy model AI" (`components/dev/AiHealth.tsx`) sets the session cookie `examax-ai-real` to a moment one hour ahead, and only until then the paid model answers; production ignores it (`lib/ai/testTags.ts`). Otherwise the route uses the scripted model (`lib/ai/testModel.server.ts`), with or without a key, counts no tokens and keeps the limits. A hashtag picks the scenario (`#approve`, `#permission`, `#random`, `#bad`, `#inappropriate`, `#limit`, `#memory`, `#tool`, `#roadmap`) and is stripped before the message is saved. A production build contains none of it.
- **Tests**: `pnpm ai:mock` (the AI SDK's mock model: a tool call becomes a proposal, nothing starts, refusals, limits, no key), `tests/tutor.spec.ts` (503, the body whitelist, the local tutor without a key, the proposal card waiting for the click) and `tests/e6-ai.spec.ts` (the test-mode scenarios, the roadmap card, the explanation, the builder rows).

### Billing: `/api/stripe/*` (PAY, 13 Dec)

Same origin, rate-limited per IP and per user; the customer always comes from the signed-in user, never from the request. With checkout off every route is `404`.

| Route | In | Out |
| --- | --- | --- |
| `POST /api/stripe/current-plan` | nothing | `{ plan, status, periodEnd, cancelAtPeriodEnd }`; `status` is `"active" \| "trialing" \| "past_due"` (`past_due` shows "Płatność nie powiodła się. Zaktualizuj kartę.") or null on Free; `{ plan: null }` signed out or on a failed read. With `BILLING_DB_ENABLED` the stored row answers first. |
| `POST /api/stripe/create-portal-session` | `{ flow?: "home" \| "update" \| "payment" }` (≤ 1 KB; anything else or no body is `home`) | `{ url }` of a Customer Portal session in Polish: `update` opens the subscription's plan switch, `payment` the card update; `404` with no customer. |
| `POST /api/stripe/confirm-checkout` | `{ sessionId }`, the onboarding's return (sandbox keys only for now) | `{ status: "paid" \| "pending", plan, period }` or `{ status: "refused" \| "ended" }`. Only a `200` is an answer; anything else means not known yet, and the page asks again. |
| `POST /api/stripe/sync` | `{ reason: "return" \| "session" }` | `{ result, change }`: the student's subscriptions stored as Stripe has them now. A customer that wasn't stored is looked up by the student's id, never by e-mail alone. |
| `POST /api/stripe/invoices` | nothing | `{ invoices }`, newest first; `401` signed out. |
| `GET /api/stripe/invoices/<id>/pdf` | the invoice id in the path | The owner's invoice streamed from Stripe as `attachment; filename="Faktura-Examax-<numer>.pdf"`, `no-store`; anyone else's id or a missing one `404`, signed out `401`, a Stripe failure `502`. A plain GET, so Faktury can link it. |

### `search_tasks(q, subject?, exam?, limit ≤ 20)` (not yet a route)

Signed-in only, 30 a minute (`EX429`); `q` is 2–200 characters. Returns published, canonical tasks: `[{id, number, source: {paper_slug, source_kind, cke_code, year}, snippet, topic: {key, name}, difficulty}]`. Never an answer.

### Saved tasks (not yet a route)

`saved_tasks` is the student's own table (RLS): select, insert, delete and update of `note` (≤ 500 characters). A task can be saved only after it was served in one of the student's sessions.

### Named, not built (the backend adds them; `apiSource` already calls them)

| Method | Route |
| --- | --- |
| `getTasks` | `GET /sessions/:id/tasks` |
| `finishSession` | `POST /sessions/:id/finish` |
| `getOralPrompts` | `GET /oral-prompts?subject=` |
| `getRoadmap` | `GET /roadmap?subject=` |
| `findTrainingByCode` | `GET /share-codes/:code` |

### Errors

Every refusal is `{ "code": "EX4xx", "message": "…" }`, with the matching HTTP status; the daily practice limits add `"resetsAt": "<ISO>"` (from the database error's DETAIL, `{"resets_at": …}`). The codes are SCHEMA.md §1's:

| Code | Meaning |
| --- | --- |
| `EX401` | Not signed in. |
| `EX403` | Not the caller's row. |
| `EX404` | Unknown or unpublished. |
| `EX409` | Task locked by a simulation. From `POST /tutor`: `simulation_running`, or `step_opening`. |
| `EX410` | Past the deadline, or the session is finished. |
| `EX413` | Over a size limit. |
| `EX422` | Invalid input. |
| `EX429` | Rate limit. |

On the client, `apiSource` turns these into `DataError(code, message, resetsAt?)`. A network failure is `DataError("NETWORK")`.

---

## 7. In the views

`useData(fn, deps, cacheKey)` gives each view `loading | ready | error`. Loading shows a skeleton shaped like the content, with a 1.2s pulse that stays still under reduced motion. An error shows "Nie udało się wczytać." with "Spróbuj ponownie". Content that doesn't change under the student (topics, papers, prompts, a session's tasks) is cached for the visit, so going back opens at once.

| Fetch point | Method | While loading / on error |
| --- | --- | --- |
| Starting a practice: "Nowy trening", library, recommendations (`useStartPractice`) | `getQuestions` | The current page stays; a failure shows the error toast. |
| Session page | `getTasks` | `QuestionSkeleton` / `DataErrorLine` |
| "Sprawdź", "Dalej", "Zakończ test" | `submitAttempt` | A second press is ignored while it's sending. |
| "Podpowiedź" | `getHint` | |
| Hand-in | `finishSession` | |
| Subject page "Działy", Roadmap › Działy | `getTopics` | `TopicRowsSkeleton` |
| Symulacje list | `getPapers` | `PaperCardsSkeleton` |
| Matura ustna drill | `getOralPrompts` | Inline skeleton lines |

**Still local by design until the switch:** the session draws each question through `getQuestion`; in development a CKE task comes from the bank's `TaskDTO` (§6, "Development") and a sample task from the local bank. Grading, hints and results are recorded by the store after the source confirms; for a CKE task the store grades against the key the bank revealed (test mode: at hand-in). Topic rows merge the student's stats locally. The papers list draws each paper from its local record by slug. Each of these is one step in the checklist below.

**Dev panel** (localhost, "Dane"): "Wolne dane" delays every local read by 1.2s; "Błąd danych" makes every read fail. Use them to review skeletons and the retry line.

---

## 8. Backend needs (gaps, not built)

1. **Study sessions, daily and weekly.** *Built 2026-11-21 (SCHEMA.md §4a, `consume_ai_session()`); kept here for the record.* `consume_ai_question()` was daily-only and counted questions. The app now counts study sessions, with:
   - Free: 3 a day.
   - Pro: 10 a day and 40 a week (placeholder).
   - Max: 30 a day and 120 a week (placeholder).

   It needs `consume_ai_session()`. The function locks the user's daily and weekly rows, refuses with `EX429` when either is spent, and returns `{ left, by: "day" | "week" }`. Day and week are counted in Europe/Warsaw, with weeks starting on Monday. The limits come from one server-side copy of `PLAN_LIMITS` (`sessionsDaily`, `sessionsWeekly`). Rename `ai_usage_daily.questions_used` → `sessions_used`. Add `ai_usage_weekly` (proposed §8).
2. **Context budget per session.** *Built 2026-11-21: `ai_chats.context_budget` and the message trigger close the session at the budget.* Free 1600, Pro 8000, Max 24000 estimated tokens. The tutor RPC adds each message's `tokens_est` to `ai_chats.context_used` and closes the session at the budget. The estimate formula is `engine.estimateTokens`; the server should use the model's real count.
3. ~~**One try in learning mode.**~~ Done (2026-11-14): `submit_attempt` reveals on the first answer.
4. **"Text" answers.** These are a word or phrase checked against accepted forms. They have no `task_type` with an SQL grader; today they map to `open_short` (marked later). They need either `closed_text` with an `{accepted: [...]}` key and a case- and diacritic-tolerant comparison, or marking.
5. **Share codes.** Covered by `training_share_codes` and `get_shared_training` (proposed §5). Code lookups need a rate limit, e.g. 20 a minute per user, because 6-character codes can be guessed. Until the backend exists, codes work in the same browser only; the share link works for anyone.
6. **Oral prompts and audio.** `oral_prompts` (proposed §14), and a private `oral-audio` bucket behind a same-origin route if recordings are added. The student is never recorded.
7. ~~**Listening audio.**~~ Done (2026-11-14): `kind = 'audio'` assets in the private `task-audio` bucket, signed URLs for the student's own session tasks, transcripts in the locked `task_group_transcripts`.
8. **Passkey prompt flag.** `user_settings.passkey_prompt_state` (proposed §1); the passkey itself is Auth's.
9. **Examax help columns.** Added (2026-11-14): `why_md`, `next_time_md`, `tutor_notes` (`{key_idea, prerequisites, ask_first}`, for the tutor only) and `written_by`. `example` has no column yet.
10. **"Daj inny przykład".** Add `addSessionTask(sessionId, afterTaskId)` to `DataSource` over `add_session_task`.
11. **Practice fields.** Covered by `training_sessions` / `session_tasks` columns (proposed §3).
12. **Minors.** The onboarding asks for a last name and age; SCHEMA.md stores neither. The user decides whether to stop asking or to change the rule.

---

## 9. How to switch to the backend

1. Apply SCHEMA.md's migrations and the approved parts of `proposed-tables.sql` (as migrations, with pgTAP tests and advisors).
2. Implement the routes in `app/api/dashboard/*` against the RPCs, using the publishable key with the student's session (`lib/db/server.ts`). Keep the checks in `map.ts` as the early checks. Add the six named routes (§6). Replace each route's `devOnly()` guard with the session check once the dashboard ships. *Development (B4): the session routes exist as `route.dev.ts` against examax-dev as the test student; for production they become `route.ts` with the student's own session instead of `devBank.server.ts`.*
3. In `lib/dashboard/data/source.ts`, set `DATA_SOURCE = "api"`. *Development: done; production still `"local"`.*
4. Render from DTOs: the session view draws `TaskDTO` (Markdown and figures) instead of `getQuestion`, and shows `AttemptResult.reveal` instead of local grading. The papers list draws `PaperDTO`. *Development: CKE tasks render from `TaskDTO` through `getQuestion` (lib/dashboard/bank/cke.ts) with the reveal; the papers list is still local.*
5. Move each store slice to its table (section 5), one at a time: settings, then templates and share codes, then chats, then the rest. The store becomes a cache of server rows.
6. Remove the sample bank from the client bundle once nothing imports `getQuestion` there.
7. Check: `pnpm typecheck`, `pnpm lint`, `pnpm test`; no solution in any pre-attempt response (`curl` each route); RLS tests that one student can't read another's rows; the dev panel's slow and error modes still show skeletons and the retry line.

### 9.1 Progress on every device: the plan (C11, 2026-11-21; plan only, no code yet)

The aim: everything the dashboard shows lives in Supabase, so a student who signs in anywhere sees the same progress. The real version needs our tables on Main, which is the user's decision (production-rollout.md, B5). Until then examax-dev holds them and the browser holds the student's copy.

**Store slices → tables and RPCs, in migration order.** Each step ships on its own: the slice reads and writes the server, and the local copy becomes its cache.

| # | Slice (`DashboardState`) | Table / RPC | Already on dev |
| --- | --- | --- | --- |
| 1 | `settings`, `tour`, `passkeyPrompt`, `aiIntro`, `profile.source`, `profile.status` | `user_settings` (select, column update) | yes (B1) |
| 2 | `profile.firstName`, `onboarding`, `profiles[]`, `activeProfileId` | `profiles`, `exam_profiles` (insert / update / delete own) | yes |
| 3 | `practices[]` (sessions, answers, hints, position, clock, drafts) | `start_session`, `get_session_tasks`, `submit_attempt`, `get_hint`, `add_session_task`, `finish_session`; the proposal §3 columns (`title`, `origin`, `reason`, `assist`, `current_position`, `elapsed_ms`, `draft_text`) | RPCs yes; §3 columns no |
| 4 | `templates[]` | `practice_templates` (≤ 50, direct insert) | yes (B1) |
| 5 | `chats[]`, `messages[]`, `agents[]`, `usage` | `ai_chats` / `ai_messages` (server-written, the tutor route), `tutor_agents` + `create_tutor_agent`, `consume_ai_session`, `ai_usage_daily` / `ai_usage_weekly` | yes (B1, B3) |
| 6 | `memory[]` | `tutor_memory` + `put_memory` (`memory.put` / `memory.delete`, E6) / `add_memory` / `save_memory` | yes (B1, E6) |
| 7 | `simulations[]` (sittings, notes, marks) | `start_session(kind 'simulation')` + `finish_session`; `simulation_notes`, `simulation_marks` (proposal §13) | sittings yes; notes and marks no |
| 8 | `activity[]` | `activity_events` (read-only; written by RPCs and triggers) | table yes; writers no |
| — | `topicPrefs` | `user_topic_prefs` (proposal §2) | no |

#### 9.1.1 Inventory: every piece of per-user data (E0, 2026-11-21)

> As it was on 21 Nov, kept for the decisions P1–P9. What holds today is in §5.

Checked against the code (`lib/dashboard/types.ts`, the store, every `examax:*` browser key) and examax-dev (columns, functions and row counts on 21 Nov). Dev today: `profiles` 2, `user_settings` 2, `user_plans` 2, `training_sessions` 99, `session_tasks` 1 753, `attempts` 739, `user_topic_mastery` 36; every other per-user table 0. **S** = stored, **D** = derived (one RPC per view, never stored), **L** = stays in the browser.

| # | Data the UI shows or keeps | (a) Today | (b) Table.column / RPC | (c) | (d) On dev | (e) Gap |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | First name | store `profile.firstName` | `profiles.first_name` | S | yes | write path (E2) |
| 2 | Last name (optional), age | store `profile.lastName/age` | `profiles.last_name` (optional, ≤ 60); age not stored (SCHEMA §1) | S | yes | none for the last name (E9b); age stays unstored |
| 3 | Photo | store `profile.avatar` (data URL) | `profiles.avatar_path` + private `avatars` bucket | S | no | column + bucket (E1) |
| 4 | E-mail, passkeys, providers, password date, sessions/logins | store `profile.email`, `security.*` (preview data) | Supabase Auth | — | auth | auth-owned; off limits here |
| 5 | Discovery source, learner status | store `profile.source/status` | `user_settings.discovery_source`, `learner_status` | S | yes | write path |
| 6 | Onboarding, tour, passkey prompt, AI intro states | store | `profiles.onboarding_state`; `user_settings.tour_state`, `passkey_prompt_state`, `ai_intro_state` | S | yes | write path |
| 7 | Plan | store `plan` (dev "Dane" switch) | `user_plans.plan` (webhook-written) | S | yes | the app reads the local copy; read from the server |
| 8 | Subscription (renewal, cancel at period end, a scheduled plan change), invoices | `/api/stripe/current-plan`, `/api/stripe/invoices` | `subscriptions`, `billing_customers` (behind `BILLING_DB_ENABLED`); invoices stay in Stripe | S | tables yes, 0 rows | none for dev; Main is B5 |
| 9 | Exam profiles (exam, level, subjects, date, pace, confidence) | store `profiles[]` | `exam_profiles.*` | S | yes, 0 rows | write path |
| 10 | Extended subject (D2) | store `profiles[].extendedSubject` | `exam_profiles.extended_subject` | S | no | column (E1) |
| 11 | Active profile | store `activeProfileId` | `profiles.active_exam_profile_id` | S | yes | write path |
| 12 | Roadmap edits (familiar, lesson done, removed, added, priority) | store `topicPrefs` | `user_topic_prefs` (proposal §2) | S | no | table (E1) |
| 13 | Settings (appearance, help, AI, defaults, reminders, notifications, text size, motion, daily goal) | store `settings` | `user_settings.*`, one column each; `notifications` capped jsonb | S | yes | write path |
| 14 | Practices: subject, filters, mode, tasks in order, status, dates | store `practices[]` + the bank (dev already starts every practice through `start_session`) | `training_sessions`, `session_tasks` | S | yes | none |
| 15 | Practice title, origin, reason, AI assist, position, clock, template | store `practices[]` | `training_sessions.title`, `origin`, `reason`, `assist`, `current_position`, `elapsed_ms`, `template_id` | S | no | columns (E1; `template_id` was not on the expected list) |
| 16 | Practice level (D2 "Poziom egzaminu") | store `practices[].level` | `training_sessions.filters ->> exams` (already sent) | S | yes | none |
| 17 | Answers: value, right, points, hints, AI used, time | store `answers` + `submit_attempt` | `attempts.answer_raw`, `correct`, `points`, `hints_used`, `tutor_used`, `time_ms` | S | yes | none |
| 18 | Self-marked CKE open answers (Obliczenia, essays) | store `answers[].self` only | `attempts.points`, `marked_by = 'self'` | S | column yes | **no RPC**: a `self_mark(attempt, points)` within the task's max points (E1) |
| 19 | Open-answer drafts in a practice | store `practices[].drafts` | `session_tasks.draft_text` | S | no | column (E1) |
| 20 | Tasks added ("Daj inny przykład") | store `practices[].added` | `session_tasks.added` | S | yes | none |
| 21 | Topic changes after a practice ("Opanowany" …) | store `practices[].changes` | from `user_topic_mastery` before/after | D | — | the report's RPC (E3) |
| 22 | Saved trainings (Zapisane) | store `templates[]` | `practice_templates` (≤ 50) | S | yes, 0 rows | write path |
| 23 | Simulations: paper, tasks, deadline, status, answers, time per task, flags, position | store `simulations[]` + `start_session(kind 'simulation')` | `training_sessions` (kind simulation), `session_tasks.flagged`, `attempts.time_ms`, `current_position` | S | yes (except position) | write path; `current_position` (E1) |
| 24 | Sealed sitting (not yet opened) | store `simulations[].sealed` | `training_sessions.started_at` null until opened | S | no | column rule (E1) |
| 25 | Simulation notes | store `simulations[].notes` | `simulation_notes` (proposal §13) | S | no | E1 |
| 26 | Simulation pen marks | store `simulations[].marks` | `session_tasks.marks` (P4), or `simulation_marks` (proposal §13) | S | no | E1 |
| 27 | Simulations used ("Arkusze": Free 1 in total, Pro 4 a month, Max unlimited) | counted locally (`simulationsUsed`) | `start_session` enforces; a usage RPC returns used / limit / reset | D | no | limit + RPC (E1) |
| 28 | Chats: title, agent, profile, the task it is about, study session, budget | store `chats[]` | `ai_chats.*` (`context_session_task_id`, `session_started_at`, `context_used`, `context_budget`) | S | yes, 0 rows | write path; `purpose` ('builder') missing (E1) |
| 29 | Messages: text, role, attachments, steps, suggestions, action and its state, feedback, report | store `chats[].messages[]`; the B3 route writes the server | `ai_messages.*` | S | yes, 0 rows | write path for local-tutor replies, the builder chat, "Wyjaśnij z AI" and custom tutors (E2). No `source` column needed: a local reply is `tokens_est = 0` |
| 30 | Custom tutors | store `agents[]` | `tutor_agents` + `create_tutor_agent` | S | yes, 0 rows | write path |
| 31 | AI sessions used today / this week, tokens today | store `usage` | `ai_usage_daily`, `ai_usage_weekly`, `consume_ai_session` | S | yes | read from the server; see P2 |
| 32 | Pamięć AI (the student's own items) | store `memory[]` (source 'user') | `tutor_memory` + `add_memory` | S | yes, 0 rows | write path; ⚠ caps disagree, see below |
| 33 | Auto memory (facts from the profile and results) | store `memory[]` (source 'auto'), rebuilt by `syncMemory` | derived from rows 9–31 | D | — | see P1 |
| 34 | Auto memory the student removed | store `memoryDismissed[]` | `user_settings.memory_dismissed text[]` (P1) | S | no | E1 |
| 35 | Activity feed | store `activity[]` | `activity_events` (writers: RPCs and triggers) | S | table yes, 0 rows | writers (E1) |
| 36 | Notifications read / cleared | `examax:dashboard:notifications-read/-cleared` | `user_settings.notifications_seen_at` (P6) | S | no | E1 if accepted |
| 37 | "Zgłoś" reports | `examax:dashboard:reports` | none yet | L | — | where they go is the user's open decision |
| 38 | Routines | store `routines[]` | none ("Wkrótce") | L | — | none now |
| 39 | Roadmap progress and status per topic, mastery, stats, trends, readiness, recommendations, "Plan na dziś", limits used | computed in the store (`topicStatsMap`, `recommendations`, `limits.ts`) | RPCs on `attempts`, `training_sessions`, `user_topic_mastery` (E3) | D | — | the E3 RPCs; see P3 on mastery |
| 40 | Brudnopis pages | `examax:dashboard:scratch:*` | `scratchpad_pages` (proposal §12), not now | L | — | none now |
| 41 | Builder draft, essay draft, pending share link, tour wait, diagnostic banner, AI groups folded, zoom | `examax:*` keys | none | L | — | UI conveniences by design |
| 42 | CKE task and paper cache | `examax:cke:v1`, `examax:bank-papers:v1` | content from the bank, not per-user data | L | — | a cache, refilled from the bank |
| 43 | Paid plan picked in onboarding | store `pendingUpgrade` | none | L | — | read once |

**E1 applied on dev (21 Nov, `20261121185328_user_backend`):** the gaps of rows 3, 10, 12, 15, 18, 19, 23–28, 34 and 36 now exist on dev (columns, tables, `self_mark`, `simulation_usage`, `set_topic_prefs`), and row 35's writers are triggers. What is left is the app's write path (E2) and the derived views (E3).

**Disagreement to settle before E1** (settled 21 Nov: Max only): `PLAN_LIMITS` gives Pamięć AI to Max only (`memory: false` on Pro; the upgrade action for memory goes to Max), but B1's `tutor_memory` caps (Pro 30, Max 200) and the `save_memory` tool (Pro and Max) allow Pro. One of the two has to change.

**Simplification proposals (for the user; nothing applied):**

- **P1. Don't store auto memory.** Its items are facts already in other rows (the exam, the date, weak topics). Build them on the server when the tutor needs them, store only the student's own items, and keep the removed auto keys as one `user_settings.memory_dismissed text[]`. No `tutor_memory.source/key` and no sync job.
- **P2. Drop `ai_usage_weekly`.** The week is the sum of `ai_usage_daily` rows since Monday (at most 7 rows). `consume_ai_session` already locks today's row, so the weekly row adds a second counter to keep in step and nothing else.
- **P3. Keep `user_topic_mastery` as the one maintained aggregate.** It contradicts "mastery is never stored", but it is written only by `apply_attempt_to_mastery`, can be rebuilt (`rebuild_mastery`), and `pick_tasks` ranks the weakest topics from it on every start. Recomputing it from `attempts` on each start costs more than it saves.
- **P4. Fold `simulation_marks` into `session_tasks.marks jsonb` (≤ 64 KB).** A task has one set of strokes per sitting, read and written whole, so a table of its own adds RLS and an FK for nothing. Notes stay a small table (`simulation_notes`): a task can hold several, added and deleted one by one.
- **P5. Drop `ai_chats.message_count`.** It is a second copy of `count(ai_messages)` that only the 200-message cap reads, and that cap can count on insert (the `chat_id` index is there).
- **P6. Notifications read state as one timestamp** (`user_settings.notifications_seen_at`), not two id lists: everything older is read, and cleared items are simply older than it.
- **P7. Park `saved_tasks`.** Nothing in the UI writes or reads it yet (where saved tasks appear is still the user's open decision). Drop it until it has a screen, or keep it empty.
- **P8. `training_sessions.title` only for a custom name.** The default title is derived from the subject and topics (`autoTitle`); storing it for every session duplicates `filters`.
- **P9. `training_sessions.assist` as three booleans folded into `filters`**, which already holds the practice's settings, instead of a new jsonb column.

**Stays local by design:** the Brudnopis pages until `scratchpad_pages` exists; the pending share link (sessionStorage, one tab); `pendingUpgrade` (read once after the onboarding); UI conveniences (open panels, the last tab, the dev panel's preview data); `local` tutor messages (a refusal line, never stored); routines while they are "Wkrótce".

**The store as a cache of server rows:**

- **On sign-in** the app loads each slice once (one RPC or select per view load, no N+1) and replaces the local copy for that student. The local copy is keyed by the user's id, so two accounts on one browser never mix.
- **Write-through.** Every change goes to the server first through its RPC or row write. The store applies it optimistically only where the server can't refuse it (a setting, a rename). Where the server decides (starting a session, an answer, a limit), the store waits for the answer and shows the server's result.
- **Conflict rule: the server wins.** Each row carries `updated_at`; a write from a stale copy is re-read and re-applied, never merged by hand. Counters (limits, usage, mastery) are only ever read from the server.
- **Refresh.** A view's read on focus or navigation (`useData`, cached for the visit) brings other devices' changes; no realtime subscription is needed at first.

**Offline:**

- Reading works from the cache, marked as possibly stale.
- Writes that the server must decide (a new practice, an answer, the tutor) aren't queued. The student sees the offline line ("Brak połączenia z internetem…", as the tutor does, C4), and the input stays where it was.
- Settings changes made offline are kept locally and sent when the browser is back online. The server's copy wins if it changed in the meantime.
