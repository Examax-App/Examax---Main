import type { Metadata } from "next";
import { AttemptView } from "@/components/dashboard/simulation/Sitting";

export const metadata: Metadata = { title: "Symulacja" };

export default async function AttemptPage({ params }: PageProps<"/dashboard/simulations/attempt/[id]">) {
  const { id } = await params;
  return <AttemptView id={id} />;
}
