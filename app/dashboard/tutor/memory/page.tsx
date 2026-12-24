import type { Metadata } from "next";
import { MemoryView } from "@/components/dashboard/views/AiViews";

export const metadata: Metadata = { title: "Pamięć AI" };

export default function MemoryPage() {
  return <MemoryView />;
}
