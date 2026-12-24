import type { Metadata } from "next";
import { ReviewView } from "@/components/dashboard/views/TrainingViews";

export const metadata: Metadata = { title: "Do powtórki" };

export default function ReviewPage() {
  return <ReviewView />;
}
