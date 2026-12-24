import type { Metadata } from "next";
import { SessionView } from "@/components/dashboard/practice/SessionView";

export const metadata: Metadata = { title: "Trening" };

export default async function SessionPage({ params }: PageProps<"/dashboard/training/session/[id]">) {
  const { id } = await params;
  return <SessionView id={id} />;
}
