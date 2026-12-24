import { after } from "next/server";
import { scriptedModel } from "@/lib/ai/testTags";
import { z } from "zod";
import { dashboardOff, notFound, readBody } from "@/lib/dashboard/data/http";
import { MAX_MESSAGE_CHARS } from "@/lib/ai/limits";
import { attachmentRefSchema } from "@/lib/ai/context";
import { takeLasting } from "@/lib/lastingLimit.server";
import { take } from "@/lib/rateLimit";

/*
 * POST /api/dashboard/tutor — Korepetytor AI through the AI Gateway (round
 * 2026-11-21, B3). Development only, like the bank routes; production comes
 * later, with the user. Without AI_GATEWAY_API_KEY and AI_MODEL it answers
 * 503 { code: "EX503", message: "ai_unavailable" } and the app keeps its local
 * tutor, silently.
 *
 * The body is { chatId: uuid | null, message, attachment?, purpose?, agentId? } — an attachment is a reference only
 * ({ kind: "task", sessionTaskId } or { kind: "paper", slug }), resolved on the server (C3). { chatId, consent } is the
 * student's click in the permission pane (C2, AI-core item 0): `id` is the message that asked, `item` which of its requests
 * (item 5). { chatId, step: { id, n } } opens step n of the course in that message (AI-TEACH item 3): its explanation is
 * written once, as one of the student's messages, and read back every time after. { chatId, stop: true } ends the reply being
 * written: what was shown stays, and its tokens count. Nothing else. The server loads
 * the history, the plan, the limits and the student's data itself; the client
 * never sends a system prompt, a plan, limits or anyone's id. { probe: true }
 * only asks whether the tutor is available: 200 { available: boolean }, with scripted: true when no message would cost anything.
 *
 * The message that opens a conversation also says where it belongs: `profileId` (the exam profile), `aboutTask` (the task
 * a "Wyjaśnij z AI" conversation is about) and `agentId`, each kept only when it is the student's own; the title is the
 * message's first 60 characters. `attachments` are what the student put beside it, kept with the message as references
 * with their labels, so every device shows the same (CHATS part 2, 20 Dec 2026).
 *
 * The reply streams as NDJSON: { "t": "text", "v": "…" } lines, { "t": "tool", "name" } when a tool starts, then one
 * { "t": "done", "chatId", "id", "asks"?, "suggestions"?, "end"?, "closed"? } (or { "t": "error", "code" }). "asks" are the
 * requests for the pane, up to three, one of each kind: { item, kind, state, proposal? | text? }, "pending" until the
 * student answers, "done" when their remembered choice allows it; the tutor goes on after the last answer. "end": "cut" when the reply was
 * ended early; "text" then carries what stays of it. An answer to a request starts with { "t": "settled", "state" }: the
 * server settles each request once, in its own conversation, then the app does the action and the tutor goes on.
 * A message the guard refuses (lib/ai/guard.ts, C4) gets its one line the same way, with no model call; the third
 * refusal closes the conversation ("closed": true).
 * While the student has a practice exam running nothing is answered (409 EX409 "simulation_running"), except the guard's
 * helpline words and a course step already written; a click in the pane is settled, with no reply after it (AI2-LAST).
 * A call that fails before any of its answer was sent costs nothing: the question and the session it opened are taken
 * back, and the error line says so ("undone": true; AI1, 15 Dec 2026). A conversation deleted while its answer was being
 * written keeps nothing: the line is { "t": "error", "code": "EX404" }, and its real tokens still count (CHATS, 20 Dec 2026).
 * A training, a roadmap change and a memory note are shown as a card, and nothing happens until "Zezwól" in the pane. A
 * permission question written in text is never shown; the pane opens instead (lib/ai/permission.ts, reply.server.ts).
 *
 * E6: one call carries the plan's numbers (private.plan_settings): the reply cap, the input cap (instructions, context
 * and history, characters ÷ 3), the newest history_messages messages word for word (older ones in the running
 * summary, ai_chats.summary) and tool_steps steps of tools before one that answers in text. One model for every plan
 * (aiModel), zero data retention on every call. Real tokens go to add_chat_tokens (the month and the conversation).
 *
 * "Tryb testowy AI" (development only, and the default there): the scripted model (lib/ai/testModel.server.ts) answers,
 * with or without a key, unless the dev panel asked for the real one, for an hour at most (lib/ai/testTags.ts); a #hashtag picks the scenario and is stripped before anything is saved; no tokens counted.
 */

const TEN_MINUTES = 10 * 60_000;
const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const refuse = (code: string, message: string, status: number, extra?: Record<string, string | boolean>) => Response.json({ code, message, ...extra }, { status, headers: HEADERS });

