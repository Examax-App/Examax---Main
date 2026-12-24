import type { Metadata } from "next";
import { RecommendedView } from "@/components/dashboard/views/TrainingViews";

export const metadata: Metadata = { title: "Polecane" };

export default function RecommendedPage() {
  return <RecommendedView />;
}
