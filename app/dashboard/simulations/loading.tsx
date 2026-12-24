import { SectionSkeleton } from "@/components/dashboard/DashboardSkeleton";
import { RouteLoading } from "@/components/dashboard/RouteLoading";

/** Shown the moment the route changes (C10, 2026-11-21): the sidebar stays, the main view is this until the page is ready. */
export default function Loading() {
  return <RouteLoading><SectionSkeleton shape="cards" /></RouteLoading>;
}
