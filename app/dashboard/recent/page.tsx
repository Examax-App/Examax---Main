import type { Metadata } from "next";
import { RecentView } from "@/components/dashboard/views/RecentView";

export const metadata: Metadata = { title: "Ostatnia praca" };

export default function RecentPage() {
  return <RecentView />;
}
