import { dashboardOff, fail, json, notFound, readBody } from "@/lib/dashboard/data/http";
import { errorLabel } from "@/lib/errorLabel";

/*
 * The student's own data on examax-dev (E2, round 2026-11-21b; DATA-CONTRACT §9.1). Development only, like the bank
 * routes; production gets its own route with the real session when the backend ships (B5).
 *
 *   GET   one snapshot of everything (lib/dashboard/data/me.ts `MeSnapshot`); `?parts=core` reads only the slices the
 *         store applies today, the rest empty in the same shape (the store loads that on mount); `?parts=ai` only the
 *         plan and Korepetytor AI's numbers ({ plan, ai }); `?parts=history[&before=]` one page of 20 past sessions without
 *         solutions (H1, LOAD), `&ids=` up to 20 named ones instead; `?parts=sitting` the one still open; `?parts=answers` every
 *         answer for the numbers (MeAnswers);
 *         `?parts=chats[&before=]` one page of 100 conversations without messages, `?parts=chat&id=` one with them;
 *         `?parts=courses` the courses the student allowed; `?parts=activity&profile=` one page of Ostatnia praca.
 *   POST  { ops: MeOp[] } (≤ 50, ≤ 16 KB): the store's changes, applied in order; each answers on its own.
 *
 * The student is the dev session's (the dev test student, devBank.server.ts); nothing in the body names a user, and
 * the plan changes only through the dev panel's own op. Same-origin only, and rate limited per IP and per student (F3).
 */

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const unavailable = () => json({ code: "EX503", message: "dev_backend_unavailable" }, 503);

export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "me:read", { perIp: 900, perUser: 120 });
  if (refused) return refused;
  const { bankReady } = await import("@/lib/dashboard/data/account.server");
  if (!(await bankReady())) return unavailable();
  if (await (await import("@/lib/dashboard/data/account.server")).signedOut()) return (await import("@/lib/dashboard/data/account.server")).notSignedIn();
  const { loadMe, loadAiUsage, loadHistory, loadSitting, loadAnswers, loadChats, loadChat, loadCourses, loadActivity, ACTIVITY_KINDS, HISTORY_PAGE } = await import("@/lib/dashboard/data/me.server");
  try {
    const params = new URL(request.url).searchParams;
    const parts = params.get("parts");
    // ?parts=history[&before=<started_at>]: one page of past sessions, newest first (H1; MeHistoryPage).
    // ?parts=chats[&before=<created_at>]: one page of conversations, newest first, without their messages (MeChatPage).
    if (parts === "history" || parts === "chats") {
      const before = params.get("before");
      if (before !== null && (before.length > 40 || Number.isNaN(Date.parse(before)))) return fail({ code: "EX422", message: "invalid_before" });
      if (parts === "chats") return json(await loadChats({ before }));
      const ids = params.get("ids")?.split(",") ?? null;
      if (ids && (ids.length > HISTORY_PAGE || !ids.every((id) => UUID.test(id)))) return fail({ code: "EX422", message: "invalid_ids" });
      return json(await loadHistory({ before, ids }));
    }
    // ?parts=sitting: the sitting still open, whole, without solutions (MeHistoryPage of one or none).
    if (parts === "sitting") return json(await loadSitting());
    // ?parts=answers: every answer the numbers are counted from ({ userId, answers: MeAnswers }).
    if (parts === "answers") return json(await loadAnswers());
    // ?parts=chat&id=<uuid>: one conversation with its messages (MeChatThread); someone else's reads as none.
    if (parts === "chat") {
      const id = params.get("id") ?? "";
      if (!UUID.test(id)) return fail({ code: "EX422", message: "invalid_chat" });
      const thread = await loadChat(id);
      return thread ? json(thread) : fail({ code: "EX404", message: "chat_not_found" });
    }
    // ?parts=activity&profile=<id>[&kinds=a,b][&search=][&limit=][&offset=]: one page of Ostatnia praca (MeActivity).
    if (parts === "activity") {
      const profile = params.get("profile") ?? "";
      const kinds = params.get("kinds")?.split(",") ?? null;
      const limit = Number(params.get("limit") ?? 20);
      const offset = Number(params.get("offset") ?? 0);
      const search = params.get("search") ?? "";
      if (!/^[\w.:-]{1,64}$/.test(profile) || search.length > 100 || (kinds && !kinds.every((kind) => (ACTIVITY_KINDS as readonly string[]).includes(kind)))) return fail({ code: "EX422", message: "invalid_activity" });
      if (!Number.isInteger(limit) || limit < 1 || limit > 50 || !Number.isInteger(offset) || offset < 0 || offset > 100_000) return fail({ code: "EX422", message: "invalid_page" });
      return json(await loadActivity({ profile, kinds, search, limit, offset }));
    }
    // ?parts=courses: the courses the student allowed, for Materiały (MeCourse[]).
    if (parts === "courses") return json(await loadCourses());
    // ?parts=ai: the plan and Korepetytor AI's numbers only (Subskrypcja's month share, SCHEMA.md §4c).
    if (parts === "ai") return json(await loadAiUsage());
    // ?parts=core: only what the browser applies today (sync.ts); without it, everything (the E2 proof and tests).
    return json(await loadMe({ core: parts === "core" }));
  } catch (error) {
    console.error("[me]", errorLabel(error));
    return json({ code: "NETWORK", message: "The dev backend did not answer." }, 502);
  }
}

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "me:write", { perIp: 900, perUser: 120 });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const { meBody } = await import("@/lib/dashboard/data/me.schema");
  const parsed = meBody.safeParse(body.value);
  if (!parsed.success) return fail({ code: "EX422", message: "invalid_ops" });
  const { bankReady } = await import("@/lib/dashboard/data/account.server");
  if (!(await bankReady())) return unavailable();
  if (await (await import("@/lib/dashboard/data/account.server")).signedOut()) return (await import("@/lib/dashboard/data/account.server")).notSignedIn();
  const { applyMe } = await import("@/lib/dashboard/data/me.server");
  try {
    return json(await applyMe(parsed.data.ops as import("@/lib/dashboard/data/me").MeOp[]));
  } catch (error) {
    console.error("[me]", errorLabel(error));
    return json({ code: "NETWORK", message: "The dev backend did not answer." }, 502);
  }
}
