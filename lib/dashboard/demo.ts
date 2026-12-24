/*
 * PLACEHOLDER DATA — the dashboard is UI only for now: no account is read
 * and nothing is saved. This is the student it shows: a brand-new account
 * on the Free plan, the moment after their first sign-in, so every figure is
 * zero and every list starts empty, as dub's dashboard does for a new
 * workspace. The figures that are not the student's own (plan limits) follow
 * PRODUCT.md and lib/pricing.ts.
 *
 * No e-mail (F2, 6 Dec 2026): the address shown is always the signed-in account's own (lib/dashboard/accountEmail.tsx).
 */

import { AI_DAILY_LIMIT } from "@/lib/pricing";

export const STUDENT = {
  name: "Ala Nowak",
  firstName: "Ala",
};

/** The address older builds seeded into every browser copy; a saved copy that still holds it has it removed. */
export const RETIRED_DEMO_EMAIL = "ala.nowak@gmail.com";

export type ExamId = "matura" | "e8";

/** The exams a student can prepare for; each has its own roadmap and question bank (PRODUCT.md). */
export const EXAMS: Array<{ id: ExamId; name: string; detail: string }> = [
  { id: "matura", name: "Matura 2027", detail: "Poziom podstawowy" },
  { id: "e8", name: "Egzamin ósmoklasisty", detail: "Maj 2027" },
];

export const DEFAULT_EXAM: ExamId = "matura";

/**
 * The plan's limits in the sidebar's usage box: what the student has used,
 * what Free allows, and what Pro would (shown while "Ulepsz plan" is hovered,
 * as dub previews the next plan's limits).
 */
export const PLAN = {
  name: "Free",
  usage: [
    { key: "ai", label: "Pytania do AI", used: 0, limit: AI_DAILY_LIMIT.free, next: AI_DAILY_LIMIT.pro },
    { key: "simulations", label: "Symulacje", used: 0, limit: 1, next: 4 },
  ],
  resetNote: "Limit pytań odnawia się codziennie",
} as const;
