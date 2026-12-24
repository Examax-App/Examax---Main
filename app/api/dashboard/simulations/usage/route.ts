import { dashboardOff, json, notFound } from "@/lib/dashboard/data/http";

/*
 * GET → SimulationUsageDTO | null: the plan's "Arkusze" as the bank counts them (`simulation_usage` as the dev test
 * student), for the Symulacje page's allowance line and start gate. Development only; without the dev test student,
 * null, and the page counts the local sittings as before.
 */
export async function GET(request: Request) {
  if (dashboardOff()) return notFound();
  const refused = await (await import("@/lib/dashboard/data/account.server")).admit(request, "simulations:usage", { perIp: 600, perUser: 60 });
  if (refused) return refused;
  const bank = await import("@/lib/dashboard/data/devBankRoute.server");
  if (!(await bank.bankReady())) return json(null);
  const { simulationUsage } = await import("@/lib/dashboard/data/devBank.server");
  return bank.answer(() => simulationUsage());
}
