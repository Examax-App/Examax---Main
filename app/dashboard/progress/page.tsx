import type { Metadata } from "next";
import { ProgressView } from "@/components/dashboard/views/ProgressViews";

export const metadata: Metadata = { title: "Postępy" };

export default function ProgressPage() {
  return <ProgressView />;
}
