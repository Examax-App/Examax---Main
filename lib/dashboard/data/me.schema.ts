import { readSetup } from "@/lib/dashboard/setup";
import type { TrainingSetup } from "@/lib/dashboard/types";
import { z } from "zod";
import { onboardingDraftSchema } from "@/lib/dashboard/onboardingDraft";

/*
 * The strict shape of every write to /api/dashboard/me (E2; lib/dashboard/data/me.ts `MeOp`). Each op type has its own
 * schema and an unknown op, or an unknown field, is refused whole. Nothing here carries a user id or a plan for anyone
 * but the dev panel's own switch: the route takes the student from the session. The bounds mirror the columns' checks
 * on examax-dev (SCHEMA.md §4b), so a refusal happens here before it reaches the database.
 */

/** At most this many operations in one request; the client sends more as several requests. */
export const MAX_OPS = 50;

const id = z.string().min(1).max(80);
const uuid = z.string().uuid();
const iso = z.string().datetime({ offset: true });
const subject = z.enum(["math", "polish", "english"]);
const shortText = (max: number) => z.string().max(max);

/** user_settings, one column each; only what the student may change. */
export const settingsPatch = z
  .object({
    appearance: z.enum(["light", "dark", "system"]),
    text_size: z.enum(["standard", "large"]),
    reduce_motion: z.boolean(),
    hint_level: z.number().int().min(1).max(3),
    explanation_style: z.enum(["short", "steps", "examples"]),
    difficulty: z.enum(["easy", "medium", "hard", "advanced", "mixed"]),
    practice_length: z.number().int().min(3).max(60),
    daily_goal_minutes: z.number().int().min(5).max(240).nullable(),
    reminders_push: z.boolean(),
    reminders_email: z.boolean(),
    reminders_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    reminders_days: z.array(z.number().int().min(1).max(7)).max(7),
    notifications: z.record(z.string().max(24), z.object({ email: z.boolean(), push: z.boolean() }).strict()).refine((value) => Object.keys(value).length <= 20),
    ai_tone: z.enum(["warm", "direct", "motivating"]),
    // Retired (AI-core item 0): accepted only so an older tab's queued change still goes through.
    ai_auto_practice: z.boolean(),
    ai_proactive: z.boolean(),
    ai_use_memory: z.boolean(),
    ai_auto_memory: z.boolean(),
    ai_history_access: z.enum(["ask", "allow", "deny"]),
    ai_permissions: z.object({ training: z.enum(["allow", "deny"]), roadmap: z.enum(["allow", "deny"]), memory: z.enum(["allow", "deny"]) }).partial().strict(),
    tour_state: z.enum(["pending", "running", "done"]),
    passkey_prompt_state: z.enum(["pending", "done"]),
    ai_intro_state: z.enum(["pending", "done"]),
    discovery_source: shortText(40).nullable(),
    learner_status: z.enum(["student", "graduate"]).nullable(),
    memory_dismissed: z.array(shortText(120)).max(100),
    notifications_seen_at: iso.nullable(),
  })
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0, "empty_patch");

const examProfile = z
  .object({
    id,
    exam: z.enum(["matura", "e8", "exploring"]),
    level: z.enum(["basic", "extended"]),
    extendedSubject: subject.nullable(),
    subjects: z.array(subject).min(1).max(3),
    examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    pace: z.union([z.literal(3), z.literal(5), z.literal(7)]),
    confidence: z.number().int().min(0).max(4),
    createdAt: iso,
  })
  .strict();

const assist = z.object({ explain: z.boolean(), hints: z.boolean(), similar: z.boolean() }).strict();

/** The same settings, whatever order their keys came in. */
const sorted = (value: unknown): unknown => (value && typeof value === "object" && !Array.isArray(value) ? Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, item]) => [key, sorted(item)]) : value);
const sameSetup = (sent: TrainingSetup, read: TrainingSetup | undefined) => JSON.stringify(sorted(sent)) === JSON.stringify(sorted(read ?? {}));

const template = z
  .object({
    id,
    profileId: z.string().max(80),
    title: shortText(80),
    subject,
    topicIds: z.array(shortText(80)).max(60),
    difficulty: z.enum(["easy", "medium", "hard", "advanced", "mixed"]),
    mode: z.enum(["learning", "test", "review"]),
    count: z.number().int().min(1).max(60),
    assist: assist.optional(),
    level: z.enum(["basic", "extended"]).optional(),
    // The builder's "Typy zadań" (S1): the kind names, each once.
    kinds: z.array(z.enum(["choice", "text", "numeric", "open"])).max(12).refine((list) => new Set(list).size === list.length, "kinds repeat").optional(),
    // The builder's settings: refused whole when a value isn't one readSetup knows.
    setup: z.custom<TrainingSetup>((value) => typeof value === "object" && value !== null && JSON.stringify(value).length <= 2000).optional(),
    shareCode: z.string().max(12).optional(),
    createdAt: iso,
    runs: z.number().int().min(0).max(100000),
  })
  .strict()
  .refine((item) => item.setup === undefined || sameSetup(item.setup, readSetup(item.setup, item.topicIds.length)), "setup is not known");

