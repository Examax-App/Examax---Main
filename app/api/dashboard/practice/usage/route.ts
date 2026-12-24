import { dashboardOff, json, notFound } from "@/lib/dashboard/data/http";

/*
 * GET → PracticeUsageDTO | null: today's practice as the bank counts it (`practice_usage` as the dev test student),
 * for the sidebar's "Zadania dziś" and the builder's limit line. Development only; without the dev test student,
 * null, and the dashboard counts the local practices as before.
 */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "practice:usage", { perIp: 600, perUser: 60 });
  if (refused) return refused;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return json(null);
  const { practiceUsage } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(() => practiceUsage());
}
