/*
 * MAIL (23 Dec 2026), run by `pnpm report:mock`: every kind of report from the panel through the real schema and sender
 * (lib/dashboard/data/report.server.ts) and a fake Resend. No network, no keys.
 * `--real` sends one report with the real key to Resend's own test address (delivered@resend.dev), never to an inbox.
 */
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

process.env.NEXT_PUBLIC_APP_VERSION = "0.1.0";
const { reportSchema, sendReportMail } = await import("@/lib/dashboard/data/report.server");
type Report = Parameters<typeof sendReportMail>[0];

if (process.argv.includes("--real")) {
  const env = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  process.env.RESEND_API_KEY = env.RESEND_API_KEY ?? "";
  process.env.REPORT_FROM = env.REPORT_FROM ?? "";
  process.env.REPORT_INBOX = "delivered@resend.dev";
  console.log("delivered@resend.dev:", await sendReportMail({ kind: "problem", category: "bug", text: "Test wysyłki zgłoszeń.", page: "/dashboard" }, { key: `test-${Date.now()}`, email: null }));
  process.exit(0);
}

let failures = 0;
const check = (ok: boolean, what: string, got: unknown = "") => {
  console.log(`${ok ? "ok    " : "FAILED"} ${what}${ok ? "" : `  → ${JSON.stringify(got)}`}`);
  if (!ok) failures += 1;
};
Object.assign(process.env, { RESEND_API_KEY: "fake", REPORT_FROM: "Examax <r@example.org>", REPORT_INBOX: "problem@examax.app", SUPPORT_FROM: "Examax <s@example.org>", SUPPORT_INBOX: "pomoc@examax.app", CONTACT_FROM: "Examax <c@example.org>", CONTACT_INBOX: "contact@examax.app" });
type Mail = { to: string[]; subject: string; text: string; reply_to?: string; html?: string };
let sent: Array<{ mail: Mail; key: string }> = [];
let answer: () => Response = () => new Response("{}", { status: 200 });
globalThis.fetch = (async (url: string, init: RequestInit) => {
  if (url !== "https://api.resend.com/emails") throw new Error(`unexpected address ${url}`);
  sent.push({ mail: JSON.parse(init.body as string), key: (init.headers as Record<string, string>)["Idempotency-Key"] });
  return answer();
}) as typeof fetch;
const logs: string[] = [];
console.error = (...parts) => void logs.push(parts.join(" "));

const student = { key: "u1", email: "ala@example.org" };
const send = async (report: object, who: { key: string; email: string | null } = student) => {
  sent = [];
  const checked = reportSchema.parse(report) as Report;
  const outcome = await sendReportMail(checked, who);
  return { outcome, ...sent[0] };
};

const CHAT = "11111111-1111-4111-8111-111111111111";
const problem = (category: string) => ({ kind: "problem", category, text: "Nie działa przycisk.\nNic się nie dzieje.", page: "/dashboard/training" });
for (const [report, inbox, subject, holds] of [
  [problem("bug"), "problem@", "Problem: Nie działa przycisk. Nic się nie dzieje.", ["Powód: Coś nie działa", "Strona: /dashboard/training", "Wersja aplikacji: 0.1.0", "\n\nNie działa przycisk.\nNic się nie dzieje."]],
  [problem("task"), "problem@", "Zadanie: Nie działa", ["Powód: Błąd w zadaniu"]],
  [problem("payment"), "pomoc@", "Płatność: Nie działa", ["Powód: Płatność"]],
  [problem("account"), "pomoc@", "Konto: Nie działa", ["Powód: Logowanie i konto"]],
  [problem("idea"), "contact@", "Pomysł: Nie działa", ["Powód: Pomysł"]],
  [problem("other"), "contact@", "Inne: Nie działa", ["Powód: Inne"]],
  [{ kind: "task", reason: "Błędna odpowiedź lub klucz", page: null, taskId: "t1", source: { paper: "OMAP-100-2405, e8-2024", number: "13.2" } }, "problem@", "Zadanie: Błędna odpowiedź lub klucz", ["Arkusz CKE: OMAP-100-2405, e8-2024", "Numer zadania: 13.2", "ID zadania: t1"]],
  [{ kind: "answer", reason: "Coś innego: zły wzór", page: "/dashboard/tutor", chatId: CHAT, messageId: CHAT }, "problem@", "Odpowiedź AI: Coś innego: zły wzór", [`ID rozmowy: ${CHAT}`, `ID wiadomości: ${CHAT}`, "Powód: Coś innego", "\n\nzły wzór"]],
] as Array<[object, string, string, string[]]>) {
  const { outcome, mail } = await send(report);
  check(outcome === "sent" && mail.to.length === 1 && mail.to[0].startsWith(inbox) && mail.subject.startsWith(subject) && mail.reply_to === "ala@example.org" && holds.every((part) => mail.text.includes(part)), `${subject.split(":")[0]} → ${inbox}`, mail);
  check(!mail.text.includes("ala@") && !mail.text.includes("u1") && mail.html === undefined, "  nothing about the student in the text", mail.text);
}

const first = await send(problem("bug"));
check((await send(problem("bug"))).key === first.key, "a second press: the same key, so one mail");
check((await send(problem("bug"), { key: "u2", email: student.email })).key !== first.key, "another student's same words: a mail of its own");
check((await send({ ...problem("bug"), text: "Inne słowa" })).key !== first.key, "other words: a mail of their own");
check((await send(problem("bug"), { key: "u1", email: null })).mail.reply_to === undefined, "no address: no reply-to");
const forged = await send({ ...problem("bug"), text: "a\r\nBcc: x@example.org\u0000b" });
check(!/[\r\n\u0000]/.test(forged.mail.subject), "no line break ever reaches the subject", forged.mail.subject);
check((await send({ ...problem("bug"), text: "x".repeat(2000) })).mail.subject.length <= 110, "a long text: a short subject");
for (const [bad, why] of [
  [{ ...problem("bug"), text: "  " }, "empty words"],
  [{ ...problem("bug"), text: "x".repeat(2001) }, "over 2000 characters"],
  [{ ...problem("bug"), to: "x@example.org" }, "an address in the request"],
  [problem("hack"), "an unknown category"],
  [{ kind: "answer", reason: "x", page: null, chatId: "1", messageId: null }, "a chat id that isn't one"],
] as Array<[object, string]>) check(!reportSchema.safeParse(bad).success, `refused: ${why}`);
check((await send({ ...problem("bug"), page: "https://x.example" })).mail.text.includes("Strona:") === false, "an address that isn't a page is left out");

answer = () => new Response(JSON.stringify({ name: "daily_quota_exceeded", message: "ala@example.org" }), { status: 429 });
check((await send(problem("bug"))).outcome === "failed", "refused by Resend: failed");
answer = () => { throw new TypeError("fetch failed"); };
check((await send(problem("bug"))).outcome === "failed", "no answer: failed");
process.env.REPORT_INBOX = "re_a_key_in_the_wrong_place";
const unset = await send(problem("bug"));
check(unset.outcome === "not-set-up" && !unset.mail, "an inbox that isn't an address: nothing sent");
check(!/ala@|re_a_key|fake/.test(logs.join()), "no address and no key in the logs", logs);
console.log(failures ? `${failures} FAILED` : "all ok");
process.exit(failures ? 1 : 0);
