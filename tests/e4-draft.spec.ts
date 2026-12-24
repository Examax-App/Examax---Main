import { existsSync } from "node:fs";
import { expect, test } from "./fixtures";
import { onboardingDraftSchema, resumeAt, type OnboardingDraft } from "../lib/dashboard/onboardingDraft";

/*
 * E4 account state 3 (2 Dec 2026): an onboarding left mid-way resumes where it stopped. The column's rules (own row,
 * an object ≤ 4 KB, cleared once finished) are pgTAP's (supabase/tests/database/onboarding_draft.test.sql); here the
 * app's side: the strict shape the route accepts (no age since L4), where a draft resumes, and the route on a finished student.
 */

test.skip(Boolean(process.env.E2E_BASE_URL) || !existsSync("app/dashboard"), "/dashboard only runs on the local dev server");

const draft = (step: OnboardingDraft["step"], answers: OnboardingDraft["answers"]): OnboardingDraft => ({ step, answers });
const done = { exam: "matura", level: "basic", dateChoice: 0, confidence: 2 } as const;

test.describe("where a draft resumes", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "pure checks, once");
  });

  // L4 (9 Dec 2026): a draft never holds the age (SCHEMA.md §1), so a resume opens the profile step, which asks it
  // again; the later answers stay filled in.
  test("at the profile step, which asks the age again", () => {
    expect(resumeAt(draft("topics", done))).toBe("profile");
    expect(resumeAt(draft("plan", { ...done, reminders: { push: false, email: true } }))).toBe("profile");
    expect(resumeAt(draft("profile", {}))).toBe("profile");
  });

  test("the shape is strict: known steps and answer keys only, no name or e-mail, and small", () => {
    expect(onboardingDraftSchema.safeParse(draft("topics", done)).success).toBe(true);
    expect(onboardingDraftSchema.safeParse({ step: "ready", answers: {} }).success).toBe(false);
    expect(onboardingDraftSchema.safeParse({ step: "topics", answers: { firstName: "Jan" } }).success).toBe(false);
    expect(onboardingDraftSchema.safeParse({ step: "topics", answers: { email: "a@b.pl" } }).success).toBe(false);
    expect(onboardingDraftSchema.safeParse({ step: "topics", answers: { age: "17" } }).success).toBe(false);
    expect(onboardingDraftSchema.safeParse({ step: "topics", answers: {}, extra: 1 }).success).toBe(false);
    expect(onboardingDraftSchema.safeParse({ step: "topics", answers: { source: "x".repeat(25) } }).success).toBe(false);
    expect(onboardingDraftSchema.safeParse({ step: "topics", answers: { known: Array.from({ length: 41 }, (_, i) => `math.c${i}`) } }).success).toBe(false);
  });
});

test.describe("the draft route", () => {
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", "HTTP checks, once");
  });

  const post = (request: import("@playwright/test").APIRequestContext, ops: unknown[], origin = "http://localhost:3000") =>
    request.post("/api/dashboard/me", { headers: { origin, "content-type": "application/json" }, data: { ops } });

  test("refuses another site and any draft outside the shape, before touching the database", async ({ request }) => {
    expect((await post(request, [{ op: "onboardingDraft", draft: null }], "https://evil.example")).status()).toBe(403);
    for (const bad of [{ step: "ready", answers: {} }, { step: "topics", answers: { lastName: "Kowalski" } }, { step: "topics", answers: { plan: "enterprise" } }, ["not", "an", "object"], "x".repeat(100)]) {
      expect((await post(request, [{ op: "onboardingDraft", draft: bad }])).status(), JSON.stringify(bad).slice(0, 60)).toBe(422);
    }
    expect((await post(request, [{ op: "onboardingDraft", draft: { step: "topics", answers: {}, userId: "someone-else" } }])).status()).toBe(422);
  });

  test("a finished student keeps no draft, whatever is written", async ({ request }) => {
    // The dev test student finished its onboarding on examax-dev: the database trigger drops the write.
    const response = await post(request, [{ op: "onboardingDraft", draft: draft("topics", done) }]);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ results: [{ ok: true }] });
    const read = await request.get("/api/dashboard/me?parts=core", { headers: { origin: "http://localhost:3000" } });
    expect(read.status()).toBe(200);
    const me = await read.json();
    expect(me.profile.onboarding).toBe("done");
    expect(me.profile.onboardingDraft).toBeNull();
  });
});
