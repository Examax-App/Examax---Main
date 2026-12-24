import { expect, test } from "./fixtures";
import { REAL_COOKIE, REAL_FOR_MS, realUntil, scriptedModel } from "@/lib/ai/testTags";
import { sweepStudentEnv } from "@/scripts/cke/env";

/*
 * PAY10 item 0 (22 Dec 2026): in development the scripted model answers, for free, unless the dev panel asked for the real
 * one, which stops by itself after an hour. Production knows no such switch. Nothing here can reach the real model: the
 * route says first which one would answer (its probe is free), and only then is a message sent.
 */
test.describe.configure({ mode: "serial" });
const ROUTE = "/api/dashboard/tutor";
const HEADERS = (cookie = "") => ({ origin: "http://localhost:3000", cookie: `examax-dev-student=1; examax-dev-as=sweep${cookie}` });
const NOW = 1_800_000_000_000;

test("in development the scripted model is the default, and the real one ends after an hour", () => {
  expect(scriptedModel("", "development", NOW)).toBe(true);
  expect(scriptedModel("examax-ai-test=0; other=1", "development", NOW)).toBe(true);
  const asked = `other=1; ${REAL_COOKIE}=${NOW + REAL_FOR_MS}`;
  expect(scriptedModel(asked, "development", NOW)).toBe(false);
  expect(scriptedModel(asked, "development", NOW + REAL_FOR_MS - 1)).toBe(false);
  expect(scriptedModel(asked, "development", NOW + REAL_FOR_MS)).toBe(true);
  // A moment further away than the switch ever sets, or anything else in its place, isn't a yes.
  for (const value of [String(NOW + REAL_FOR_MS + 1), "1", "true", ""]) expect(realUntil(`${REAL_COOKIE}=${value}`, NOW), value).toBe(0);
});

test("in production no cookie brings the scripted model", () => {
  for (const cookie of ["", "examax-ai-test=1", `${REAL_COOKIE}=${NOW + 1000}`, `${REAL_COOKIE}=1`]) expect(scriptedModel(cookie, "production", NOW), cookie).toBe(false);
});

test("the route: with no cookie the scripted model answers; asked for, the real one would", async ({ request }) => {
  test.skip(Boolean(process.env.E2E_BASE_URL) || !sweepStudentEnv(), "the sweep student on the local dev server");
  const probe = async (cookie?: string) => (await request.post(ROUTE, { headers: HEADERS(cookie), data: { probe: true } })).json();
  expect(await probe()).toEqual({ available: true, scripted: true });
  expect(await probe(`; ${REAL_COOKIE}=${Date.now() + REAL_FOR_MS - 5000}`)).not.toHaveProperty("scripted");
  expect(await probe(`; ${REAL_COOKIE}=${Date.now() - 1000}`)).toEqual({ available: true, scripted: true });
});