const agent = z
  .object({
    id,
    name: shortText(40).min(1),
    face: shortText(40),
    color: shortText(40).optional(),
    purpose: shortText(500),
    permissions: z.array(z.enum(["explain", "check", "test", "pick", "plan", "review"])).max(6),
    tone: z.enum(["warm", "direct", "motivating"]).optional(),
    createdAt: iso,
  })
  .strict();

const paperMark = z.object({ tool: z.enum(["highlight", "pen", "nib"]), points: z.array(z.number()).max(4000), p: z.array(z.number()).max(2000).optional() }).strict();

export const meOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("settings"), patch: settingsPatch }).strict(),
  z
    .object({
      op: z.literal("profile"),
      firstName: shortText(40).optional(),
      lastName: shortText(60).optional(),
      onboarding: z.enum(["pending", "done", "skipped"]).optional(),
      activeProfileId: id.optional(),
    })
    .strict(),
  // An onboarding left mid-way (E4 state 3): strict known steps and answer keys, ≤ 3,000 characters; null clears it.
  z.object({ op: z.literal("onboardingDraft"), draft: onboardingDraftSchema.nullable() }).strict(),
  z.object({ op: z.literal("examProfile.put"), profile: examProfile }).strict(),
  z.object({ op: z.literal("examProfile.delete"), id }).strict(),
  z
    .object({
      op: z.literal("prefs"),
      profileId: id,
      topicKeys: z.array(shortText(80)).max(200),
      change: z.enum(["familiar", "unfamiliar", "lesson_done", "remove", "restore", "add", "prioritize", "reset"]),
    })
    .strict(),
  z.object({ op: z.literal("template.put"), template }).strict(),
  z.object({ op: z.literal("template.plan"), id, planned: z.object({ at: iso, repeat: z.enum(["daily", "weekdays", "weekly"]).nullable() }).strict().nullable() }).strict(),
  z.object({ op: z.literal("template.delete"), id }).strict(),
  z.object({ op: z.literal("agent.create"), agent }).strict(),
  z.object({ op: z.literal("agent.update"), agent }).strict(),
  z.object({ op: z.literal("agent.delete"), id }).strict(),
  // Conversations: the server writes them and every message in them (the tutor route); the browser only renames, rates, reports and deletes.
  z.object({ op: z.literal("chat.rename"), id: uuid, title: z.string().trim().min(1).max(120) }).strict(),
  z.object({ op: z.literal("chat.delete"), id: uuid }).strict(),
  // Prywatność › Wyczyść historię (E9b): every chat of the signed-in student, in every exam profile and in none.
  z.object({ op: z.literal("chats.clear") }).strict(),
  z
    .object({
      op: z.literal("message.update"),
      messageId: uuid,
      feedback: z.enum(["up", "down"]).nullable().optional(),
      reported: shortText(500).nullable().optional(),
    })
    .strict(),
  z.object({ op: z.literal("memory.add"), item: z.object({ id, section: z.enum(["learning", "preferences", "behavior"]), text: shortText(280).min(1), source: z.literal("user"), updatedAt: iso }).strict(), profileId: id.nullable() }).strict(),
  z.object({ op: z.literal("memory.put"), item: z.object({ id, section: z.enum(["learning", "preferences", "behavior"]), text: shortText(280).min(1), source: z.enum(["user", "auto"]), key: shortText(120).min(1).optional() }).strict(), profileId: id.nullable() }).strict(),
  z.object({ op: z.literal("memory.delete"), id }).strict(),
  // Prywatność › Wyczyść pamięć (E9b): every tutor_memory row of the signed-in student, the tutor's own included.
  z.object({ op: z.literal("memory.clear") }).strict(),
  z
    .object({
      op: z.literal("session.meta"),
      sessionId: uuid,
      patch: z
        .object({
          title: shortText(80).nullable(),
          origin: z.enum(["custom", "library", "recommended", "ai", "review", "diagnostic", "routine", "simulation"]),
          reason: shortText(200).nullable(),
          current_position: z.number().int().min(0).max(500),
          elapsed_ms: z.number().int().min(0).max(1_000_000_000),
          template_id: id.nullable(),
        })
        .partial()
        .strict(),
    })
    .strict(),
  z
    .object({
      op: z.literal("task.patch"),
      sessionTaskId: uuid,
      patch: z.object({ draft_text: shortText(8000).nullable(), marks: z.record(z.string().max(4), z.array(paperMark).max(200)).nullable(), flagged: z.boolean() }).partial().strict(),
    })
    .strict(),
  z.object({ op: z.literal("note.add"), sessionTaskId: uuid, note: z.object({ id, questionId: shortText(80), text: shortText(2000).min(1), at: iso }).strict() }).strict(),
  z.object({ op: z.literal("note.delete"), id }).strict(),
  z.object({ op: z.literal("selfMark"), sessionTaskId: uuid, points: z.number().int().min(0).max(100) }).strict(),
  z.object({ op: z.literal("ai.session") }).strict(),
  // The dev panel's plan switch (development only, the route's secret client): no other op touches the plan.
  z.object({ op: z.literal("plan"), plan: z.enum(["free", "pro", "max"]) }).strict(),
]);

export const meBody = z.object({ ops: z.array(meOp).min(1).max(MAX_OPS) }).strict();