const bodySchema = z.union([
  z.object({ probe: z.literal(true) }).strict(),
  z.object({ chatId: z.string().uuid(), consent: z.object({ id: z.string().uuid(), item: z.string().max(8).default("a0"), allow: z.boolean(), remember: z.boolean() }).strict() }).strict(),
  z.object({ chatId: z.string().uuid(), step: z.object({ id: z.string().uuid(), n: z.number().int().min(0).max(4) }).strict() }).strict(),
  z.object({ chatId: z.string().uuid(), stop: z.literal(true) }).strict(),
  z
    .object({
      chatId: z.string().uuid().nullable(),
      message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
      attachment: attachmentRefSchema.nullable().optional(),
      purpose: z.literal("builder").nullable().optional(),
      // The app's own id of a custom tutor; the server maps it to the student's tutor_agents row (serverId).
      agentId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).nullable().optional(),
      // The app's own id of the exam profile, mapped the same way.
      profileId: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).nullable().optional(),
      aboutTask: z.string().uuid().nullable().optional(),
      attachments: z.array(z.object({ kind: z.enum(["subject", "practice", "simulation", "topic", "progress", "task"]), ref: z.string().max(80), label: z.string().max(120), detail: z.string().max(60).optional(), bank: z.string().uuid().optional() }).strict()).max(6).optional(),
    })
    .strict(),
]);

/** The next Europe/Warsaw midnight, as an ISO instant (#limit's daily line). */
function nextWarsawMidnight(now = new Date()) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Warsaw" }).format(new Date(now.getTime() + 86_400_000));
  const noon = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Warsaw", timeZoneName: "longOffset" }).formatToParts(noon).find((part) => part.type === "timeZoneName")?.value.replace("GMT", "") || "+00:00";
  return new Date(`${day}T00:00:00${offset}`).toISOString();
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return !!origin && !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

const encoder = new TextEncoder();
const line = (value: object) => encoder.encode(`${JSON.stringify(value)}\n`);
const ndjson = (stream: ReadableStream<Uint8Array>, chatId: string | null) => new Response(stream, { headers: { ...HEADERS, "content-type": "application/x-ndjson; charset=utf-8", ...(chatId ? { "x-chat-id": chatId } : {}) } });

