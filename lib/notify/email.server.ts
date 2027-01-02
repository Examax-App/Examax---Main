import "server-only";

import { CATEGORY_LABEL, type Notice, type NotifyCategory } from "@/lib/notify/categories";
import type { EmailOutcome } from "@/lib/notify/tick";
import { unsubscribeToken } from "@/lib/notify/token.server";

/*
 * Examax's notice e-mails through Resend's REST API, as app/api/contact does: one branded Polish mail on the auth e-mails'
 * layout with the notice's line, one button into the app, and an unsubscribe link for its category (signed, RFC 8058
 * one-click via List-Unsubscribe-Post). The key and the sender are read from env here and never logged; logs carry ids and Resend's
 * error name only.
 *
 *   RESEND_API_KEY   the Resend key (already used by the contact form)
 *   EMAIL_FROM       the sender, "Examax <noreply@examax.app>"; CONTACT_FROM stands in while it isn't set
 *   NOTIFY_SECRET    signs the unsubscribe links (≥ 16 characters); without it nothing is sent
 */

export type EmailConfig = { apiKey: string; from: string; secretSet: boolean };

export function emailConfig(): EmailConfig | null {
  const apiKey = process.env.RESEND_API_KEY;
  const from = (process.env.EMAIL_FROM ?? process.env.CONTACT_FROM ?? "").trim();
  const secretSet = (process.env.NOTIFY_SECRET ?? "").length >= 16;
  return apiKey && from && secretSet ? { apiKey, from, secretSet } : null;
}

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

/**
 * The mark the auth e-mails open with too (supabase/templates), beside "Examax" as text. Mail apps in dark mode recolour
 * text and backgrounds but never an image, so a logo drawn on white would stand there as a white box.
 */
const EMAIL_MARK = "https://examax.app/apple-touch-icon.png";
const FONT = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/**
 * The mail itself (brief N3): the auth e-mails' layout (supabase/templates/confirmation.html), written light (a mail app's dark mode recolours it), a 600px card
 * that narrows to the phone. A heading, one line, at most a few rows, one black button, then why it came and how to stop
 * it. Text and HTML; the app link and the unsubscribe link absolute against `origin`.
 */
