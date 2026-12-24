import "server-only";

import { createHash } from "node:crypto";
import { z } from "zod";
import { isEmail } from "@/lib/contact";
import { REPORT_CATEGORIES, REPORT_TEXT_MAX, type ReportRequest } from "@/lib/dashboard/report";

/*
 * The panel's reports as mail (MAIL, 23 Dec 2026), through Resend's REST API like the contact form (app/api/contact),
 * with its senders and inboxes:
 *
 *   a fault, a task, an AI answer    REPORT_FROM   → REPORT_INBOX
 *   a payment, sign-in               SUPPORT_FROM  → SUPPORT_INBOX
 *   an idea, anything else           CONTACT_FROM  → CONTACT_INBOX
 *
 * Plain text only, so nothing a student writes is ever markup. The subject opens with the kind. Of the student there is
 * the address to answer, and nothing else. Logs carry variable names and Resend's error name only.
 */

// Control characters out; the text keeps its line breaks.
const line = (max: number) => z.string().max(max).transform((value) => value.replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, " ").trim());
const words = (max: number) => z.string().max(max).transform((value) => value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, "").trim());
const filled = (value: string) => value.length > 0;
// An address it can't read is left out; the report still goes.
const page = z.string().max(300).regex(/^\/[\w\-./~%]*$/).nullable().catch(null);

export const reportSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("problem"), category: z.enum(REPORT_CATEGORIES.map(({ value }) => value) as [string, ...string[]]), text: words(REPORT_TEXT_MAX).refine(filled), page }),
  z.strictObject({ kind: z.literal("task"), reason: words(400).refine(filled), page, taskId: line(80).refine(filled), source: z.strictObject({ paper: line(120), number: line(20) }).nullable() }),
  z.strictObject({ kind: z.literal("answer"), reason: words(400).refine(filled), page, chatId: z.uuid().nullable(), messageId: z.uuid().nullable() }),
]);

type Channel = "REPORT" | "SUPPORT" | "CONTACT";

/** The mail itself: where it goes, its subject and its text. */
export function reportMail(report: ReportRequest, version: string): { channel: Channel; subject: string; text: string } {
  const details: Array<[string, string]> = [];
  let kind: string;
  let subject: string;
  let channel: Channel = "REPORT";
  let said: string;
  if (report.kind === "problem") {
    kind = { bug: "Problem", task: "Zadanie", payment: "Płatność", account: "Konto", idea: "Pomysł", other: "Inne" }[report.category];
    if (report.category === "payment" || report.category === "account") channel = "SUPPORT";
    if (report.category === "idea" || report.category === "other") channel = "CONTACT";
    said = report.text;
    subject = said.replace(/\s+/g, " ");
    details.push(["Powód", REPORT_CATEGORIES.find(({ value }) => value === report.category)!.label]);
  } else {
    // "Coś innego: …" holds the student's own words.
    const own = /^Coś innego: ([\s\S]+)$/.exec(report.reason);
    kind = report.kind === "task" ? "Zadanie" : "Odpowiedź AI";
    said = own ? own[1] : "";
    subject = report.reason.replace(/\s+/g, " ");
    details.push(["Powód", own ? "Coś innego" : report.reason.replace(/\s+/g, " ")]);
    if (report.kind === "task") {
      if (report.source) details.push(["Arkusz CKE", report.source.paper], ["Numer zadania", report.source.number]);
      details.push(["ID zadania", report.taskId]);
    } else details.push(["ID rozmowy", report.chatId ?? "brak"], ["ID wiadomości", report.messageId ?? "brak"]);
  }
  details.unshift(["Rodzaj", kind]);
  if (report.page) details.push(["Strona", report.page]);
  details.push(["Wersja aplikacji", version]);
  const short = subject.length > 90 ? `${subject.slice(0, 89)}…` : subject;
  return { channel, subject: `${kind}: ${short}`, text: [...details.map(([label, value]) => `${label}: ${value}`), ...(said ? ["", said] : [])].join("\n") };
}

/** A sender must be an address ("Name <a@b>" or "a@b"), so a misplaced key can never be sent as one. */
const isSender = (value: string | undefined): value is string => !!value && /^(?:[^<>@\r\n]*<[^<>\s@]+@[^<>\s@]+>|[^<>\s@]+@[^<>\s@]+)$/.test(value.trim());

/**
 * Sends a report. The same report from the same student within a day is one mail: its content is Resend's
 * Idempotency-Key (kept 24 hours), so a second press, or a retry after a lost answer, never delivers it twice.
 */
export async function sendReportMail(report: ReportRequest, student: { key: string; email: string | null }): Promise<"sent" | "not-set-up" | "failed"> {
  const mail = reportMail(report, process.env.NEXT_PUBLIC_APP_VERSION ?? "?");
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env[`${mail.channel}_FROM`];
  const inbox = process.env[`${mail.channel}_INBOX`];
  if (!apiKey || !isSender(from) || !inbox || !isEmail(inbox)) {
    console.error(`[report] not set up; missing or invalid: ${[!apiKey && "RESEND_API_KEY", !isSender(from) && `${mail.channel}_FROM`, !(inbox && isEmail(inbox)) && `${mail.channel}_INBOX`].filter(Boolean).join(", ")}`);
    return "not-set-up";
  }
  const body = JSON.stringify({ from: from.trim(), to: [inbox.trim()], ...(student.email && isEmail(student.email) ? { reply_to: student.email } : {}), subject: mail.subject, text: mail.text });
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `report/${createHash("sha256").update(`${student.key}\n${body}`).digest("hex")}` },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return "sent";
    const detail: { name?: string } = await response.json().catch(() => ({}));
    console.error(`[report] Resend refused (${response.status}) ${detail.name ?? ""}`);
  } catch (error) {
    console.error(`[report] Resend request failed: ${error instanceof Error ? error.name : "error"}`);
  }
  return "failed";
}
