import type { Metadata } from "next";
import { SimulationsView } from "@/components/dashboard/views/SimulationViews";

export const metadata: Metadata = { title: "Symulacje" };

/** `?paper=` opens that paper's start dialog (the subject pages link here). */
export default async function SimulationsPage({ searchParams }: PageProps<"/dashboard/simulations">) {
  const { paper } = await searchParams;
  return <SimulationsView paperId={typeof paper === "string" ? paper : undefined} />;
}
