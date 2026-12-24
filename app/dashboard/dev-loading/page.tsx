import { notFound } from "next/navigation";
import { DashboardSkeleton } from "@/components/dashboard/DashboardSkeleton";

/** Development only: the panel's loading skeleton held on screen, for review (the Dane pill's "Pokaż ładowanie"). */
export default function DevLoadingPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <DashboardSkeleton />;
}
