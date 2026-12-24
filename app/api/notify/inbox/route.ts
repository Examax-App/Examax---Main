import { z } from "zod";
import { dashboardOff, fail, json, notFound, readBody } from "@/lib/dashboard/data/http";

/*
 * The Home widget's Powiadomienia, from the server (public.notifications, SCHEMA.md §4d) instead of this browser:
 *   GET   → { items: [{ id, category, title, body, href, at, read }] }: the 20 newest not cleared, reminders left out
 *   POST  { read: id[] } | { readAll: true } | { clearAll: true } → { ok }
 * The student's own client (RLS: own rows; read_at and cleared_at only). Same-origin, rate limited. Development only.
 */

const change = z.union([z.object({ read: z.array(z.string().uuid()).min(1).max(50) }).strict(), z.object({ readAll: z.literal(true) }).strict(), z.object({ clearAll: z.literal(true) }).strict()]);

async function student(request: Request, kind: "read" | "write") {
  if (dashboardOff()) return { refused: notFound() };
  const admitted = await (await import("@/lib/dashboard/data/account.server")).admit(request, `notify:inbox:${kind}`, kind === "read" ? { perIp: 300, perUser: 60 } : { perIp: 600, perUser: 60 });
  if (admitted) return { refused: admitted };
  const { bankReady, studentDb } = await import("@/lib/dashboard/data/account.server");
  if (!(await bankReady())) return { refused: json(null) };
  if (await (await import("@/lib/dashboard/data/account.server")).signedOut()) return { refused: (await import("@/lib/dashboard/data/account.server")).notSignedIn() };
  const { db } = await studentDb();
  return { db: db as unknown as import("@supabase/supabase-js").SupabaseClient };
}

export async function GET(request: Request) {
  const { refused, db } = await student(request, "read");
  if (refused) return refused;
  const { data, error } = await db!.from("notifications").select("id, category, title, body, href, created_at, read_at").is("cleared_at", null).neq("category", "reminders").order("created_at", { ascending: false }).limit(20);
  if (error) return json({ code: "EX500", message: "inbox_failed" }, 500);
  return json({ items: (data ?? []).map((row) => ({ id: row.id, category: row.category, title: row.title, body: row.body, href: row.href, at: row.created_at, read: !!row.read_at })) });
}

export async function POST(request: Request) {
  const { refused, db } = await student(request, "write");
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const parsed = change.safeParse(body.value);
  if (!parsed.success) return fail({ code: "EX422", message: "invalid_change" });
  const now = new Date().toISOString();
  const input = parsed.data;
  const query = "clearAll" in input ? db!.from("notifications").update({ cleared_at: now }).is("cleared_at", null) : db!.from("notifications").update({ read_at: now }).is("read_at", null);
  const { error } = "read" in input ? await query.in("id", input.read) : await query.not("id", "is", null);
  if (error) return json({ code: "EX500", message: "inbox_failed" }, 500);
  return json({ ok: true });
}
