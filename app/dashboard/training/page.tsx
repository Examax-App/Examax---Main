import type { Metadata } from "next";
import { TrainingLibraryView } from "@/components/dashboard/views/TrainingLibraryView";

export const metadata: Metadata = { title: "Rozpocznij trening" };

export default function TrainingLibraryPage() {
  return <TrainingLibraryView />;
}
