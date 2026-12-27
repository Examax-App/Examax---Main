import { z } from "zod";

/*
 * E4 account state 3 (2 Dec 2026): an onboarding left mid-way resumes where it stopped. The draft is
 * profiles.onboarding_draft on examax-dev: `{ step, answers }`, never a name, an e-mail or an age (the first name has
 * its own column; the last name, the age and the photo are asked again: SCHEMA.md §1, L4 9 Dec 2026), at most 4 KB, cleared by the database once the onboarding
 * isn't pending (SCHEMA.md §4 profiles).
 *
 * The step a draft names is never trusted on its own: `resumeAt` and, after the profile, `continueAt` open the first
 * step whose required answer is missing, so a draft can't skip a question, and the finish still writes every answer through the usual checks.
 */

/** The steps a draft can resume at, in the onboarding's order ("welcome" is the start; "preparing" and "ready" follow a finished plan step). */
export const DRAFT_STEPS = ["profile", "exam", "level", "subject", "date", "confidence", "topics", "source", "reminders", "passkey", "plan"] as const;
export type DraftStep = (typeof DRAFT_STEPS)[number];

/** The draft's largest JSON, in characters: under the column's 4096-byte cap with room for jsonb's own overhead. */
export const DRAFT_MAX_CHARS = 3_000;

const answers = z
  .object({
    status: z.enum(["student", "graduate"]),
    exam: z.enum(["e8", "matura", "exploring"]),
    level: z.enum(["basic", "extended"]),
    extendedSubject: z.enum(["math", "polish", "english"]).nullable(),
    dateChoice: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal("other")]).nullable(),
    otherDate: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
    confidence: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable(),
    known: z.array(z.string().regex(/^[a-z0-9._-]{1,80}$/i)).max(40),
    source: z.string().max(24).nullable(),
    reminders: z.object({ push: z.boolean(), email: z.boolean() }).strict(),
    plan: z.enum(["free", "pro", "max"]),
    period: z.enum(["monthly", "yearly"]),
  })
  .partial()
  .strict();

export const onboardingDraftSchema = z
  .object({ step: z.enum(DRAFT_STEPS), answers })
  .strict()
  .refine((draft) => JSON.stringify(draft).length <= DRAFT_MAX_CHARS, { message: "too_large" });

export type OnboardingDraft = z.infer<typeof onboardingDraftSchema>;
export type DraftAnswers = OnboardingDraft["answers"];

/** A stored draft, or null when it's missing or doesn't parse (an older shape is simply started over). */
export function readDraft(value: unknown): OnboardingDraft | null {
  const parsed = onboardingDraftSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Where a draft opens: always the profile step, as the age it asks for is never in a draft. `continueAt` says what follows it. */
export function resumeAt(draft: OnboardingDraft): DraftStep {
  return DRAFT_STEPS.indexOf(draft.step) > DRAFT_STEPS.indexOf("profile") ? "profile" : draft.step;
}

/**
 * Where a resumed onboarding goes once the profile is filled in: the step the draft names, or the first step before it
 * whose required answer is missing. Required: the exam, the matura's level, the extended subject, the date (unless
 * still choosing an exam) and the confidence; the rest may be skipped in the onboarding itself.
 */
export function continueAt(draft: OnboardingDraft): DraftStep {
  const target = DRAFT_STEPS.indexOf(draft.step);
  const a = draft.answers;
  const matura = a.exam === "matura";
  const missing: Array<[DraftStep, boolean]> = [
    ["exam", !a.exam],
    ["level", matura && !a.level],
    ["subject", matura && a.level === "extended" && !a.extendedSubject],
    ["date", a.exam !== "exploring" && (a.dateChoice === undefined || a.dateChoice === null || (a.dateChoice === "other" && !a.otherDate))],
    ["confidence", a.confidence === undefined || a.confidence === null],
  ];
  for (const [step, gap] of missing) if (gap && DRAFT_STEPS.indexOf(step) < target) return step;
  // A step that doesn't apply to these answers (the level or extended subject without them) opens the next one that does.
  if (draft.step === "level" && !matura) return a.exam === "exploring" ? "confidence" : "date";
  if (draft.step === "subject" && !(matura && a.level === "extended")) return "date";
  if (draft.step === "date" && a.exam === "exploring") return "confidence";
  return draft.step;
}
