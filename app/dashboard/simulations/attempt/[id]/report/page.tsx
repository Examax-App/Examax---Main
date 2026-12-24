import type { Metadata } from "next";
import { ReportView } from "@/components/dashboard/simulation/Report";

export const metadata: Metadata = { title: "Wynik symulacji" };

/** `?marking=1` — straight after handing in — plays the marking before the report. */
export default async function ReportPage({ params, searchParams }: PageProps<"/dashboard/simulations/attempt/[id]/report">) {
  const { id } = await params;
  const { marking } = await searchParams;
  return <ReportView id={id} marking={marking === "1"} />;
}
