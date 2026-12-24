import type { Metadata } from "next";
import { CustomPracticesView } from "@/components/dashboard/views/TrainingViews";

export const metadata: Metadata = { title: "Zapisane treningi" };

export default function CustomPracticesPage() {
  return <CustomPracticesView />;
}
