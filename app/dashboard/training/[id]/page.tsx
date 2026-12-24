import type { Metadata } from "next";
import { PracticeDetailView } from "@/components/dashboard/views/PracticeDetailView";

export const metadata: Metadata = { title: "Trening" };

export default async function PracticePage({ params }: PageProps<"/dashboard/training/[id]">) {
  const { id } = await params;
  return <PracticeDetailView id={id} />;
}