export function noticeMail(notice: Notice, category: NotifyCategory, userId: string, origin: string) {
  const token = unsubscribeToken(userId, category);
  const unsubscribe = token ? `${origin}/api/notify/unsubscribe?t=${encodeURIComponent(token)}` : null;
  const settings = `${origin}/dashboard/settings/notifications`;
  const open = `${origin}${notice.href}`;
  const { heading, line, button, rows = [] } = notice.email ?? { heading: notice.title, line: notice.body, button: "Otwórz Examax" };
  const why = `Dostajesz tę wiadomość, bo w Examaksie włączono: ${CATEGORY_LABEL[category]}.`;

  const text = [
    heading,
    "",
    line,
    ...(rows.length ? ["", ...rows.map(([label, value]) => `${label}: ${value}`)] : []),
    "",
    `${button}: ${open}`,
    "",
    "—",
    why,
    `Ustawienia powiadomień: ${settings}`,
    unsubscribe ? `Wypisz się: ${unsubscribe}` : "",
    "",
    "Examax · examax.app",
  ]
    .join("\n")
    .trim();

  const table = rows.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 8px; border-collapse:collapse;">${rows
        .map(
          ([label, value]) =>
            `<tr><td style="padding:8px 0; border-top:1px solid #E5E7EB; font-family:${FONT}; font-size:14px; line-height:20px; color:#6B7280;">${escapeHtml(label)}</td><td align="right" style="padding:8px 0; border-top:1px solid #E5E7EB; font-family:${FONT}; font-size:14px; line-height:20px; font-weight:600; color:#111827;">${escapeHtml(value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";

  const html = `<div style="display:none; max-height:0; overflow:hidden; opacity:0; mso-hide:all; font-size:1px; line-height:1px; color:#ffffff;">${escapeHtml(line)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%; background:#ffffff;">
  <tr>
    <td align="center" style="padding:40px 12px;">
      <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%; max-width:600px; background:#ffffff; border:1px solid #E5E7EB; border-radius:12px; border-collapse:separate;">
        <tr>
          <td align="left" style="padding:20px 40px; font-family:${FONT}; text-align:left;">
            <p style="margin:32px 0 0; font-size:0; line-height:0;"><img src="${EMAIL_MARK}" width="32" height="32" alt="" style="display:inline-block; vertical-align:middle; width:32px; height:32px; border:0; border-radius:7px; outline:none; text-decoration:none;"><span style="display:inline-block; vertical-align:middle; padding-left:4px; font-family:${FONT}; font-size:24px; line-height:32px; font-weight:600; letter-spacing:-0.3px; color:#0A0A0A;">&nbsp;Examax</span></p>
            <h1 style="margin:28px 0 0; padding:0; font-size:20px; line-height:28px; font-weight:500; color:#111827;">${escapeHtml(heading)}</h1>
            <p style="margin:16px 0; font-size:14px; line-height:24px; color:#111827;">${escapeHtml(line)}</p>
            ${table}
            <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0;">
              <tr>
                <td align="center" bgcolor="#000000" style="border-radius:8px; background:#000000; mso-padding-alt:12px 24px;">
                  <a href="${escapeHtml(open)}" target="_blank" style="display:inline-block; padding:12px 24px; mso-padding-alt:0; border-radius:8px; background:#000000; font-family:${FONT}; font-size:12px; line-height:16px; font-weight:600; color:#ffffff; text-align:center; text-decoration:none;"><span style="color:#ffffff;">${escapeHtml(button)}</span></a>
                </td>
              </tr>
            </table>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td style="padding:8px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td height="1" style="height:1px; border-top:1px solid #E5E7EB; font-size:1px; line-height:1px; mso-line-height-rule:exactly;">&nbsp;</td></tr></table></td></tr></table>
            <p style="margin:16px 0; font-size:12px; line-height:20px; color:#6B7280;">${escapeHtml(why)} <a href="${escapeHtml(settings)}" target="_blank" style="color:#374151; text-decoration:underline;">Ustawienia powiadomień</a>${unsubscribe ? ` · <a href="${escapeHtml(unsubscribe)}" target="_blank" style="color:#374151; text-decoration:underline;">Wypisz się</a>` : ""}</p>
            <p style="margin:16px 0; font-size:12px; line-height:20px; color:#6B7280;">Examax<br>Przygotowanie do egzaminu ósmoklasisty i matury<br><a href="https://examax.app" target="_blank" style="color:#6B7280; text-decoration:none;">examax.app</a></p>
          </td>
        </tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td>
  </tr>
</table>`;
  return { subject: heading, text, html, unsubscribe };
}

/**
 * Sends one notice mail. The notice's id is Resend's Idempotency-Key (kept 24 hours), so asking again after a timeout
 * never delivers it twice. "retry": it may work in a moment (429, 5xx, no answer); "quota": the account's day or month
 * is used up; "refused": it won't be taken.
 */
export async function sendNoticeEmail(config: EmailConfig, to: string, mail: ReturnType<typeof noticeMail>, ids: { userId: string; category: string; noticeId: string }): Promise<EmailOutcome> {
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json", "Idempotency-Key": `notice/${ids.noticeId}` },
      body: JSON.stringify({
        from: config.from,
        to: [to],
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        headers: mail.unsubscribe ? { "List-Unsubscribe": `<${mail.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const detail: { name?: string } = await response.json().catch(() => ({}));
      console.error(`[notify] email refused (${response.status}) ${detail.name ?? ""} user=${ids.userId.slice(0, 8)} category=${ids.category}`);
      if (detail.name === "daily_quota_exceeded" || detail.name === "monthly_quota_exceeded") return "quota";
      // This notice's key was already used with other content (a summary whose topics couldn't be read the first time):
      // the first one was taken, so it isn't sent again. Resend doesn't document whether a key is also kept after a 5xx;
      // if it is, that summary is missed, never sent twice.
      if (detail.name === "invalid_idempotent_request") return "sent";
      return response.status === 429 || response.status >= 500 || detail.name === "concurrent_idempotent_requests" ? "retry" : "refused";
    }
    return "sent";
  } catch (error) {
    console.error(`[notify] email failed ${error instanceof Error ? error.name : "error"} user=${ids.userId.slice(0, 8)} category=${ids.category}`);
    return "retry";
  }
}
