import type { Metadata } from "next";
import { MaterialsView } from "@/components/dashboard/views/AiViews";

export const metadata: Metadata = { title: "Materiały" };

export default function MaterialsPage() {
  return <MaterialsView />;
}
