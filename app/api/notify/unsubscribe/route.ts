import { clientIp, dashboardOff, notFound } from "@/lib/dashboard/data/http";
import { take } from "@/lib/rateLimit";

/*
 * The unsubscribe link in every notice e-mail: ?t=<signed token> (lib/notify/token.server.ts) names one student and one
 * category. GET shows one line and one button (a link scanner opening the mail never unsubscribes anyone); POST, from
 * that button or from the mail client's one-click (RFC 8058), turns that category's e-mail off in the student's settings.
 * No sign-in needed: the signature is the proof. Anything but a saved change answers with an error status, because a mail
 * client's one-click reads only that: a 200 tells the student they are off the list.
 */

const page = (title: string, line: string, { form, status = 200 }: { form?: string; status?: number } = {}) =>
  new Response(
    `<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} · Examax</title></head>
<body style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#fafafa;color:#171717">
<main style="max-width:420px;margin:15vh auto 0;padding:0 16px">
<p style="margin:0 0 24px;font-weight:600">Examax</p>
<h1 style="margin:0 0 8px;font-size:20px;font-weight:600">${title}</h1>
<p style="margin:0 0 24px;color:#525252;line-height:1.5">${line}</p>${form ?? ""}
</main></body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" } },
  );

const busy = () => page("Spróbuj za chwilę", "Zbyt wiele prób naraz.", { status: 429 });
const invalid = () => page("Link jest nieważny", "Wypisz się w Ustawieniach › Powiadomienia.", { status: 400 });
const notSaved = () => page("Nie udało się", "Spróbuj jeszcze raz za chwilę.", { status: 500 });

async function read(request: Request) {
  // A signed link can't be forged, but its checks still cost a hash: 30 a minute per IP.
  if (!take([{ key: `notify:unsubscribe:${clientIp(request)}`, max: 30, windowMs: 60_000 }]).ok) return "busy";
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const [{ readUnsubscribeToken }, { CATEGORY_LABEL, NOTIFY_CATEGORIES }] = await Promise.all([import("@/lib/notify/token.server"), import("@/lib/notify/categories")]);
  const parsed = readUnsubscribeToken(token);
  if (!parsed || !NOTIFY_CATEGORIES.includes(parsed.category)) return null;
  // And 10 a minute per student the link names (F3).
  if (!take([{ key: `notify:unsubscribe:user:${parsed.userId}`, max: 10, windowMs: 60_000 }]).ok) return "busy";
  return { ...parsed, token, label: CATEGORY_LABEL[parsed.category] };
}

const escape = (text: string) => text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const target = await read(request);
  if (target === "busy") return busy();
  if (!target) return invalid();
  const form = `<form method="post" action="?t=${escape(encodeURIComponent(target.token))}"><button type="submit" style="font:inherit;background:#0a0a0a;color:#fff;border:0;border-radius:8px;padding:10px 16px;cursor:pointer">Wypisz się</button></form>`;
  return page("Wypisać się?", `Przestaniemy wysyłać e-maile: ${escape(target.label)}.`, { form });
}

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const target = await read(request);
  if (target === "busy") return busy();
  if (!target) return invalid();
  const { serviceDb } = await import("@/lib/dashboard/data/account.server");
  const db = (await serviceDb()) as unknown as import("@supabase/supabase-js").SupabaseClient;
  const { data, error: unread } = await db.from("user_settings").select("notifications").eq("user_id", target.userId).maybeSingle();
  // Never written over choices that couldn't be read: that would put the student's other switches back to the defaults.
  if (unread) {
    console.error(`[notify] unsubscribe: settings not read user=${target.userId.slice(0, 8)} ${unread.code ?? ""}`);
    return notSaved();
  }
  const notifications = { ...((data?.notifications as Record<string, { email?: boolean; push?: boolean }> | null) ?? {}) };
  notifications[target.category] = { ...notifications[target.category], email: false };
  const { error } = await db.from("user_settings").update({ notifications }).eq("user_id", target.userId);
  if (error) {
    console.error(`[notify] unsubscribe failed user=${target.userId.slice(0, 8)} ${error.code ?? ""}`);
    return notSaved();
  }
  console.info(`[notify] unsubscribed user=${target.userId.slice(0, 8)} category=${target.category}`);
  return page("Wypisano", `Nie wyślemy już e-maili: ${escape(target.label)}. Zmienisz to w Ustawieniach › Powiadomienia.`);
}