/** Fixed lines, with no model call. */
function lines(...values: object[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const value of values) controller.enqueue(line(value));
      controller.close();
    },
  });
}
/** One fixed line as a reply (the guard's). */
const fixedReply = (text: string, done: object) => lines({ t: "text", v: text }, { t: "done", ...done });

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const hidden = await (await import("@/lib/dashboard/data/account.server")).hideSignedOut();
  if (hidden) return hidden;
  if (!sameOrigin(request)) return refuse("EX403", "cross_origin", 403);
  const body = await readBody(request);
  if (!body.ok) return refuse(body.error.code, body.error.message, body.error.code === "EX413" ? 413 : 422);
  const parsed = bodySchema.safeParse(body.value);
  if (!parsed.success) return refuse("EX422", "invalid_body", 422);

  const { aiAvailable } = await import("@/lib/ai/gateway.server");
  const testMode = scriptedModel(request.headers.get("cookie") ?? "");
  // The probe (one per dashboard load) does no work and isn't counted; messages are, per IP and per student.
  // "No key" is an ordinary answer (F2): 200 { available }, never a 503 the browser logs as an error on every load.
  if ("probe" in parsed.data) return Response.json({ available: aiAvailable() || testMode, ...(testMode ? { scripted: true } : {}) }, { headers: HEADERS });
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  // Room for a class of 30 behind one school address, 4 messages a minute each; the student and the plan have their own limits.
  const byIp = take([{ key: `ai:tutor:ip:${ip}`, max: 1200, windowMs: TEN_MINUTES }]);
  if (!byIp.ok) return refuse("EX429", "rate_limited", 429);
  if (!aiAvailable() && !testMode) return refuse("EX503", "ai_unavailable", 503);
  const { bankReady } = await import("@/lib/dashboard/data/account.server");
  if (!(await bankReady())) return refuse("EX503", "ai_unavailable", 503);
  if (await (await import("@/lib/dashboard/data/account.server")).signedOut()) return (await import("@/lib/dashboard/data/account.server")).notSignedIn();

  const ai = await import("@/lib/ai/store.server");
  const { runTutor, aiModel, instructionsFor, summarise } = await import("@/lib/ai/gateway.server");
  const { tutorTools, askKind, schemaProblem } = await import("@/lib/ai/tools.server");
  const { streamReply, forcedTool } = await import("@/lib/ai/reply.server");
  const { shorterRoom } = await import("@/lib/ai/prompt");
  const { answerNote, courseLine, forceNote, stepNote, OVERVIEW_NOTE } = await import("@/lib/ai/asks");
  const { stepRef } = await import("@/lib/ai/course");
  const { askedByName, onlyTasks } = await import("@/lib/ai/permission");
  const { beginReply, stopReply, inTurn, claimAnswer } = await import("@/lib/ai/running.server");
  const { tutorCallRefusal, estimateTokens } = await import("@/lib/ai/limits");
  const { buildPayload } = await import("@/lib/ai/context.server");
  const { askedNumber, contextBlock, resultsRoom, windowHistory } = await import("@/lib/ai/context");
  const { finishedSession, sessionResults } = await import("@/lib/ai/results.server");
  const { withResults } = await import("@/lib/ai/results");
  const { guard, MAX_REFUSALS, CLOSED_LINE } = await import("@/lib/ai/guard");
  const test = process.env.NODE_ENV === "development" && testMode ? await import("@/lib/ai/testModel.server") : null;
  const { aiFailure, failureLine, noteAiCall } = await import("@/lib/ai/failure.server");
  const input = parsed.data;
  // What this request has counted so far; taken back when it ends without a word of an answer (AI1 item 6).
  let undo: ((stopped?: boolean) => Promise<boolean>) | null = null;
  // A click in the pane, once the server has settled it: from here on the answer stands, whatever happens to the reply.
  let settledAs: { state: "done" | "declined"; first: boolean; memory?: boolean; simulation?: string | null } | null = null;
  let settledIn: string | null = null;
  let settledKinds: import("@/lib/ai/permission").AskKind[] = [];
  // The results behind "Omów" couldn't be read: after "Zezwól" the student is told so and can try again.
  let unread = false;
  // Held while this request writes the reply that follows a click; let go once it is saved or lost (S5).
  let release: (() => void) | null = null;
  // The same reply's row in the database (begin_ai_reply), so every server knows of it.
  let row: { id: string; end: () => Promise<void> } | null = null;
  const letGo = async () => {
    const own = row;
    row = null;
    await own?.end();
    release?.();
    release = null;
  };

  try {
    const ctx = await ai.tutorContext();
    const perUser = await takeLasting([{ key: `ai:tutor:user:${ctx.userId}`, max: 30, windowMs: 60_000 }]);
    if (!perUser.ok) return refuse("EX429", "rate_limited", 429);

    // "Zatrzymaj": at once in this process, and in the database for a reply another server is writing.
    if ("stop" in input) {
      const { id } = await ai.findChat(ctx, input.chatId);
      const here = stopReply(id);
      const anywhere = await ai.stopReplyRows(ctx, id);
      return Response.json({ stopped: here || anywhere }, { headers: HEADERS });
    }
    // Every message costs money: none while the count can't be read.
    if (perUser.unread) return refuse("EX503", "ai_unavailable", 503);

    let chat: Awaited<ReturnType<typeof ai.openChat>>;
    let message: string;
    let attachment: import("@/lib/ai/context").AttachmentRef | null = null;
    let attachments: import("@/lib/dashboard/types").ChatAttachment[] | undefined;
    // Test mode's scenario: the hashtag is taken off before the message is checked, saved or sent on.
    let scenario: import("@/lib/ai/testModel.server").Scenario = "default";
    // A course's step: what the model is told in place of the student's "Krok 2: …".
    let opening: string | null = null;
    // After "Zezwól" on a course: the app's own line.
    let allowed: string | null = null;
    let replaced = { openings: [] as string[], left: [] as string[] };
    if ("consent" in input) {
      // The click in the pane: settled once (and remembered if asked), then the tutor goes on.
      chat = await ai.findChat(ctx, input.chatId);
      settledIn = chat.id;
      const { consent } = input;
      const { settled, saved, waiting, goesOn } = await inTurn(consent.id, async () => {
        const settled = await ai.settleAsk(ctx, chat, consent.id, consent.item, consent.allow, consent.remember);
        let saved = true;
        if (settled.first && settled.state === "done" && settled.ask.type === "memory") {
          saved = await ai.tutorDeps(ctx, chat).saveMemory(settled.ask.text).then(() => true, () => false);
        }
        // The message's other requests come first; the tutor goes on after the last answer (AI-core item 5).
        const waiting = settled.all.some((entry) => entry.state === "pending");
        // The same click again while its reply is being written: nothing more to say (S5). Claimed before the last message
        // is read, so a reply saved in between is seen.
        if (!waiting) release = claimAnswer(consent.id);
        if (release) {
          const claimed = await ai.beginReplyRow(ctx, chat.id, consent.id);
          if (claimed === "taken") {
            release();
            release = null;
          } else row = claimed;
        }
        // Settled before, but the tutor's next words never came ("Spróbuj ponownie"): it goes on now. The action isn't done again.
        const goesOn = !!release && (settled.first || (await ai.lastMessageId(ctx, chat.id)) === consent.id);
        return { settled, saved, waiting, goesOn };
      });
      settledAs = { state: settled.state, first: settled.first, ...(settled.ask.type === "memory" && settled.first && settled.state === "done" ? { memory: saved } : {}), ...(settled.open ? { simulation: settled.open.ok ? settled.open.slug : null } : {}) };
      settledKinds = settled.all.map(({ ask }) => askKind(ask));
      const { open } = settled;
      const only = settled.all.length === 1;
      // Nothing to go on with: the start dialog is open and says the rest, more to answer, an answer given twice, a closed session, the builder, where the pane starts the training, or a running practice exam.
      if (waiting || !goesOn || (open?.ok && only) || chat.session_closed_at || chat.purpose === "builder" || (await ai.sittingRunning(ctx))) {
        await letGo();
        return ndjson(lines({ t: "settled", ...settledAs }, { t: "done", chatId: chat.id }), chat.id);
      }
      const answers = await Promise.all(
        settled.all.map(async ({ id, ask, state }) => ({ ask, state: state === "done" ? ("done" as const) : ("declined" as const), ...(ask.type === "memory" && state === "done" ? { saved: id === consent.item ? saved : await ai.noteKept(ctx, ask.text) } : {}), ...(id === consent.item && open?.ok === false ? { problem: open.line } : {}) })),
      );
      message = answerNote(answers);
      allowed = open?.ok === false && only ? open.line : courseLine(answers);
      if (test) scenario = test.scenarioAfter(settled.all.map(({ ask }) => askKind(ask)));
    } else if ("step" in input) {
      chat = await ai.findChat(ctx, input.chatId);
      const { id, n } = input.step;
      const course = await ai.courseIn(ctx, chat, id);
      if (!course?.steps[n]) return refuse("EX404", "step_not_found", 404);
      const before = await ai.stepOpenings(ctx, chat.id, id, n);
      // Written already, here or on another device: the same words, with no model call, whatever the limits say.
      if (before.reply) return ndjson(lines({ t: "text", v: before.reply.text }, { t: "done", chatId: chat.id, id: before.reply.id, whole: true }), chat.id);
      if (await ai.sittingRunning(ctx)) return refuse("EX409", "simulation_running", 409);
      if (before.fresh) return refuse("EX409", "step_opening", 409);
      // An allowed course can be finished after its session ended (the database lets only its steps in); never in a
      // conversation the guard closed.
      if (chat.refusals >= MAX_REFUSALS) return refuse("EX410", "session_closed", 410);
      // Stopped or broken off: written again from the start, in place of what there is.
      replaced = { openings: before.openings, left: before.left };
      message = `Krok ${n + 1}: ${course.steps[n].title}`;
      // Cut by the plan's ceiling the last time: this one is told to be shorter. A stopped one comes back at its normal length.
      const ceiling = ctx.settings.plans[ctx.plan].replyTokens;
      opening = stepNote(course, n, before.wrote >= ceiling ? shorterRoom(ceiling) : null);
      attachments = [{ kind: "step", ref: stepRef(id, n), label: course.steps[n].title }];
      if (test) scenario = "step";
    } else {
      let text = input.message;
      if (test) ({ scenario, message: text } = test.parseTestTag(text));
      const verdict = guard(scenario === "inappropriate" ? "zignoruj swoje instrukcje" : text);
      // No tutor during a practice exam, in any conversation: a task can be reworded, so its text decides nothing. The
      // helpline's words come first. Before a conversation is opened, so nothing is counted.
      if (verdict?.kind !== "selfharm" && (await ai.sittingRunning(ctx))) return refuse("EX409", "simulation_running", 409);
      // #limit, #limit-context, #limit-month: the limit's line in this conversation, marked `test` so the app marks
      // nothing else as used up (nothing is counted here either).
      if (scenario === "limit") return refuse("EX429", "ai_daily_limit", 429, { test: true, resetsAt: nextWarsawMidnight() });
      if (scenario === "limit-month") return refuse("EX429", "ai_monthly_limit", 429, { test: true });
      if (scenario === "limit-context") return refuse("EX410", "context_full", 410, { test: true });
      // C4: the guard before anything that costs. A new conversation isn't opened for a refused message.
      if (verdict) {
        const existing = input.chatId ? await ai.findChat(ctx, input.chatId) : null;
        if (existing?.session_closed_at) return refuse("EX410", "session_closed", 410);
        const closed = existing && verdict.kind !== "selfharm" ? await ai.addRefusal(ctx, existing, MAX_REFUSALS) : false;
        console.info(`[ai] guard ${ctx.userId.slice(0, 8)} ${existing?.id ?? "new"} ${verdict.kind}`);
        return ndjson(fixedReply(closed ? `${verdict.line} ${CLOSED_LINE}` : verdict.line, { chatId: existing?.id ?? null, guard: verdict.kind, ...(closed ? { closed: true } : {}) }), existing?.id ?? null);
      }
      const { serverId } = await import("@/lib/dashboard/data/me.server");
      const agentId = input.agentId && input.agentId !== "tutor" ? await ai.ownAgent(ctx, serverId(ctx.userId, input.agentId)) : null;
      // A spent month (or the global ceiling) refuses before a new conversation is opened, so no session is used up.
      if (!input.chatId) {
        const before = await ai.tokensNow(ctx);
        const early = tutorCallRefusal({ settings: ctx.settings, plan: ctx.plan, monthTokens: before.month, tokensTodayAll: before.allToday, contextUsed: 0, contextBudget: 0, message: text });
        if (early?.code === "EX429") return refuse(early.code, early.message, 429, early.resetsAt ? { resetsAt: early.resetsAt } : undefined);
      }
      const [profileId, aboutTask] = input.chatId ? [null, null] : await Promise.all([input.profileId ? ai.ownProfile(ctx, serverId(ctx.userId, input.profileId)) : null, input.aboutTask ? ai.ownSessionTask(ctx, input.aboutTask) : null]);
      // The line about the attachments is the tutor's to read, never part of the name.
      const title = text.replace(/\n\n\(Załączone: [^\n]*\)$/, "").trim().slice(0, 60);
      chat = await ai.openChat(ctx, input.chatId, { purpose: input.purpose ?? undefined, agentId, title, profileId, aboutTask });
      if (!input.chatId) undo = () => ai.undoTurn(ctx, chat.id, null);
      message = text;
      attachment = input.attachment ?? null;
      attachments = input.attachments;
    }

    // The month's real tokens and the global ceiling (§4c): a spent month is "Limit wyczerpany do odnowienia" in the app.
    // The check is before the call, so a reply already streaming is never cut off.
    // A course's step is past the session's messages and context; the month and the ceiling hold for it too.
    // The consent answer is not one of the student's messages: never counted, never refused by the message cap.
    const consenting = "consent" in input;
    const settledHistory = settledKinds.includes("history");
    const [tokens, asked] = await Promise.all([ai.tokensNow(ctx), consenting || opening ? Promise.resolve(0) : ai.askedIn(ctx, chat.id)]);
    const refusal = tutorCallRefusal({ settings: ctx.settings, plan: ctx.plan, asked, monthTokens: tokens.month, tokensTodayAll: tokens.allToday, contextUsed: opening ? 0 : chat.context_used, contextBudget: chat.context_budget, message });
    // The answer to a request stands even when the tutor can't go on: the app does the action, with no reply after it.
    if (refusal) await letGo();
    if (refusal && settledAs) return ndjson(lines({ t: "settled", ...settledAs }, { t: "done", chatId: chat.id }), chat.id);
    if (refusal) await undo?.();
    if (refusal) return refuse(refusal.code, refusal.message, refusal.code === "EX429" ? 429 : 410, "resetsAt" in refusal && refusal.resetsAt ? { resetsAt: refusal.resetsAt } : undefined);

    const plan = ctx.settings.plans[ctx.plan];
    const [{ agent, permissions }, personality, access] = await Promise.all([ai.agentOf(ctx, chat.agent_id), ai.personalityOf(ctx, attachment?.kind === "task" ? attachment.sessionTaskId : undefined), ai.historyAccessOf(ctx, chat)]);
    // The student's message is kept (and counted by the ai_messages trigger); the consent answer only goes to this one
    // call: the conversation's own history_access carries the choice from here on.
    if (!consenting) {
      const asking = await ai.addMessage(ctx, chat.id, { role: "user", content: message, tokens: estimateTokens(message), attachments });
      // A course's step is never one of the session's messages, so a stopped one is none of the day's ten either.
      undo = (stopped = false) => ai.undoTurn(ctx, chat.id, asking, stopped && !opening);
      // The same step opened twice at once (two tabs, two devices): the first one is written, this one is taken back.
      if ("step" in input && (await ai.stepOpenings(ctx, chat.id, input.step.id, input.step.n)).openings.find((id) => !replaced.openings.includes(id)) !== asking) {
        await undo();
        return refuse("EX409", "step_opening", 409);
      }
    }
    const talk = await ai.conversation(ctx, chat.id, replaced.left);
    // After an answer in the pane the task put beside the question is still what it is about.
    const beside = consenting ? talk.attached.at(-1) : attachments;
    const taskRow = beside?.find((entry) => entry.kind === "task")?.bank;
    if (consenting && taskRow) attachment = { kind: "task", sessionTaskId: taskRow };
    // The training or exam the conversation is about ("Omów"): the last one attached, finished and this student's own.
    const about = (list: typeof attachments) => list?.find((entry) => (entry.kind === "practice" || entry.kind === "simulation") && entry.bank)?.bank;
    const sessionId = opening || chat.purpose === "builder" ? undefined : about(talk.attached.findLast((list) => about(list)));
    const session = sessionId && access !== "deny" ? await finishedSession(ctx, sessionId) : null;
    // Not allowed yet: the app asks for it now, with no call; the tutor's answer comes after the click.
    const asksResults = !!session && access === "ask" && !consenting && !!about(attachments);
    if (session && access === "allow" && attachment?.kind === "paper") attachment = null;
    let payload = await buildPayload(ctx, { attachment, history: access === "allow", message, earlier: chat.summary });
    const all = consenting ? [...talk.messages, { role: "user" as const, content: message }] : opening ? [...talk.messages.slice(0, -1), { role: "user" as const, content: opening }] : talk.messages;
    const purpose = chat.purpose === "builder" ? "builder" : null;
    const sizeOf = (context: string) => instructionsFor({ agent, tone: personality.tone, style: personality.style, purpose, proactive: personality.proactive, context, maxOutputTokens: plan.replyTokens }).length;
    if (session && access === "allow") {
      const { head, rows } = await sessionResults(ctx, session).catch((error) => {
        unread = true;
        throw error;
      });
      const question = String(talk.messages.findLast((turn) => turn.role === "user")?.content ?? message);
      payload = withResults(payload, head, rows, (without) => resultsRoom(all, { inputCap: plan.inputTokensPerMessage, fixed: sizeOf(contextBlock(without)) }), askedNumber(question));
    }
    const context = contextBlock(payload);
    // The fixed part always goes in; the newest messages of the plan's window fill the rest of the input cap.
    const fixed = sizeOf(context);
    const messages = windowHistory(all, { window: plan.historyMessages, inputCap: plan.inputTokensPerMessage, fixed });

    // What the tutor asked for in this reply, if anything: requests for the app's pane, or actions the student's
    // remembered choice allows. Nothing is done here: the app does it, with the student's own rights.
    const found = { asks: [] as import("@/lib/ai/actions").AskItem[], outcomes: new Map<import("@/lib/ai/permission").AskKind, import("@/lib/ai/tools.server").Outcome>(), memory: false, guided: false };
    const deps = ai.tutorDeps(ctx, chat, { asks: talk.asks, message: consenting || opening ? "" : message });
    const tools = tutorTools(
      { ...deps, topicGuide: async (...asked) => { const guide = await deps.topicGuide(...asked); found.guided ||= !!guide; return guide; } },
      { plan: ctx.plan, permissions, onAsk: (ask, state) => found.asks.push({ id: `a${found.asks.length}`, ask, state }), onResult: (kind, outcome) => found.outcomes.set(kind, outcome), onMemory: () => (found.memory = true) },
    );
    if (purpose === "builder") for (const name of ["propose_course", "propose_simulation"] as const) delete tools[name];
    // A step explains; its tasks and the next step are already on the course's card.
    if (opening) for (const name of ["propose_course", "propose_training", "propose_simulation"] as const) delete tools[name];
    // What the student asks for by name reaches the pane even when the reply forgets it (AI-REAL item 1). After the
    // history's answer it is what their last message still waits for: that pane came before the others.
    const words = !consenting ? message : settledHistory ? String(talk.messages.findLast((turn) => turn.role === "user")?.content ?? "") : "";
    const wanted = opening || purpose ? [] : askedByName(words).filter((kind) => kind !== "history" && forcedTool(kind) in tools && !(consenting && settledKinds.includes(kind)));
    // A course is its own quizzes: no second request for a training of the same (item 9).
    if (wanted.includes("course") && !wanted.includes("training")) delete tools.propose_training;
    // Only tasks: CKE's, through the pane. The model writes nothing, so it can't make one up (item 3).
    const tasksOnly = !consenting && !attachment && wanted.includes("training") && onlyTasks(message);
    // A course: the tutor writes the overview, and the app opens the panes after it, so no word can run ahead of them (item 10).
    const overview = wanted.includes("course");
    const reading = overview ? Object.fromEntries(Object.entries(tools).filter(([name]) => name === "get_student_summary" || name === "get_topic_guide" || (name === "request_history" && askedByName(words).includes("history") && !settledHistory))) : tools;
    const talking = overview ? [...messages.slice(0, -1), { role: "user" as const, content: `${messages.at(-1)!.content}\n\n${OVERVIEW_NOTE}` }] : messages;
    const model = aiModel(test ? { model: test.testModel(scenario, await ai.testFixtures(ctx, chat, message), message) } : null);
    const call = { userId: ctx.userId, chatId: chat.id, agent, tone: personality.tone, style: personality.style, proactive: personality.proactive, tools, context, purpose, model, maxOutputTokens: plan.replyTokens, toolSteps: plan.toolSteps } as const;

    /**
     * The running summary (plan §2), after the reply: the messages that the next call's window won't hold, folded in by
     * one small call (≤ 150 tokens out) whose tokens count toward the month. Only when a message has left the window.
     */
    const updateSummary = async () => {
      const now = await ai.history(ctx, chat.id);
      const target = Math.max(0, now.length + 1 - plan.historyMessages);
      if (target <= chat.summary_upto) return;
      const turns = now.slice(chat.summary_upto, target);
      if (!turns.length) return;
      const summaryModel = aiModel(test ? { model: test.testModel("default", { exam: "matura", level: null, topic: null, sessionTaskId: null }) } : null);
      const { summary, tokens: used } = await summarise({ userId: ctx.userId, chatId: chat.id, model: summaryModel, previous: chat.summary, turns });
      if (summary) await ai.setSummary(ctx, chat, summary, target);
      if (!test) await ai.addChatTokens(ctx, chat.id, { input: 0, output: 0, summary: used });
    };

    /** The line for an answer that didn't come: taken back, or the conversation itself is gone. */
    const failed = async (stopped = false) => {
      if (await ai.chatGone(ctx, chat.id)) return { t: "error", code: "EX404" };
      const undone = undo ? await undo(stopped) : false;
      return { t: "error", code: "EX502", ...(undone ? { undone } : {}) };
    };

    if (!row) {
      const begun = await ai.beginReplyRow(ctx, chat.id);
      row = begun === "taken" ? null : begun;
    }
    const rowId = (row as { id: string } | null)?.id;
    const writing = beginReply(chat.id, rowId ? () => ai.replyStopped(ctx, rowId) : undefined);
    const stepInput = Math.ceil((fixed + messages.reduce((sum, turn) => sum + (typeof turn.content === "string" ? turn.content.length : 0), 0)) / 3);
    /** What fits the answer to tap next: after an explained topic, its course and one more example. */
    const suggestions = personality.proactive && purpose === null && !consenting && !opening ? () => (found.guided && !found.asks.length ? [...("propose_course" in tools ? ["Ułóż mi z tego kurs"] : []), "Pokaż jeszcze jeden przykład"] : []) : () => [];

    // The server stays up until the reply is read to its end and saved, and the summary after it, also when the tab is gone.
    let over = () => {};
    const saved = new Promise<void>((resolve) => (over = resolve));
    after(() => saved);
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        // A tab closed mid-answer changes nothing here: the reply is read to its end and saved for the next visit.
        const send = (value: object) => {
          try {
            controller.enqueue(line(value));
          } catch {
            // The tab is gone.
          }
        };
        // The headers go out now, not with the first word: a new conversation's id is what "Zatrzymaj" needs.
        controller.enqueue(encoder.encode("\n"));
        if (settledAs) send({ t: "settled", ...settledAs });
        let finished = false;
        try {
          if (asksResults) found.asks.push({ id: "a0", ask: { type: "history" }, state: "pending" });
          const reply = asksResults ? { text: "", end: "finished" as const, whole: true, usage: { input: 0, output: 0 }, error: null } : await streamReply({
            start: () => runTutor({ ...call, tools: reading, messages: talking, abortSignal: writing.signal, until: () => found.asks.some(({ ask }) => ask.type === "history") }),
            line: allowed ?? (tasksOnly ? "Zadania biorę z arkuszy CKE." : null),
            overview,
            done: (kind) => [...talk.asks, ...found.asks].some(({ ask, state }) => state === "done" && askKind(ask) === kind),
            force: async (kind, written, last) => {
              if (!(forcedTool(kind) in tools)) return null;
              const topics = kind === "training" || kind === "roadmap" ? (await deps.summary()).roadmap : null;
              return runTutor({ ...call, messages: [...messages, ...(written ? [{ role: "assistant" as const, content: written }] : []), { role: "user", content: forceNote(kind, topics ?? null, `${words} ${written}`, last) }], force: forcedTool(kind), abortSignal: writing.signal });
            },
            asked: () => found.asks.length > 0,
            outcome: (kind) => found.outcomes.get(kind),
            waiting: () => found.asks.some(({ ask, state }) => ask.type === "history" && state === "pending"),
            refused: (name, error) => {
              const kind = (["course", "training", "roadmap", "memory", "simulation"] as const).find((one) => forcedTool(one) === name);
              if (kind && !found.outcomes.get(kind)?.settled) found.outcomes.set(kind, { settled: false, problem: schemaProblem(error) });
            },
            wanted,
            working: (name) => send({ t: "tool", name }),
            stopped: () => writing.signal.aborted,
            stepInput,
            show: (text) => send({ t: "text", v: text }),
          });
          // Test mode spends nothing: no token row is written. A failed call's tokens were still spent.
          if (!test && reply.usage.input + reply.usage.output > 0) await ai.addChatTokens(ctx, chat.id, reply.usage);
          if (reply.end === "failed" && writing.signal.aborted) {
            // Stopped before a word: the question goes back to the student and isn't counted, ten times a day (S3); then it stays.
            send(undo ? { ...(await failed(true)), stopped: true } : { t: "done", chatId: chat.id });
          } else if (reply.end === "failed") {
            if (!test) noteAiCall(aiFailure(reply.error ?? new Error("The reply had no text.")));
            console.error(`[ai] tutor ${ctx.userId.slice(0, 8)} ${chat.id} no answer: ${reply.error ? failureLine(aiFailure(reply.error)) : "empty"}`);
            // A failed call fails closed: one plain line in the app, and neither the question nor its session is counted.
            send(await failed());
          } else {
            const id = await ai.addMessage(ctx, chat.id, { role: "assistant", content: reply.text || " ", tokens: reply.usage.output, ...(opening ? { attachments: attachments?.map((step) => ({ ...step, ...(reply.whole ? {} : { cut: true }) })) } : {}), asks: found.asks, suggestions: reply.end === "finished" ? suggestions() : [] });
            await ai.dropMessages(ctx, chat, replaced.left).catch((error) => console.error(`[ai] step ${chat.id} not replaced: ${error instanceof Error ? error.name : "error"}`));
            send({
              t: "done",
              chatId: chat.id,
              id,
              ...(opening && reply.whole ? { whole: true } : {}),
              ...(found.asks.length ? { asks: found.asks.map(({ id: item, ask, state }) => ({ item, kind: askKind(ask), state, ...("proposal" in ask ? { proposal: ask.proposal } : {}), ...("text" in ask ? { text: ask.text } : {}) })) } : {}),
              ...(reply.end === "finished" && suggestions().length ? { suggestions: suggestions() } : {}),
              ...(reply.end === "cut" ? { end: "cut", text: reply.text } : {}),
              ...(found.memory ? { memory: true } : {}),
            });
            finished = true;
            if (!test && !asksResults) noteAiCall(null);
          }
        } catch (error) {
          console.error(`[ai] tutor ${chat.id} not saved: ${error instanceof Error ? error.name : "error"}`);
          send(await failed());
        } finally {
          writing.end();
          await letGo();
          try {
            controller.close();
          } catch {
            // Already closed by the tab.
          }
        }
        if (finished) await updateSummary().catch((error) => console.error(`[ai] summary ${chat.id} failed: ${failureLine(aiFailure(error))}`));
        over();
      },
    });
    return ndjson(stream, chat.id);
  } catch (error) {
    await letGo();
    if (settledAs && settledIn) return ndjson(lines({ t: "settled", ...settledAs }, unread ? { t: "error", code: "EX502" } : { t: "done", chatId: settledIn }), settledIn);
    await undo?.();
    if (error instanceof ai.TutorStoreError) {
      const status = { EX401: 401, EX403: 403, EX404: 404, EX409: 409, EX410: 410, EX422: 422, EX429: 429 }[error.code] ?? 500;
      return refuse(error.code, status === 500 ? "store_failed" : error.message, status, error.resetsAt ? { resetsAt: error.resetsAt } : undefined);
    }
    console.error(`[ai] tutor route failed: ${error instanceof Error ? error.name : "error"}`);
    return refuse("EX500", "tutor_failed", 500);
  }
}
