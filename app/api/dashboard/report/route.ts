import { dashboardOff, fail, json, notFound, readBody } from "@/lib/dashboard/data/http";
import { takeLasting } from "@/lib/lastingLimit.server";
import type { ReportRequest } from "@/lib/dashboard/report";

/*
 * POST ReportRequest → 204 once Resend took the mail (MAIL, 23 Dec 2026): "Zgłoś problem", a task's "Zgłoś" and "Zgłoś
 * odpowiedź". Signed in only, same-origin, 16 KB at most; 10 an hour and 30 a day per student, 60 an hour per address (a
 * school shares one), 100 an hour in all. Where it goes and what it holds: lib/dashboard/data/report.server.ts.
 * Development only, as every dashboard route.
 */
const HOUR = 3_600_000;

export async function POST(request: Request) {
  if (dashboardOff()) return notFound();
  const { accountEmail, admit, callerKey, who } = await import("@/lib/dashboard/data/account.server");
  const refused = await admit(request, "report", { perIp: 60, perUser: 10, windowMs: HOUR });
  if (refused) return refused;
  const body = await readBody(request);
  if (!body.ok) return fail(body.error);
  const { reportSchema, sendReportMail } = await import("@/lib/dashboard/data/report.server");
  const checked = reportSchema.safeParse(body.value);
  if (!checked.success) return fail({ code: "EX422", message: "invalid_report" });

  const key = callerKey(await who())!;
  if (!(await takeLasting([{ key: `report:day:${key}`, max: 30, windowMs: 24 * HOUR }, { key: "report:all", max: 100, windowMs: HOUR }])).ok) return fail({ code: "EX429", message: "rate_limited" });
  const outcome = await sendReportMail(checked.data as ReportRequest, { key, email: await accountEmail() });
  if (outcome === "sent") return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  return json({ message: "not_sent" }, outcome === "not-set-up" ? 503 : 502);
}
