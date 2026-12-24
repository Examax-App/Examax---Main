import { redirect } from "next/navigation";

/** Starting is a dialog on Symulacje now; an old link opens it for the same paper. */
export default async function SimulationStartPage({ params }: PageProps<"/dashboard/simulations/start/[paperId]">) {
  const { paperId } = await params;
  redirect(`/dashboard/simulations?paper=${encodeURIComponent(paperId)}`);
}
