import type { Metadata } from "next";
import { RoutinesView } from "@/components/dashboard/views/AiViews";

export const metadata: Metadata = { title: "Rutyny" };

export default function RoutinesPage() {
  return <RoutinesView />;
}
