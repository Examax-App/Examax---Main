/*
 * BE2 step 5 with two real processes against examax-dev: the shared request limits, "Zatrzymaj" on a reply another
 * process writes, one reply per answered request, and two clicks settled at once (settle_ai_action). A throwaway
 * student, deleted at the end. No model is called.
 *
 *   pnpm limits:check
 */
import { fork, type ChildProcess } from "node:child_process";
import * as nodeModule from "node:module";
import { devClient } from "@/scripts/cke/env";

// Node 22+; not in the installed @types/node.
type Next = (specifier: string, context: unknown) => unknown;
(nodeModule as unknown as { registerHooks: (hooks: { resolve: (specifier: string, context: unknown, next: Next) => unknown }) => void }).registerHooks({ resolve: (specifier, context, next) => (specifier === "next/headers" ? next("next/headers.js", context) : next(specifier, context)) });

type Ask = { id: number; run: string; args: unknown[] };
const service = devClient() as never;

if (process.send) {
  const { takeLasting } = await import("@/lib/lastingLimit.server");
  const store = await import("@/lib/ai/store.server");
  const { beginReply } = await import("@/lib/ai/running.server");
  const ctx = (userId: string) => ({ service, student: service, userId, plan: "free", settings: null }) as never;
  const rows = new Map<string, { id: string; end: () => Promise<void> }>();
  const real = globalThis.fetch;
  const work: Record<string, (...args: never[]) => Promise<unknown>> = {
    // Each hit with a fresh local counter, so only the shared one can refuse.
    take: async (key: string, max: number, times: number) => {
      const { forget } = await import("@/lib/rateLimit");
      const all = [];
      for (let n = 0; n < times; n++) {
        forget(key);
        all.push(await takeLasting([{ key, max, windowMs: 60_000 }]));
      }
      return all;
    },
    unread: async (key: string) => {
      globalThis.fetch = (() => Promise.reject(new TypeError("fetch failed"))) as never;
      try {
        return await takeLasting([{ key, max: 5, windowMs: 60_000 }]);
      } finally {
        globalThis.fetch = real;
      }
    },
    begin: async (user: string, chat: string, answers?: string) => {
      const row = await store.beginReplyRow(ctx(user), chat, answers);
      if (row && row !== "taken") rows.set(row.id, row);
      return row === null || row === "taken" ? row : row.id;
    },
    // Writes "a reply" until it is stopped; answers after how long.
    write: async (user: string, chat: string, id: string) => {
      const reply = beginReply(chat, () => store.replyStopped(ctx(user), id));
      const from = Date.now();
      await new Promise<void>((resolve) => (reply.signal.addEventListener("abort", () => resolve()), setTimeout(resolve, 15_000)));
      reply.end();
      return { stopped: reply.signal.aborted, ms: Date.now() - from };
    },
    stop: (user: string, chat: string) => store.stopReplyRows(ctx(user), chat),
    end: async (id: string) => rows.get(id)?.end(),
    settle: async (user: string, chat: string, message: string, item: string) => {
      const { first, all } = await store.settleAsk(ctx(user), { id: chat } as never, message, item, true, false);
      return { first, waiting: all.some((entry) => entry.state === "pending") };
    },
  };
  process.on("message", (ask: Ask) => void work[ask.run](...(ask.args as never[])).then((value) => process.send!({ id: ask.id, value }), (error: Error) => process.send!({ id: ask.id, error: error.message })));
  process.send({ ready: true });
} else {
  const db = devClient();
  let failed = 0;
  const check = (what: string, ok: boolean, seen?: unknown) => {
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} ${what}${ok || seen === undefined ? "" : ` ${JSON.stringify(seen)}`}`);
  };
  const server = async () => {
    const child: ChildProcess = fork(process.argv[1], { execArgv: process.execArgv });
    await new Promise<void>((resolve) => child.once("message", () => resolve()));
    let last = 0;
    const call = <T,>(run: string, ...args: unknown[]) =>
      new Promise<T>((resolve, reject) => {
        const id = ++last;
        const hear = (message: { id: number; value: T; error?: string }) => {
          if (message.id !== id) return;
          child.off("message", hear);
          if (message.error) reject(new Error(message.error));
          else resolve(message.value);
        };
        child.on("message", hear);
        child.send({ id, run, args });
      });
    return { call, kill: () => child.kill() };
  };
  const [a, b] = await Promise.all([server(), server()]);
  const { data, error } = await db.auth.admin.createUser({ email: `two-servers-${Date.now()}@test.local`, email_confirm: true });
  if (error) throw error;
  const user = data.user.id;
  try {
    const key = `check:${user}`;
    const taken = (await Promise.all([a, b].map((one) => one.call<Array<{ ok: boolean; retryAfter?: number }>>("take", key, 6, 5)))).flat();
    check("ten requests on two servers, six allowed: six go on", taken.filter((one) => one.ok).length === 6, taken);
    check("the refused ones say how long to wait", taken.filter((one) => !one.ok).every((one) => one.retryAfter! >= 1 && one.retryAfter! <= 60), taken);
    check("the shared counter can't be read: it says so and doesn't refuse by itself", JSON.stringify(await a.call("unread", `${key}:x`)) === '{"ok":true,"unread":true}');

    const chat = (await db.from("ai_chats").insert({ user_id: user, title: "Test" } as never).select("id").single()).data!.id as string;
    const store = await import("@/lib/ai/store.server");
    const ctx = { service: db, student: db, userId: user } as never;
    const asked = () => store.addMessage(ctx, chat, { role: "assistant", content: "x", asks: ["a0", "a1"].map((id) => ({ id, ask: { type: "memory", text: id }, state: "pending" })) as never });

    const answers = await asked();
    const claims = await Promise.all([a, b].map((one) => one.call<string>("begin", user, chat, answers)));
    check("one request answered on two servers: one writes the reply", claims.filter((one) => one === "taken").length === 1 && claims.every(Boolean), claims);
    const winner = claims[0] === "taken" ? b : a;
    const other = winner === a ? b : a;
    const id = claims.find((one) => one !== "taken")!;
    const writing = winner.call<{ stopped: boolean; ms: number }>("write", user, chat, id);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    check("the other server finds a reply to stop", (await other.call("stop", user, chat)) === true);
    const { stopped, ms } = await writing;
    check(`and the one writing it stops (${ms} ms in, asked at 1500)`, stopped && ms < 4500, ms);
    await winner.call("end", id);
    check("once it has ended there is nothing to stop", (await other.call("stop", user, chat)) === false);
    check("and the reply can be written again", (await other.call<string>("begin", user, chat, answers)) !== "taken");

    const rounds = 8;
    let same = 0;
    let went = 0;
    for (let n = 0; n < rounds; n++) {
      const one = await asked();
      const twice = await Promise.all([a, b].map((s) => s.call<{ first: boolean }>("settle", user, chat, one, "a0")));
      if (twice.filter((r) => r.first).length === 1) same++;
      const two = await asked();
      const both = await Promise.all([a.call<{ first: boolean; waiting: boolean }>("settle", user, chat, two, "a0"), b.call<{ first: boolean; waiting: boolean }>("settle", user, chat, two, "a1")]);
      const { action_state } = (await db.from("ai_messages").select("action_state").eq("id", two).single()).data as unknown as { action_state: string };
      if (both.every((r) => r.first) && both.some((r) => !r.waiting) && action_state !== "pending") went++;
    }
    check(`the same click on two servers settles once (${rounds} rounds)`, same === rounds, same);
    check(`two different requests clicked at once: both settled, and one of the servers goes on (${rounds} rounds)`, went === rounds, went);
  } finally {
    const { error: left } = await db.auth.admin.deleteUser(user);
    console.log(left ? `the throwaway student ${user} is still there` : "throwaway student deleted");
    a.kill();
    b.kill();
  }
  console.log(failed ? `${failed} failed` : "All checks passed");
  process.exit(failed ? 1 : 0);
}
